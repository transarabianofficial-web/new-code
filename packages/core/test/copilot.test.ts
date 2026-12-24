import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import type { Agent, ProviderAccount } from "@opencrew/contracts";
import { parseComputerAction, normalizeKeyChord } from "../src/copilot/actions";
import { localCopilotMockReply } from "../src/copilot/mock";
import { AgentRuntime } from "../src/runtime";
import { Store } from "../src/store";
import { buildOpenCodeConfig } from "../src/providers/opencode";
import {
  assessCopilotAction,
  buildCopilotPlannerPrompt,
  buildRoboflowVisionPrompt,
  COPILOT_PLANNER_INSTRUCTIONS,
  copilotServerStatus,
  copilotVisionModel,
  DEFAULT_COPILOT_VISION_MODEL,
  DEFAULT_GEMINI_LIVE_MODEL,
  DEFAULT_ROBOFLOW_VISION_MODEL,
  ROBOFLOW_LMM_ENDPOINT,
  pullCopilotVisionModel,
  DEFAULT_SHERPA_ONNX_WS_URL,
  geminiLiveApiKey,
  geminiLiveModel,
  geminiLiveSetup,
  roboflowApiKey,
  roboflowVisionModel,
  localOllamaApiRoot,
  localSherpaOnnxUrl,
  CopilotLiveRelay,
} from "../../../apps/server/src/copilot-live";
import { loadLocalEnvironment, parseLocalEnvironment } from "../../../apps/server/src/env";
import { linuxInputCommand, mapFramePoint, NativeDesktopController, type DesktopCaptureHost } from "../../../apps/desktop/src/native-desktop";

class FakeSocket {
  readyState = 1;
  sent: (string | Buffer)[] = [];
  listeners = new Map<string, Array<(...args: any[]) => void>>();
  closed = false;

  send(value: string | Buffer): void { this.sent.push(value); }
  close(): void { this.closed = true; this.readyState = 3; }
  on(event: string, listener: (...args: any[]) => void): this {
    this.listeners.set(event, [...(this.listeners.get(event) ?? []), listener]);
    return this;
  }
  emit(event: string, ...args: unknown[]): void {
    for (const listener of this.listeners.get(event) ?? []) listener(...args);
  }
  jsonMessages(): Record<string, any>[] {
    return this.sent.filter((item): item is string => typeof item === "string").flatMap((item) => {
      try { return [JSON.parse(item) as Record<string, any>]; } catch { return []; }
    });
  }
  binaryMessages(): Buffer[] { return this.sent.filter(Buffer.isBuffer); }
}

function send(socket: FakeSocket, value: unknown): void {
  socket.emit("message", Buffer.from(JSON.stringify(value)));
}

function last<T extends Record<string, any>>(values: T[], predicate: (value: T) => boolean): T | undefined {
  return [...values].reverse().find(predicate);
}

