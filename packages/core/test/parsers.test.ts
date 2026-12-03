import { test } from "node:test";
import assert from "node:assert/strict";
import { parseOpenCodeLine, parseOpenCodeFinal, detectStoppedEarly } from "../src/providers/opencode";
import { parseGeminiLine } from "../src/providers/gemini";
import { parseClaudeLine } from "../src/providers/claude";
import { parseCodexLine } from "../src/providers/codex";
import type { ParsedEvent } from "../src/providers/types";

function collect(parser: (line: string, emit: (e: ParsedEvent) => void) => void, lines: string[]): ParsedEvent[] {
  const events: ParsedEvent[] = [];
  for (const line of lines) parser(line, (e) => events.push(e));
  return events;
}

test("opencode: text, session, tool, usage events", () => {
  const events = collect(parseOpenCodeLine, [
    JSON.stringify({ type: "text", part: { text: "Hello" }, sessionID: "ses_1" }),
    JSON.stringify({ type: "tool_use", part: { tool: "bash", state: { status: "completed", input: { command: "ls -la" }, output: "a\nb" } } }),
    JSON.stringify({ type: "step_finish", part: { cost: 0.0042, tokens: { input: 100, output: 20 } } }),
  ]);
  const text = events.find((e) => e.type === "text");
  assert.deepEqual(text, { type: "text", text: "Hello" });
  assert.ok(events.some((e) => e.type === "session" && e.sessionId === "ses_1"));
  const step = events.find((e) => e.type === "step" && e.step.kind === "command");
  assert.ok(step && step.type === "step" && step.step.title.includes("ls -la"));
  const usage = events.find((e) => e.type === "usage");
  assert.ok(usage && usage.type === "usage" && usage.usage.inputTokens === 100 && usage.usage.costUsd === 0.0042);
});

test("opencode: final parser extracts text from json stream", () => {
  const stdout = [
    JSON.stringify({ type: "text", part: { text: "Part one. " } }),
    JSON.stringify({ type: "text", part: { text: "Part two." }, sessionID: "s2" }),
  ].join("\n");
  const events: ParsedEvent[] = [];
  const result = parseOpenCodeFinal(stdout, (e) => events.push(e));
  assert.equal(result.text, "Part one. Part two.");
  assert.equal(result.sessionId, "s2");
});

test("opencode: stopped-early detection", () => {
  assert.equal(detectStoppedEarly("I fixed the bug. Would you like me to add tests?"), true);
  assert.equal(detectStoppedEarly("Done. All tests pass. DONE"), false);
});

test("gemini: init/message/tool/result", () => {
  const events = collect(parseGeminiLine, [
    JSON.stringify({ type: "init", session_id: "g1", model: "gemini-2.5-pro" }),
    JSON.stringify({ type: "message", role: "assistant", content: "Working on it", delta: true }),
    JSON.stringify({ type: "tool_use", tool_name: "write_file", parameters: { file_path: "/tmp/a.ts", content: "x" } }),
    JSON.stringify({ type: "tool_result", status: "success", output: "wrote file" }),
    JSON.stringify({ type: "result", status: "success", stats: { tokens: { input: 10, output: 5 }, duration_ms: 1200 } }),
  ]);
  assert.ok(events.some((e) => e.type === "session" && e.sessionId === "g1"));
  assert.ok(events.some((e) => e.type === "text" && e.text === "Working on it"));
  const step = events.find((e) => e.type === "step" && e.step.path === "/tmp/a.ts");
  assert.ok(step);
  const usage = events.find((e) => e.type === "usage");
  assert.ok(usage && usage.type === "usage" && usage.usage.durationMs === 1200);
});

test("claude: assistant blocks, tool use, result", () => {
  const events = collect(parseClaudeLine, [
    JSON.stringify({ type: "system", subtype: "init", session_id: "c1" }),
    JSON.stringify({ type: "assistant", message: { content: [{ type: "text", text: "Hi" }, { type: "tool_use", name: "Bash", input: { command: "pwd" } }] } }),
    JSON.stringify({ type: "user", message: { content: [{ type: "tool_result", content: "/home", is_error: false }] } }),
    JSON.stringify({ type: "result", is_error: false, total_cost_usd: 0.01, duration_ms: 500, usage: { input_tokens: 3, output_tokens: 4 } }),
  ]);
  assert.ok(events.some((e) => e.type === "session" && e.sessionId === "c1"));
  assert.ok(events.some((e) => e.type === "text" && e.text === "Hi"));
  assert.ok(events.some((e) => e.type === "step" && e.step.kind === "command"));
  assert.ok(events.some((e) => e.type === "step" && e.step.kind === "tool-result"));
  assert.ok(events.some((e) => e.type === "usage" && e.usage.costUsd === 0.01));
});

test("codex: thread, command, file change, turn usage", () => {
  const events = collect(parseCodexLine, [
    JSON.stringify({ type: "thread.started", thread_id: "t1" }),
    JSON.stringify({ type: "item.completed", item: { type: "agent_message", text: "Done" } }),
    JSON.stringify({ type: "item.completed", item: { type: "command_execution", command: "npm test", aggregated_output: "ok" } }),
    JSON.stringify({ type: "item.completed", item: { type: "file_change", changes: [{ kind: "update", path: "a.ts" }] } }),
    JSON.stringify({ type: "turn.completed", usage: { input_tokens: 7, output_tokens: 2 } }),
  ]);
  assert.ok(events.some((e) => e.type === "session" && e.sessionId === "t1"));
  assert.ok(events.some((e) => e.type === "text" && e.text === "Done"));
  assert.ok(events.some((e) => e.type === "step" && e.step.kind === "command"));
  assert.ok(events.some((e) => e.type === "step" && e.step.path === "a.ts"));
  assert.ok(events.some((e) => e.type === "usage" && e.usage.inputTokens === 7));
});