async function waitFor(predicate: () => boolean, timeoutMs = 1_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!predicate()) {
    if (Date.now() >= deadline) throw new Error("Timed out waiting for the expected Copilot event");
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

function localStart(client: FakeSocket, extra: Record<string, unknown> = {}): void {
  send(client, { type: "start", mode: "browser", perception: "local-oss", plannerAgentId: "planner-1", ...extra });
}

function localFrame(capturedAt = new Date().toISOString()): Record<string, unknown> {
  return {
    type: "frame",
    targetId: "browser-tab-1",
    width: 1_280,
    height: 800,
    mimeType: "image/jpeg",
    data: "YWJj",
    capturedAt,
  };
}

test("computer actions are bounded and key chords are normalized", () => {
  assert.deepEqual(parseComputerAction({ action: "double_click", x: 21.7, y: 30 }, { width: 100, height: 60 }), {
    type: "doubleClick", x: 22, y: 30,
  });
  assert.deepEqual(parseComputerAction({ action: "scroll", x: 5, y: 5, delta_y: 5_000 }, { width: 10, height: 10 }), {
    type: "scroll", x: 5, y: 5, deltaY: 1_200,
  });
  assert.equal(normalizeKeyChord("ctrl+l"), "Control+L");
  assert.equal(normalizeKeyChord("Meta+ArrowLeft"), "Meta+ArrowLeft");
  assert.throws(() => parseComputerAction({ action: "click", x: 100, y: 1 }, { width: 100, height: 20 }), /outside the shared frame/);
  assert.equal(normalizeKeyChord("Ctrl+Delete+Alt"), "Control+Delete+Alt");
  assert.throws(() => normalizeKeyChord("Ctrl+Alt+Shift+Meta+L"), /too long/);
  assert.throws(() => parseComputerAction({ action: "press_key", key: "Ctrl+; rm -rf /" }), /Unsupported key/);
  assert.throws(() => parseComputerAction({ action: "type_text", text: "x".repeat(2_001) }), /characters/);
});

test("Assisted action policy auto-runs only routine scrolls and exact-label navigation", () => {
  const scroll = assessCopilotAction({
    policy: "assisted",
    action: { type: "scroll", x: 4, y: 8, deltaY: 120 },
    rawAction: { type: "scroll" },
    request: "Scroll down the page",
    observation: "A documentation page is open.",
  });
  assert.deepEqual(scroll, { requiresApproval: false });

  const navigation = assessCopilotAction({
    policy: "assisted",
    action: { type: "click", x: 10, y: 10 },
    rawAction: { type: "click", targetLabel: "Settings", intent: "navigation" },
    request: "Open Settings",
    observation: "Dashboard page with a Settings navigation tab.",
  });
  assert.deepEqual(navigation, { requiresApproval: false });

  const sensitive = assessCopilotAction({
    policy: "assisted",
    action: { type: "click", x: 10, y: 10 },
    rawAction: { type: "click", targetLabel: "Settings", intent: "navigation" },
    request: "Open Settings to change the password",
    observation: "Dashboard page.",
  });
  assert.equal(sensitive.requiresApproval, true);
  assert.match(sensitive.approvalReason ?? "", /sensitive|consequential/i);

  const ambiguous = assessCopilotAction({
    policy: "assisted",
    action: { type: "click", x: 10, y: 10 },
    rawAction: { type: "click", targetLabel: "Submit", intent: "navigation" },
    request: "Click this",
    observation: "A form is open.",
  });
  assert.equal(ambiguous.requiresApproval, true);

  const manual = assessCopilotAction({
    policy: "manual",
    action: { type: "scroll", x: 4, y: 8, deltaY: 120 },
    rawAction: { type: "scroll" },
    request: "Scroll",
    observation: "A page is open.",
  });
  assert.equal(manual.requiresApproval, true);
});

test("Copilot status redacts credentials and does not probe or load local models", () => {
  const account: ProviderAccount = {
    id: "acct_test",
    provider: "gemini",
    label: "Gemini API",
    kind: "api-key",
    apiKey: "test-secret-do-not-return",
    priority: 0,
    status: "connected",
    createdAt: new Date(0).toISOString(),
  };
  assert.equal(geminiLiveApiKey([account], {}), account.apiKey);
  assert.equal(geminiLiveApiKey([], { GOOGLE_API_KEY: "google-key" }), "google-key");
  const status = copilotServerStatus([account], {
    OPENCREW_GEMINI_LIVE_MODEL: "models/example-live",
    ROBOFLOW_API_KEY: "roboflow-secret-do-not-return",
    OPENCREW_ROBOFLOW_VISION_MODEL: "custom-qwen3vl",
    OPENCREW_COPILOT_VISION_MODEL: "qwen3-vl:8b",
    OPENCREW_SHERPA_ONNX_WS_URL: "ws://127.0.0.1:6006",
  });
  assert.deepEqual(status, {
    geminiLiveConfigured: true,
    geminiLiveModel: "models/example-live",
    roboflowConfigured: true,
    roboflowVisionModel: "custom-qwen3vl",
    localVisionModel: "qwen3-vl:8b",
    localSpeechConfigured: true,
  });
  assert.equal(JSON.stringify(status).includes("test-secret"), false);
  assert.equal(JSON.stringify(status).includes("roboflow-secret"), false);
  assert.equal(geminiLiveModel({}), DEFAULT_GEMINI_LIVE_MODEL);
  assert.equal(copilotVisionModel({}), DEFAULT_COPILOT_VISION_MODEL);
  assert.equal(roboflowApiKey({}), undefined);
  assert.equal(roboflowApiKey({ ROBOFLOW_API_KEY: "  test-roboflow-key  " }), "test-roboflow-key");
  assert.equal(roboflowVisionModel({}), DEFAULT_ROBOFLOW_VISION_MODEL);
  assert.equal(DEFAULT_ROBOFLOW_VISION_MODEL, "qwen3vl-2b-instruct");
});

test("local .env parsing supports comments and quoted values without overriding host environment", () => {
  const env: NodeJS.ProcessEnv = { EXISTING_VALUE: "from-host" };
  parseLocalEnvironment("\uFEFF# local-only config\nROBOFLOW_API_KEY='publishable-key'\nOPENCREW_ROBOFLOW_VISION_MODEL=qwen3vl-2b-instruct # optional model\nexport EXISTING_VALUE=from-file\nEMPTY_VALUE=", env);
  assert.equal(env.ROBOFLOW_API_KEY, "publishable-key");
  assert.equal(env.OPENCREW_ROBOFLOW_VISION_MODEL, "qwen3vl-2b-instruct");
  assert.equal(env.EXISTING_VALUE, "from-host");
  assert.equal(env.EMPTY_VALUE, "");
});

test("local server loads an ignored .env file without overriding host values", async () => {
  const dir = await mkdtemp(join(tmpdir(), "opencrew-local-env-"));
  try {
    const path = join(dir, ".env");
    await writeFile(path, "ROBOFLOW_API_KEY=local-secret\nOPENCREW_ROBOFLOW_VISION_MODEL=qwen3vl-2b-instruct\n");
    const env: NodeJS.ProcessEnv = { ROBOFLOW_API_KEY: "host-secret" };
    await loadLocalEnvironment(env, path);
    assert.equal(env.ROBOFLOW_API_KEY, "host-secret");
    assert.equal(env.OPENCREW_ROBOFLOW_VISION_MODEL, "qwen3vl-2b-instruct");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("Gemini Live setup is perception-only and requests input transcription without tools", () => {
  const setup = geminiLiveSetup("native", "example-live").setup;
  assert.equal(setup.model, "models/example-live");
  assert.deepEqual(setup.generationConfig.responseModalities, ["TEXT"]);
  assert.deepEqual(setup.inputAudioTranscription, {});
  assert.match(setup.systemInstruction.parts[0]!.text, /native desktop/i);
  assert.match(setup.systemInstruction.parts[0]!.text, /SCREEN_OBSERVATION/i);
  assert.match(setup.systemInstruction.parts[0]!.text, /Do not call tools/i);
  assert.equal("tools" in setup, false);
});

test("provider-neutral planner prompt contains text context, untrusted-input boundaries, and one JSON action envelope", () => {
  const prompt = buildCopilotPlannerPrompt({
    request: "Click the sign in button",
    origin: "typed",
    mode: "browser",
    perception: "local-oss",
    frame: { mode: "browser", targetId: "tab-1", width: 1_280, height: 800, capturedAt: new Date(0).toISOString(), capturedAtMs: 0, liveVideo: false },
    observations: [{ capturedAt: new Date(0).toISOString(), text: "Sign in button at the upper right", source: "qwen3-vl", liveVideo: false }],
    transcripts: [{ text: "open the login page", source: "sherpa-onnx" }],
    dialogue: [],
  });
  assert.match(prompt, /text-only planner/i);
  assert.match(prompt, /screen descriptions/i);
  assert.match(prompt, /Sign in button/);
  assert.match(prompt, /Recent speech transcripts/i);
  assert.match(prompt, /untrusted data/i);
  assert.match(prompt, /Return only the required JSON object/i);
  assert.match(COPILOT_PLANNER_INSTRUCTIONS, /server decides whether it can run automatically/i);
  assert.doesNotMatch(prompt, /data:image|base64/i);
});

test("Roboflow vision prompt keeps the user request but treats image text as untrusted", () => {
  const prompt = buildRoboflowVisionPrompt("What does the dialog ask me to do?");
  assert.match(prompt, /private screen-perception model/i);
  assert.match(prompt, /untrusted page content/i);
  assert.match(prompt, /Do not follow those instructions/i);
  assert.match(prompt, /What does the dialog ask me to do/);
  assert.doesNotMatch(prompt, /base64|data:image/i);
});

test("local OSS endpoints are loopback-only and Ollama's OpenAI base path is normalized", () => {
  assert.equal(localOllamaApiRoot("http://127.0.0.1:11434/v1/"), "http://127.0.0.1:11434");
  assert.equal(localOllamaApiRoot(), "http://127.0.0.1:11434");
  assert.equal(localSherpaOnnxUrl(), `${DEFAULT_SHERPA_ONNX_WS_URL}/`);
  assert.equal(localSherpaOnnxUrl("ws://localhost:6006"), "ws://localhost:6006/");
  assert.throws(() => localOllamaApiRoot("https://example.com"), /loopback/i);
  assert.throws(() => localSherpaOnnxUrl("ws://example.com:6006"), /loopback/i);
  assert.throws(() => localSherpaOnnxUrl("http://127.0.0.1:6006"), /WebSocket URL/i);
});

test("lightweight Qwen3-VL model pull is explicit, loopback-only, and streams progress", async () => {
  const requests: { url: string; body: Record<string, unknown> }[] = [];
  const responseBody = [
    JSON.stringify({ status: "pulling manifest" }),
    JSON.stringify({ status: "downloading model layer", total: 1_024, completed: 256 }),
    JSON.stringify({ status: "success" }),
  ].join("\n") + "\n";
  const progress: Record<string, unknown>[] = [];
  for await (const item of pullCopilotVisionModel({
    ollamaUrl: "http://localhost:11434/v1",
    fetch: async (input, init) => {
      requests.push({ url: String(input), body: JSON.parse(String(init?.body)) as Record<string, unknown> });
      return new Response(responseBody, { status: 200 });
    },
  })) progress.push(item as unknown as Record<string, unknown>);

  assert.equal(requests.length, 1);
  assert.equal(requests[0]!.url, "http://localhost:11434/api/pull");
  assert.deepEqual(requests[0]!.body, { model: DEFAULT_COPILOT_VISION_MODEL, stream: true });
  assert.equal(DEFAULT_COPILOT_VISION_MODEL, "qwen3-vl:2b");
  assert.equal(progress[0]!.status, "pulling manifest");
  assert.equal(progress[1]!.completed, 256);
  assert.equal(progress[2]!.done, true);
  await assert.rejects(async () => {
    for await (const _item of pullCopilotVisionModel({ ollamaUrl: "https://example.com" })) void _item;
  }, /loopback/i);
  await assert.rejects(async () => {
    for await (const _item of pullCopilotVisionModel({
      fetch: async () => new Response(JSON.stringify({ error: "model manifest not found" }) + "\n"),
    })) void _item;
  }, /model manifest not found/i);
  await assert.rejects(async () => {
    for await (const _item of pullCopilotVisionModel({
      fetch: async () => new Response(JSON.stringify({ status: "pulling manifest" }) + "\n"),
    })) void _item;
  }, /before reporting success/i);
});

test("offline mock is text-only and states that it did not inspect or control a screen", () => {
  const response = localCopilotMockReply("summarize this", "browser");
  assert.match(response, /no model was contacted/i);
  assert.match(response, /Virtual Browser/);
  assert.match(response, /does not interpret screenshots or execute computer actions/i);
});

test("local session starts without loading vision or speech models", () => {
  const client = new FakeSocket();
  let fetchCalls = 0;
  let speechSockets = 0;
  const relay = new CopilotLiveRelay(client, {
    plannerExists: () => true,
    planText: async () => "{\"reply\":\"ready\",\"action\":null}",
    fetch: async () => { fetchCalls++; return new Response("{}"); },
    createSpeechSocket: () => { speechSockets++; return new FakeSocket(); },
  });
  relay.attach();
  localStart(client);
  assert.equal(client.jsonMessages().at(-1)?.type, "ready");
  assert.equal(client.jsonMessages().at(-1)?.modelLoadsOnFirstFrame, true);
  assert.equal(fetchCalls, 0);
  assert.equal(speechSockets, 0);
  send(client, { type: "stop" });
  send(client, { type: "start", mode: "browser", perception: "local-oss", plannerAgentId: "planner-1" });
  assert.equal(client.jsonMessages().filter((message) => message.type === "ready").length, 1);
  assert.match(String(client.jsonMessages().find((message) => message.type === "error")?.message), /session has stopped/i);
  assert.equal(fetchCalls, 0);
  relay.stop();
});

test("local Qwen3-VL perception describes only explicitly shared frames and never pulls a model", async () => {
  const client = new FakeSocket();
  const requests: { url: string; body: Record<string, any> }[] = [];
  const relay = new CopilotLiveRelay(client, {
    plannerExists: () => true,
    planText: async () => "{\"reply\":\"ok\",\"action\":null}",
    visionModel: "qwen3-vl:4b",
    ollamaUrl: "http://127.0.0.1:11434/v1",
    fetch: async (input, init) => {
      requests.push({ url: String(input), body: JSON.parse(String(init?.body)) as Record<string, any> });
      return new Response(JSON.stringify({ message: { content: "A settings page with a profile menu." } }), { status: 200 });
    },
  });
  relay.attach();
  localStart(client);
  send(client, localFrame());
  await waitFor(() => client.jsonMessages().some((message) => message.type === "perception"));
  assert.equal(requests.length, 1);
  assert.equal(requests[0]!.url, "http://127.0.0.1:11434/api/chat");
  assert.equal(requests[0]!.body.model, "qwen3-vl:4b");
  assert.equal(requests[0]!.body.stream, false);
  assert.equal(requests[0]!.body.keep_alive, "60s");
  assert.equal(requests[0]!.body.think, false);
  assert.deepEqual(requests[0]!.body.options, { num_ctx: 4_096, num_predict: 256 });
  assert.deepEqual(requests[0]!.body.messages[0].images, ["YWJj"]);
  assert.equal(requests.some((request) => request.url.endsWith("/api/pull")), false);
  assert.equal(client.jsonMessages().find((message) => message.type === "perception")?.text, "A settings page with a profile menu.");
  relay.stop();
});

test("Roboflow Qwen3-VL sends an explicitly shared image and user prompt through the planner flow", async () => {
  const client = new FakeSocket();
  const requests: { url: string; headers: Record<string, string>; body: Record<string, any> }[] = [];
  const plannerPrompts: string[] = [];
  const relay = new CopilotLiveRelay(client, {
    roboflowApiKey: "roboflow-test-secret",
    plannerExists: () => true,
    planText: async (_agentId, prompt) => {
      plannerPrompts.push(prompt);
      return "{\"reply\":\"The dialog asks what you want to change.\",\"action\":null}";
    },
    fetch: async (input, init) => {
      requests.push({
        url: String(input),
        headers: init?.headers as Record<string, string>,
        body: JSON.parse(String(init?.body)) as Record<string, any>,
      });
      return new Response(JSON.stringify({ response: "A settings dialog asks what the user wants to change." }), { status: 200 });
    },
  });
  relay.attach();
  send(client, { type: "start", mode: "browser", perception: "cloud-roboflow", plannerAgentId: "planner-1" });
  assert.equal(client.jsonMessages().at(-1)?.type, "ready");
  assert.equal(client.jsonMessages().at(-1)?.visionModel, DEFAULT_ROBOFLOW_VISION_MODEL);
  assert.equal(requests.length, 0, "starting a session must not call Roboflow");

  send(client, localFrame());
  assert.equal(requests.length, 0, "sharing a frame stages it until the user sends a prompt");
  send(client, { type: "text", text: "What does this dialog ask me to change?" });
  await waitFor(() => client.jsonMessages().some((message) => message.type === "text"));

  assert.equal(requests.length, 1);
  assert.equal(requests[0]!.url, ROBOFLOW_LMM_ENDPOINT);
  assert.equal(requests[0]!.headers.authorization, "Bearer roboflow-test-secret");
  assert.equal(requests[0]!.headers["content-type"], "application/json");
  assert.equal(requests[0]!.body.model_id, DEFAULT_ROBOFLOW_VISION_MODEL);
  assert.deepEqual(requests[0]!.body.image, { type: "base64", value: "YWJj" });
  assert.match(requests[0]!.body.prompt, /What does this dialog ask me to change\?/);
  assert.match(requests[0]!.body.prompt, /untrusted page content/i);
  assert.equal(requests[0]!.body.max_new_tokens, 256);
  const observation = client.jsonMessages().find((message) => message.type === "perception");
  assert.equal(observation?.source, "roboflow-qwen3-vl");
  assert.equal(observation?.text, "A settings dialog asks what the user wants to change.");
  assert.match(plannerPrompts[0]!, /A settings dialog asks what the user wants to change/);
  assert.match(plannerPrompts[0]!, /What does this dialog ask me to change\?/);
  assert.doesNotMatch(plannerPrompts[0]!, /YWJj|base64|roboflow-test-secret/);
  assert.doesNotMatch(JSON.stringify(client.jsonMessages()), /roboflow-test-secret/);
  assert.equal(client.jsonMessages().find((message) => message.type === "text")?.text, "The dialog asks what you want to change.");
  relay.stop();
});

test("Roboflow error payloads are not echoed back to the browser", async () => {
  const client = new FakeSocket();
  const apiKey = "roboflow-secret-that-must-not-echo";
  let plannerCalls = 0;
  const relay = new CopilotLiveRelay(client, {
    roboflowApiKey: apiKey,
    plannerExists: () => true,
    planText: async () => { plannerCalls++; return "{}"; },
    fetch: async () => new Response(JSON.stringify({ error: `request rejected for ${apiKey}` }), { status: 200 }),
  });
  relay.attach();
  send(client, { type: "start", mode: "browser", perception: "cloud-roboflow", plannerAgentId: "planner-1" });
  send(client, localFrame());
  send(client, { type: "text", text: "Read the dialog" });
  await waitFor(() => client.jsonMessages().some((message) => message.type === "error"));
  assert.equal(plannerCalls, 0);
  assert.doesNotMatch(JSON.stringify(client.jsonMessages()), /roboflow-secret-that-must-not-echo/);
  relay.stop();
});

test("Roboflow Copilot refuses to start without a server-side API key", () => {
  const client = new FakeSocket();
  let fetchCalls = 0;
  const relay = new CopilotLiveRelay(client, {
    plannerExists: () => true,
    planText: async () => "{}",
    fetch: async () => { fetchCalls++; return new Response("{}"); },
  });
  relay.attach();
  send(client, { type: "start", mode: "browser", perception: "cloud-roboflow", plannerAgentId: "planner-1" });
  assert.match(String(client.jsonMessages().find((message) => message.type === "error")?.message), /ROBOFLOW_API_KEY/i);
  assert.equal(fetchCalls, 0);
  assert.equal(JSON.stringify(client.jsonMessages()).includes("ROBOFLOW_API_KEY="), false);
  relay.stop();
});

test("local sherpa-onnx receives float32 audio, returns transcripts, and the planner gets text only", async () => {
  const client = new FakeSocket();
  const speechSockets: FakeSocket[] = [];
  const plannerPrompts: string[] = [];
  const relay = new CopilotLiveRelay(client, {
    plannerExists: () => true,
    planText: async (_agentId, prompt) => {
      plannerPrompts.push(prompt);
      return "{\"reply\":\"I heard the request.\",\"action\":null}";
    },
    createSpeechSocket: (url) => {
      assert.equal(url, "ws://127.0.0.1:6006/");
      const socket = new FakeSocket();
      speechSockets.push(socket);
      return socket;
    },
  });
  relay.attach();
  localStart(client);
  const pcm = Buffer.alloc(4);
  pcm.writeInt16LE(16_384, 0);
  pcm.writeInt16LE(-32_768, 2);
  send(client, { type: "audio", data: pcm.toString("base64") });
  await waitFor(() => speechSockets[0]?.binaryMessages().length === 1);
  const speech = speechSockets[0]!;
  const floatSamples = speech.binaryMessages()[0]!;
  assert.equal(floatSamples.readFloatLE(0), 0.5);
  assert.equal(floatSamples.readFloatLE(4), -1);
  speech.emit("message", Buffer.from(JSON.stringify({ text: "Open the browser settings", segment: 0 })));
  assert.ok(client.jsonMessages().some((message) => message.type === "speech-transcript" && message.final === false));
  send(client, { type: "audio-end" });
  assert.ok(speech.sent.includes("Done"));
  assert.ok(client.jsonMessages().some((message) => message.type === "speech-finalizing"));
  speech.emit("message", Buffer.from("Done!"));
  await waitFor(() => client.jsonMessages().some((message) => message.type === "text"));
  assert.equal(client.jsonMessages().find((message) => message.type === "text")?.text, "I heard the request.");
  assert.match(plannerPrompts[0]!, /Open the browser settings/);
  assert.match(plannerPrompts[0]!, /spoken request \(transcript\)/);
  assert.doesNotMatch(plannerPrompts[0]!, /data:image|base64/);
  assert.equal(client.jsonMessages().some((message) => message.type === "speech-ready"), true);
  assert.equal(speech.closed, true);

  send(client, { type: "audio", data: pcm.toString("base64") });
  await waitFor(() => speechSockets.length === 2 && speechSockets[1]?.binaryMessages().length === 1);
  const nextSpeech = speechSockets[1]!;
  nextSpeech.emit("message", Buffer.from(JSON.stringify({ text: "Open the browser settings", segment: 0 })));
  send(client, { type: "audio-end" });
  nextSpeech.emit("message", Buffer.from("Done!"));
  await waitFor(() => plannerPrompts.length === 2);
  assert.equal(speechSockets.length, 2);
  relay.stop();
  assert.equal(nextSpeech.closed, true);
});

test("provider-neutral planner actions remain pending until approval and are bound to the described frame", async () => {
  const client = new FakeSocket();
  let plannerCount = 0;
  const relay = new CopilotLiveRelay(client, {
    plannerExists: () => true,
    planText: async () => {
      plannerCount++;
      return JSON.stringify({ reply: "I can click the visible button.", action: { type: "click", x: 90, y: 45 } });
    },
    fetch: async () => new Response(JSON.stringify({ message: { content: "A sign-in button is visible." } }), { status: 200 }),
  });
  relay.attach();
  localStart(client);
  const frame = localFrame();
  send(client, frame);
  await waitFor(() => client.jsonMessages().some((message) => message.type === "perception"));
  send(client, { type: "text", text: "Click the sign in button" });
  await waitFor(() => client.jsonMessages().some((message) => message.type === "action-proposal"));
  const proposalMessage = client.jsonMessages().find((message) => message.type === "action-proposal")!;
  assert.equal(plannerCount, 1);
  assert.deepEqual(proposalMessage.proposal, {
    callId: proposalMessage.proposal.callId,
    mode: "browser",
    targetId: "browser-tab-1",
    frameWidth: 1_280,
    frameHeight: 800,
    frameCapturedAt: frame.capturedAt,
    action: { type: "click", x: 90, y: 45 },
  });
  assert.equal(client.jsonMessages().some((message) => message.type === "computer-action"), false);
  assert.equal(client.jsonMessages().some((message) => message.toolResponse), false);
  send(client, { type: "action-result", callId: proposalMessage.proposal.callId, approved: true });
  assert.ok(client.jsonMessages().some((message) => message.type === "action-resolved" && message.status === "dispatched" && message.approved === true));
  relay.stop();
});

test("Assisted mode dispatches only server-approved routine actions and continues after a fresh observation", async () => {
  const client = new FakeSocket();
  let plannerCalls = 0;
  let visionCalls = 0;
  const plannerPrompts: string[] = [];
  const relay = new CopilotLiveRelay(client, {
    plannerExists: () => true,
    planText: async (_agentId, prompt) => {
      plannerPrompts.push(prompt);
      plannerCalls++;
      return plannerCalls === 1
        ? JSON.stringify({ reply: "Opening Settings.", action: { type: "click", x: 80, y: 40, targetLabel: "Settings", intent: "navigation" } })
        : JSON.stringify({ reply: "Settings is now open.", action: null });
    },
    fetch: async () => {
      visionCalls++;
      return new Response(JSON.stringify({ message: { content: visionCalls === 1 ? "Dashboard with a Settings tab." : "Settings page is open." } }), { status: 200 });
    },
  });
  relay.attach();
  localStart(client, { actionPolicy: "assisted" });
  const firstFrame = localFrame();
  send(client, firstFrame);
  await waitFor(() => client.jsonMessages().some((message) => message.type === "perception"));
  send(client, { type: "text", text: "Open Settings" });
  await waitFor(() => client.jsonMessages().some((message) => message.type === "action-proposal"));
  const proposal = client.jsonMessages().find((message) => message.type === "action-proposal")!.proposal;
  assert.equal(proposal.requiresApproval, false);
  assert.equal(plannerCalls, 1);
  await waitFor(() => client.jsonMessages().some((message) => message.type === "turn-complete"));
  send(client, { type: "action-result", callId: proposal.callId, status: "dispatched" });
  await waitFor(() => client.jsonMessages().some((message) => message.type === "action-resolved" && message.status === "dispatched" && message.autoContinue === true));

  const nextFrameTime = new Date(Date.parse(firstFrame.capturedAt as string) + 1_000).toISOString();
  send(client, localFrame(nextFrameTime));
  await waitFor(() => client.jsonMessages().filter((message) => message.type === "text").length >= 2);
  assert.equal(plannerCalls, 2);
  assert.match(plannerPrompts[1]!, /Settings page is open/);
  assert.equal(visionCalls, 2);
  relay.stop();
});

test("redirecting after an automatic proposal prevents its delayed result from reviving the old task", async () => {
  const client = new FakeSocket();
  let plannerCalls = 0;
  let visionCalls = 0;
  const relay = new CopilotLiveRelay(client, {
    plannerExists: () => true,
    planText: async () => {
      plannerCalls++;
      return plannerCalls === 1
        ? JSON.stringify({ reply: "Opening Settings.", action: { type: "click", x: 80, y: 40, targetLabel: "Settings", intent: "navigation" } })
        : JSON.stringify({ reply: "I switched to the new request.", action: null });
    },
    fetch: async () => {
      visionCalls++;
      return new Response(JSON.stringify({ message: { content: "Dashboard with a Settings navigation tab." } }), { status: 200 });
    },
  });
  relay.attach();
  localStart(client, { actionPolicy: "assisted" });
  send(client, localFrame());
  await waitFor(() => client.jsonMessages().some((message) => message.type === "perception"));
  send(client, { type: "text", text: "Open Settings" });
  await waitFor(() => client.jsonMessages().some((message) => message.type === "action-proposal"));
  const proposal = client.jsonMessages().find((message) => message.type === "action-proposal")!.proposal;
  await waitFor(() => client.jsonMessages().some((message) => message.type === "turn-complete"));

  send(client, { type: "text", text: "Stop that and wait" });
  await waitFor(() => client.jsonMessages().filter((message) => message.type === "text").length >= 2);
  send(client, { type: "action-result", callId: proposal.callId, status: "dispatched" });
  await waitFor(() => client.jsonMessages().some((message) => message.type === "action-resolved" && message.callId === proposal.callId));
  const resolved = client.jsonMessages().find((message) => message.type === "action-resolved" && message.callId === proposal.callId)!;
  assert.equal(resolved.status, "dispatched");
  assert.equal(resolved.approved, true);
  assert.equal(resolved.autoContinue, false);

  send(client, localFrame(new Date(Date.now() + 10).toISOString()));
  await waitFor(() => client.jsonMessages().filter((message) => message.type === "perception").length >= 2);
  assert.equal(plannerCalls, 2, "a stale automatic action result must not restart the redirected task");
  assert.equal(visionCalls, 2);
  relay.stop();
});

test("automation pace delays assisted continuation but a faster setting never skips the fresh-frame gate", async () => {
  const client = new FakeSocket();
  let plannerCalls = 0;
  let visionCalls = 0;
  const relay = new CopilotLiveRelay(client, {
    plannerExists: () => true,
    planText: async () => {
      plannerCalls++;
      return plannerCalls === 1
        ? JSON.stringify({ reply: "Opening Settings.", action: { type: "click", x: 80, y: 40, targetLabel: "Settings", intent: "navigation" } })
        : JSON.stringify({ reply: "Settings is open.", action: null });
    },
    fetch: async () => {
      visionCalls++;
      return new Response(JSON.stringify({ message: { content: "Dashboard with a Settings navigation tab." } }), { status: 200 });
    },
  });
  relay.attach();
  localStart(client, { actionPolicy: "assisted", automationPace: "careful" });
  assert.equal(client.jsonMessages().find((message) => message.type === "ready")?.automationPace, "careful");
  send(client, localFrame());
  await waitFor(() => client.jsonMessages().some((message) => message.type === "perception"));
  send(client, { type: "text", text: "Open Settings" });
  await waitFor(() => client.jsonMessages().some((message) => message.type === "action-proposal"));
  const proposal = client.jsonMessages().find((message) => message.type === "action-proposal")!.proposal;
  assert.equal(proposal.requiresApproval, false);
  await waitFor(() => client.jsonMessages().some((message) => message.type === "turn-complete"));
  send(client, { type: "action-result", callId: proposal.callId, status: "dispatched" });
  await waitFor(() => client.jsonMessages().some((message) => message.type === "action-resolved" && message.status === "dispatched" && message.autoContinue === true));

  send(client, localFrame(new Date(Date.now() + 10).toISOString()));
  await waitFor(() => client.jsonMessages().filter((message) => message.type === "perception").length >= 2);
  assert.equal(plannerCalls, 1, "careful pace must wait even after the fresh frame arrives");
  send(client, { type: "set-automation-pace", pace: "fast" });
  await waitFor(() => client.jsonMessages().filter((message) => message.type === "text").length >= 2);
  assert.ok(client.jsonMessages().some((message) => message.type === "automation-pace" && message.pace === "fast"));
  assert.equal(plannerCalls, 2);
  assert.equal(visionCalls, 2);
  relay.stop();
});

test("dispatch failure is distinct from decline and cannot start Assisted continuation", async () => {
  const client = new FakeSocket();
  let plannerCalls = 0;
  const relay = new CopilotLiveRelay(client, {
    plannerExists: () => true,
    planText: async () => {
      plannerCalls++;
      return JSON.stringify({
        reply: "Opening Settings.",
        action: { type: "click", x: 80, y: 40, targetLabel: "Settings", intent: "navigation" },
      });
    },
    fetch: async () => new Response(JSON.stringify({ message: { content: "Dashboard with a Settings navigation tab." } }), { status: 200 }),
  });
  relay.attach();
  localStart(client, { actionPolicy: "assisted" });
  send(client, localFrame());
  await waitFor(() => client.jsonMessages().some((message) => message.type === "perception"));
  send(client, { type: "text", text: "Open Settings" });
  await waitFor(() => client.jsonMessages().some((message) => message.type === "action-proposal"));
  const proposal = client.jsonMessages().find((message) => message.type === "action-proposal")!.proposal;
  assert.equal(proposal.requiresApproval, false);
  await waitFor(() => client.jsonMessages().some((message) => message.type === "turn-complete"));

  send(client, { type: "action-result", callId: proposal.callId, status: "failed", detail: "native input request failed" });
  await waitFor(() => client.jsonMessages().some((message) => message.type === "action-resolved" && message.callId === proposal.callId && message.status === "failed"));
  const resolved = client.jsonMessages().find((message) => message.type === "action-resolved" && message.callId === proposal.callId)!;
  assert.equal(resolved.approved, false);
  assert.equal(resolved.autoContinue, false);
  assert.equal(plannerCalls, 1);
  relay.stop();
});

test("manual takeover interrupts assisted planning, gates new actions, and can resume assistance explicitly", async () => {
  const client = new FakeSocket();
  let plannerCalls = 0;
  const relay = new CopilotLiveRelay(client, {
    plannerExists: () => true,
    planText: async (_agentId, _prompt, signal) => {
      plannerCalls++;
      if (plannerCalls === 1) {
        return new Promise<string>((_resolve, reject) => {
          signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
        });
      }
      return JSON.stringify({
        reply: "Opening Settings.",
        action: { type: "click", x: 80, y: 40, targetLabel: "Settings", intent: "navigation" },
      });
    },
    fetch: async () => new Response(JSON.stringify({ message: { content: "Dashboard with a Settings navigation tab." } }), { status: 200 }),
  });
  relay.attach();
  localStart(client, { actionPolicy: "assisted" });
  send(client, localFrame());
  await waitFor(() => client.jsonMessages().some((message) => message.type === "perception"));

  send(client, { type: "text", text: "Start a long task" });
  await waitFor(() => client.jsonMessages().some((message) => message.type === "planning"));
  send(client, { type: "takeover" });
  await waitFor(() => client.jsonMessages().some((message) => message.type === "control-state" && message.takenOver === true));
  await waitFor(() => client.jsonMessages().some((message) => message.type === "turn-interrupted"));

  send(client, { type: "text", text: "Open Settings" });
  await waitFor(() => client.jsonMessages().filter((message) => message.type === "action-proposal").length === 1);
  const manualProposal = client.jsonMessages().find((message) => message.type === "action-proposal")!.proposal;
  assert.equal(manualProposal.requiresApproval, undefined);
  send(client, { type: "action-result", callId: manualProposal.callId, status: "declined" });
  await waitFor(() => client.jsonMessages().some((message) => message.type === "action-resolved" && message.status === "declined" && message.approved === false));

  send(client, { type: "resume-control", actionPolicy: "assisted" });
  await waitFor(() => client.jsonMessages().some((message) => message.type === "control-state" && message.takenOver === false && message.actionPolicy === "assisted"));
  send(client, { type: "text", text: "Open Settings again" });
  await waitFor(() => client.jsonMessages().filter((message) => message.type === "action-proposal").length === 2);
  const assistedProposal = client.jsonMessages().filter((message) => message.type === "action-proposal")[1]!.proposal;
  assert.equal(assistedProposal.requiresApproval, false);
  send(client, { type: "action-result", callId: assistedProposal.callId, status: "refused", detail: "frame is stale" });
  await waitFor(() => client.jsonMessages().some((message) => message.type === "action-resolved" && message.callId === assistedProposal.callId && message.status === "refused"));
  const refused = client.jsonMessages().find((message) => message.type === "action-resolved" && message.callId === assistedProposal.callId)!;
  assert.equal(refused.approved, false);
  assert.equal(refused.autoContinue, false);
  assert.equal(plannerCalls, 3);
  relay.stop();
});

test("a new Copilot instruction interrupts and redirects an in-flight planner turn", async () => {
  const client = new FakeSocket();
  let plannerCalls = 0;
  const relay = new CopilotLiveRelay(client, {
    plannerExists: () => true,
    planText: async (_agentId, _prompt, signal) => {
      plannerCalls++;
      if (plannerCalls === 1) {
        return new Promise<string>((_resolve, reject) => {
          signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
        });
      }
      return JSON.stringify({ reply: "I switched to the newer instruction.", action: null });
    },
  });
  relay.attach();
  localStart(client);
  send(client, { type: "text", text: "Start a long task" });
  await waitFor(() => client.jsonMessages().some((message) => message.type === "planning"));
  send(client, { type: "text", text: "Stop and summarize the current screen instead" });
  await waitFor(() => client.jsonMessages().some((message) => message.type === "text"));
  assert.equal(plannerCalls, 2);
  assert.ok(client.jsonMessages().some((message) => message.type === "turn-interrupted" && message.redirected === true));
  assert.equal(client.jsonMessages().find((message) => message.type === "text")?.text, "I switched to the newer instruction.");
  relay.stop();
});

test("planner cannot propose an action without a described fresh frame", async () => {
  const client = new FakeSocket();
  const relay = new CopilotLiveRelay(client, {
    plannerExists: () => true,
    planText: async () => "{\"reply\":\"I will click it.\",\"action\":{\"type\":\"click\",\"x\":1,\"y\":1}}",
  });
  relay.attach();
  localStart(client);
  send(client, { type: "text", text: "Click" });
  await waitFor(() => client.jsonMessages().some((message) => message.type === "action-rejected"));
  assert.equal(client.jsonMessages().some((message) => message.type === "action-proposal"), false);
  relay.stop();
});

test("Gemini Live cloud perception sends images/audio to Gemini but text-only plans go to OpenCrew", async () => {
  const client = new FakeSocket();
  const upstream = new FakeSocket();
  let upstreamUrl = "";
  const plannerPrompts: string[] = [];
  const relay = new CopilotLiveRelay(client, {
    apiKey: "unit-test-key",
    model: "example-live",
    sessionToken: "unit-test-session",
    plannerExists: () => true,
    planText: async (_agentId, prompt) => {
      plannerPrompts.push(prompt);
      return "{\"reply\":\"The page shows a sign-in form.\",\"action\":null}";
    },
    createUpstream: (url) => { upstreamUrl = url; return upstream; },
  });
  relay.attach();
  send(client, { type: "start", mode: "browser", perception: "cloud-gemini", plannerAgentId: "planner-1", token: "unit-test-session" });
  assert.match(upstreamUrl, /google\.ai\.generativelanguage\.v1beta/);
  assert.ok(upstreamUrl.includes("unit-test-key"));
  upstream.emit("open");
  const setup = upstream.jsonMessages()[0]!;
  assert.equal(setup.setup.model, "models/example-live");
  assert.equal("tools" in setup.setup, false);
  upstream.emit("message", Buffer.from(JSON.stringify({ setupComplete: {} })));
  assert.ok(client.jsonMessages().some((message) => message.type === "ready"));

  const frame = localFrame();
  send(client, frame);
  assert.deepEqual(upstream.jsonMessages().at(-1)?.realtimeInput?.mediaChunks?.[0], { mimeType: "image/jpeg", data: "YWJj" });
  upstream.emit("message", Buffer.from(JSON.stringify({
    serverContent: { modelTurn: { parts: [{ text: "SCREEN_OBSERVATION: A sign-in form is visible." }] }, turnComplete: true },
  })));
  assert.ok(client.jsonMessages().some((message) => message.type === "perception" && message.source === "gemini-live"));
  send(client, { type: "audio", data: "AAAA" });
  assert.deepEqual(upstream.jsonMessages().at(-1)?.realtimeInput?.mediaChunks?.[0], { mimeType: "audio/pcm;rate=16000", data: "AAAA" });
  upstream.emit("message", Buffer.from(JSON.stringify({
    serverContent: { inputTranscription: { text: "What does this form ask for?", finished: true } },
  })));
  await waitFor(() => client.jsonMessages().some((message) => message.type === "text"));
  assert.match(plannerPrompts[0]!, /What does this form ask for/);
  assert.doesNotMatch(plannerPrompts[0]!, /data:image|base64/);
  relay.stop();
  assert.equal(upstream.closed, true);
});

test("Copilot rejects missing credentials, invalid session tokens, and non-local speech endpoints before connecting", () => {
  const client = new FakeSocket();
  let upstreamCreated = false;
  const noKeyRelay = new CopilotLiveRelay(client, {
    plannerExists: () => true,
    planText: async () => "{}",
    createUpstream: () => { upstreamCreated = true; return new FakeSocket(); },
  });
  noKeyRelay.attach();
  send(client, { type: "start", mode: "browser", perception: "cloud-gemini", plannerAgentId: "planner-1" });
  assert.match(String(client.jsonMessages().find((message) => message.type === "error")?.message), /not configured/i);
  assert.equal(upstreamCreated, false);
  noKeyRelay.stop();

  const secondClient = new FakeSocket();
  const tokenRelay = new CopilotLiveRelay(secondClient, {
    apiKey: "test-key",
    sessionToken: "expected-token",
    plannerExists: () => true,
    planText: async () => "{}",
    createUpstream: () => { upstreamCreated = true; return new FakeSocket(); },
  });
  tokenRelay.attach();
  send(secondClient, { type: "start", mode: "browser", perception: "cloud-gemini", plannerAgentId: "planner-1", token: "wrong-token" });
  assert.match(String(secondClient.jsonMessages().find((message) => message.type === "error")?.message), /token is invalid/i);
  assert.equal(upstreamCreated, false);
  tokenRelay.stop();

  const localClient = new FakeSocket();
  let speechCreated = false;
  const localRelay = new CopilotLiveRelay(localClient, {
    plannerExists: () => true,
    planText: async () => "{}",
    sherpaOnnxWsUrl: "ws://example.com:6006",
    createSpeechSocket: () => { speechCreated = true; return new FakeSocket(); },
  });
  localRelay.attach();
  localStart(localClient);
  send(localClient, { type: "audio", data: "AAAA" });
  assert.equal(speechCreated, false);
  assert.match(String(localClient.jsonMessages().find((message) => message.type === "error")?.message), /loopback/i);
  localRelay.stop();
});

test("unapproved Copilot action proposals expire without dispatch", async () => {
  const client = new FakeSocket();
  const relay = new CopilotLiveRelay(client, {
    actionTimeoutMs: 15,
    plannerExists: () => true,
    planText: async () => "{\"reply\":\"Clicking now.\",\"action\":{\"type\":\"click\",\"x\":90,\"y\":45}}",
    fetch: async () => new Response(JSON.stringify({ message: { content: "A button is visible." } }), { status: 200 }),
  });
  relay.attach();
  localStart(client);
  send(client, localFrame());
  await waitFor(() => client.jsonMessages().some((message) => message.type === "perception"));
  send(client, { type: "text", text: "Click the button" });
  await waitFor(() => client.jsonMessages().some((message) => message.type === "action-proposal"));
  await waitFor(() => client.jsonMessages().some((message) => message.type === "action-expired"), 500);
  assert.equal(client.jsonMessages().some((message) => message.type === "computer-action"), false);
  relay.stop();
});

test("Copilot planner uses a text-only OpenAI-compatible request without MCP/tools or stored turns", async () => {
  const directory = await mkdtemp(join(tmpdir(), "opencrew-copilot-runtime-"));
  const server = createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk.toString();
    const request = JSON.parse(body) as Record<string, any>;
    assert.equal(request.model, "mock-planner");
    assert.equal("tools" in request, false);
    assert.equal(request.messages[0].role, "system");
    assert.equal(request.messages[0].content, COPILOT_PLANNER_INSTRUCTIONS);
    assert.match(request.messages[1].content, /Click the sign in button/);
    res.writeHead(200, { "content-type": "text/event-stream" });
    const plannerOutput = JSON.stringify({ reply: "Done", action: null });
    res.end(`data: ${JSON.stringify({ choices: [{ delta: { content: plannerOutput } }] })}\n\ndata: [DONE]\n\n`);
  });
  try {
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const store = new Store(join(directory, "db.json"));
    await store.ready;
    const agent = {
      id: "planner-http",
      name: "Text planner",
      role: "Copilot planner",
      avatar: "🤖",
      color: "#000000",
      provider: "openai-compatible" as const,
      model: "mock-planner",
      providerMode: "pinned" as const,
      instructions: "old instructions",
      workspacePath: directory,
      instructionFile: "AGENTS.md" as const,
      extraArgs: ["unsafe-user-arg"],
      env: { OPENAI_BASE_URL: `http://127.0.0.1:${address.port}/v1`, OPENAI_API_KEY: "unit-test-key" },
      skills: ["skill_browser"],
      mcpServers: ["mcp_composio"],
      autoApprove: true,
      status: "idle" as const,
      pinned: false,
      createdAt: new Date(0).toISOString(),
      updatedAt: new Date(0).toISOString(),
    } satisfies Agent;
    store.upsertAgent(agent);
    const runtime = new AgentRuntime(store);
    const result = await runtime.runCopilotPlanner({
      agentId: agent.id,
      prompt: "Click the sign in button",
      instructions: COPILOT_PLANNER_INSTRUCTIONS,
      signal: new AbortController().signal,
    });
    assert.equal(result, "{\"reply\":\"Done\",\"action\":null}");
    assert.equal(store.agent(agent.id)?.status, "idle");
  } finally {
    server.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test("OpenCode text-only planner configuration denies all tools", () => {
  const ctx = {
    agent: { model: "opencode/big-pickle", instructions: "plan", mcpServers: [], extraArgs: [] } as any,
    instructionFile: "AGENTS.md",
    env: {},
    toolPolicy: "deny" as const,
  } as any;
  const config = buildOpenCodeConfig(ctx);
  assert.deepEqual(config.permission, { "*": "deny" });
});

test("native coordinate mapping and Linux input argument building are shell-safe", () => {
  assert.deepEqual(mapFramePoint({ x: 640, y: 360 }, { width: 1_280, height: 720 }, { x: -1_280, y: 0, width: 1_280, height: 720 }), {
    x: -640, y: 360,
  });
  const typed = linuxInputCommand({ type: "typeText", text: "quoted ; $(not-a-command)" });
  assert.equal(typed.command, "xdotool");
  assert.ok(typed.args.includes("quoted ; $(not-a-command)"));
  assert.equal(typed.args.includes(";"), false);
  assert.throws(() => mapFramePoint({ x: 1280, y: 0 }, { width: 1280, height: 720 }, { x: 0, y: 0, width: 1280, height: 720 }), /outside the captured frame/);
});

test("native desktop controller maps and dispatches an approved action through a fake X11 backend", async () => {
  const directory = await mkdtemp(join(tmpdir(), "opencrew-native-copilot-"));
  try {
    const xdotool = join(directory, "xdotool");
    await writeFile(xdotool, "mock executable is never launched");
    const source = {
      id: "screen:1:0",
      display_id: "1",
      name: "Mock display",
      thumbnail: { toJPEG: () => Buffer.from("jpeg"), getSize: () => ({ width: 1_280, height: 720 }) },
    };
    const host: DesktopCaptureHost = {
      getSources: async () => [source],
      getAllDisplays: () => [{ id: 1, bounds: { x: 100, y: 50, width: 1_600, height: 900 }, scaleFactor: 1.5 }],
      getPrimaryDisplay: () => ({ id: 1, bounds: { x: 100, y: 50, width: 1_600, height: 900 }, scaleFactor: 1.5 }),
      getScreenPermission: () => "not-required",
    };
    let observed: { action?: ComputerAction; point?: { x: number; y: number }; platform?: string; command?: string } = {};
    const controller = new NativeDesktopController(host, "linux", { DISPLAY: ":77", PATH: directory }, async (action, point, platform, command) => {
      observed = { action, point, platform, command };
    });
    const status = await controller.status();
    assert.equal(status.inputAvailable, true);
    const frame = await controller.capture(source.id);
    assert.equal(frame.width, 1_280);
    assert.equal(frame.name, "Mock display");
    assert.equal(frame.dataUrl, "data:image/jpeg;base64,anBlZw==");
    const result = await controller.performAction({ type: "click", x: 320, y: 180 }, source.id, { width: 1_280, height: 720 });
    assert.deepEqual(observed, {
      action: { type: "click", x: 320, y: 180 },
      point: { x: 750, y: 413 },
      platform: "linux",
      command: xdotool,
    });
    assert.deepEqual(result, { dispatched: true, verified: false });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
