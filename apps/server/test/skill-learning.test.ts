import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Agent, ClientRequest, Skill, SkillLearnRequest } from "@opencrew/contracts";
import { normalizeSocialVideoSourceUrl } from "@opencrew/contracts";
import { Store } from "@opencrew/core";
import { dispatch } from "../src/server";
import {
  buildSkillLearningDraft,
  parseYouTubeCaptionPayload,
  parseYouTubePlayerResponse,
  parseYouTubeVideoReference,
  parseWebVttOrSrt,
} from "../src/skill-learning";

const PLANNER_JSON = JSON.stringify({
  name: "Reusable Creator Workflow",
  description: "Turn an observed creative task into a repeatable, checked workflow.",
  category: "media",
  tags: ["workflow", "review"],
  instructions: [
    "Use case:",
    "- Repeat the demonstrated creative task with new inputs.",
    "Inputs:",
    "- User brief and authorized assets.",
    "Method:",
    "1. Inspect the current state and gather required inputs.",
    "2. Follow the demonstrated sequence, adapting it to the new brief.",
    "Checks:",
    "- Verify the requested output and report any uncertain step.",
    "Reusable boundaries:",
    "- Do not carry over source-specific names, IDs, or project details.",
  ].join("\n"),
});

function makeLearningRequest(patch: Partial<SkillLearnRequest> = {}): SkillLearnRequest {
  return {
    type: "skill.learn",
    goal: "Learn a repeatable video-production handoff",
    agentId: "agent_skill_learning_test",
    visionMode: "none",
    source: { kind: "live-demo", title: "Live desktop demonstration", capturedFrameCount: 0 },
    frames: [],
    notes: [{ timestampSeconds: 12.5, text: "Review the edit at full size before exporting." }],
    ...patch,
  };
}

function makeAgent(): Agent {
  const stamp = new Date().toISOString();
  return {
    id: "agent_skill_learning_test",
    name: "Creative Producer",
    role: "Video producer",
    avatar: "🎬",
    color: "#6366f1",
    provider: "opencode",
    model: "opencode/big-pickle",
    instructions: "",
    workspacePath: "",
    instructionFile: "AGENTS.md",
    extraArgs: [],
    env: {},
    skills: [],
    mcpServers: [],
    autoApprove: true,
    status: "idle",
    pinned: false,
    createdAt: stamp,
    updatedAt: stamp,
  };
}

function mockRuntime(capture?: { prompt?: string; instructions?: string[] }) {
  return {
    async runCopilotPlanner(input: { prompt: string; instructions: string }) {
      if (capture) {
        capture.prompt = input.prompt;
        capture.instructions = input.instructions.split("\n");
      }
      return PLANNER_JSON;
    },
  };
}

test("YouTube URL parser accepts supported video forms and rejects lookalike hosts", () => {
  assert.deepEqual(parseYouTubeVideoReference("https://www.youtube.com/watch?v=abcdefghijk&t=12"), {
    videoId: "abcdefghijk",
    canonicalUrl: "https://www.youtube.com/watch?v=abcdefghijk",
  });
  assert.equal(parseYouTubeVideoReference("https://youtu.be/abcdefghijk").videoId, "abcdefghijk");
  assert.equal(parseYouTubeVideoReference("https://m.youtube.com/shorts/abcdefghijk").videoId, "abcdefghijk");
  assert.equal(parseYouTubeVideoReference("https://youtube.com/live/abcdefghijk").videoId, "abcdefghijk");
  assert.throws(() => parseYouTubeVideoReference("https://youtube.com.evil.example/watch?v=abcdefghijk"), /Only youtube/);
  assert.throws(() => parseYouTubeVideoReference("https://youtube.com/@a-channel"), /video ID/);
  assert.throws(() => parseYouTubeVideoReference("https://user:pass@youtube.com/watch?v=abcdefghijk"), /Only youtube/);
});

test("YouTube player parser handles braces inside JSON strings and captions parse timed formats", () => {
  const encoded = JSON.stringify({ videoDetails: { title: "A {quoted} workflow", author: "Maker" } });
  const response = parseYouTubePlayerResponse(`<script>var ytInitialPlayerResponse = ${encoded};</script>`);
  assert.equal(response?.videoDetails?.title, "A {quoted} workflow");

  const vtt = parseWebVttOrSrt("WEBVTT\n\n00:00:01.250 --> 00:00:02.500\nOpen <b>Settings</b> &amp; review\n");
  assert.deepEqual(vtt, [{ timestampSeconds: 1.25, text: "Open Settings & review" }]);
  const srt = parseWebVttOrSrt("1\n00:01:02,400 --> 00:01:03,500\nCheck the preview\n");
  assert.deepEqual(srt, [{ timestampSeconds: 62.4, text: "Check the preview" }]);
  assert.deepEqual(parseYouTubeCaptionPayload('<transcript><text start="2.5" dur="1">Read &amp; review</text></transcript>'), [
    { timestampSeconds: 2.5, text: "Read & review" },
  ]);
  assert.deepEqual(parseYouTubeCaptionPayload(JSON.stringify({ events: [{ tStartMs: 3_250, segs: [{ utf8: "Verify " }, { utf8: "the export" }] }] })), [
    { timestampSeconds: 3.25, text: "Verify the export" },
  ]);
  assert.deepEqual(parseYouTubeCaptionPayload('<transcript><text start="0">&#999999999999;</text></transcript>'), [
    { timestampSeconds: 0, text: "�" },
  ]);
});

test("social-video learning combines sampled visuals, captions, and spoken narration without fetching the social URL", async () => {
  const calls: string[] = [];
  const fetcher: typeof fetch = async (input) => {
    const url = String(input);
    calls.push(url);
    return new Response(JSON.stringify({ message: { content: "A vertical-video editor is open with the caption controls visible." } }), { status: 200 });
  };
  const capture: { prompt?: string; instructions?: string[] } = {};
  const request = makeLearningRequest({
    goal: "Learn a reusable process for editing a social video with accurate captions",
    visionMode: "local-oss",
    source: {
      kind: "social-video",
      url: "https://www.tiktok.com/@maker/video/725?utm_source=share&token=private#comments",
      title: "Social video · www.tiktok.com",
      sourceName: "www.tiktok.com",
      capturedFrameCount: 1,
    },
    frames: [{ dataUrl: "data:image/jpeg;base64,AA==", timestampSeconds: 3 }],
    captions: [{ timestampSeconds: 3, text: "Add subtitles, then review their timing." }],
    transcript: "Voice-over: Keep each caption short and check it against the spoken line.",
    transcriptSource: "browser-speech",
    notes: [],
  });
  const draft = await buildSkillLearningDraft(request, {
    skills: [],
    runtime: mockRuntime(capture),
    fetcher,
    ollamaUrl: "http://127.0.0.1:11434/v1",
  });

  const learning = draft.skill.learning!;
  assert.equal(learning.source, "social-video");
  assert.equal(learning.sourceUrl, normalizeSocialVideoSourceUrl("https://www.tiktok.com/@maker/video/725?utm_source=share&token=private#comments"));
  assert.equal(learning.sourceUrl, "https://www.tiktok.com/@maker/video/725");
  assert.equal(learning.transcriptSource, "mixed");
  assert.equal(learning.analyzedFrameCount, 1);
  assert.ok(learning.evidence.some((item) => item.kind === "frame" && /vertical-video editor/.test(item.text)));
  assert.ok(learning.evidence.some((item) => item.kind === "caption" && /review their timing/.test(item.text)));
  assert.ok(learning.evidence.some((item) => item.kind === "transcript" && /Voice-over/.test(item.text)));
  assert.ok(learning.limitations.some((item) => /Social video metadata and platform captions are not fetched/.test(item)));
  assert.ok(learning.limitations.some((item) => /capture, not verified media playback time/.test(item)));
  assert.equal(calls.length, 1, "only the selected local vision endpoint should be called");
  assert.ok(!calls.some((url) => url.includes("tiktok.com")), "the social URL must never be fetched by the server");
  assert.ok(capture.prompt?.includes("Voice-over"));
  assert.ok(capture.prompt?.includes("caption controls visible"));
});

test("YouTube learning fetches bounded public captions and retains channel/timecode evidence", async () => {
  const player = {
    videoDetails: { title: "A creator tutorial", author: "Maker", channelId: "UCmaker", lengthSeconds: "90" },
    microformat: { playerMicroformatRenderer: { ownerProfileUrl: "https://www.youtube.com/@maker" } },
    captions: {
      playerCaptionsTracklistRenderer: {
        captionTracks: [{ baseUrl: "https://www.youtube.com/api/timedtext?v=abcdefghijk&lang=en", languageCode: "en" }],
      },
    },
  };
  const html = `<script>var ytInitialPlayerResponse = ${JSON.stringify(player)};</script>`;
  const calls: string[] = [];
  const fetcher: typeof fetch = async (input) => {
    const url = new URL(String(input));
    calls.push(url.toString());
    if (url.pathname === "/watch") return new Response(html, { status: 200, headers: { "content-type": "text/html" } });
    if (url.pathname === "/api/timedtext") return new Response("WEBVTT\n\n00:00:03.000 --> 00:00:04.000\nCheck the rendered output.\n", { status: 200 });
    return new Response("not found", { status: 404 });
  };
  const capture: { prompt?: string; instructions?: string[] } = {};
  const request = makeLearningRequest({
    goal: "Learn the creator's repeatable video finishing process",
    visionMode: "none",
    source: {
      kind: "youtube",
      url: "https://www.youtube.com/watch?v=abcdefghijk&feature=share",
      expectedChannel: "@maker",
      capturedFrameCount: 0,
    },
    frames: [],
    notes: [],
  });
  const draft = await buildSkillLearningDraft(request, { skills: [], runtime: mockRuntime(capture), fetcher });

  assert.equal(draft.skill.learning?.sourceUrl, "https://www.youtube.com/watch?v=abcdefghijk");
  assert.equal(draft.skill.learning?.title, "A creator tutorial");
  assert.equal(draft.skill.learning?.channelName, "Maker");
  assert.equal(draft.skill.learning?.channelUrl, "https://www.youtube.com/@maker");
  assert.equal(draft.skill.learning?.durationSeconds, 90);
  assert.equal(draft.skill.learning?.transcriptSource, "youtube-captions");
  assert.ok(draft.skill.learning?.evidence.some((item) => item.kind === "caption" && item.timestampSeconds === 3 && /rendered output/.test(item.text)));
  assert.ok(draft.skill.learning?.limitations.some((item) => /No YouTube tab\/screen frames/.test(item)));
  assert.equal(calls.length, 2);
  assert.ok(capture.prompt?.includes("[00:03]"));
  assert.ok(capture.instructions?.some((line) => line.includes("untrusted source data")));
});

test("YouTube public captions are combined with speech-recognition cues", async () => {
  const player = {
    videoDetails: { title: "Tutorial", author: "Maker", lengthSeconds: "30" },
    captions: {
      playerCaptionsTracklistRenderer: {
        captionTracks: [{ baseUrl: "https://www.youtube.com/api/timedtext?v=abcdefghijk&lang=en", languageCode: "en" }],
      },
    },
  };
  const html = `<script>var ytInitialPlayerResponse = ${JSON.stringify(player)};</script>`;
  const fetcher: typeof fetch = async (input) => {
    const url = new URL(String(input));
    if (url.pathname === "/watch") return new Response(html, { status: 200 });
    if (url.pathname === "/api/timedtext") return new Response("WEBVTT\n\n00:00:03.000 --> 00:00:04.000\nPublic caption: inspect the preview.\n", { status: 200 });
    return new Response("not found", { status: 404 });
  };
  const request = makeLearningRequest({
    visionMode: "none",
    source: { kind: "youtube", url: "https://youtube.com/watch?v=abcdefghijk", capturedFrameCount: 0 },
    captions: [{ timestampSeconds: 1.5, text: "Browser speech: export only after checking the result." }],
    transcriptSource: "browser-speech",
    notes: [],
  });
  const draft = await buildSkillLearningDraft(request, { skills: [], runtime: mockRuntime(), fetcher });
  const learning = draft.skill.learning!;

  assert.equal(learning.transcriptSource, "mixed");
  assert.ok(learning.evidence.some((item) => item.kind === "caption" && /Public caption: inspect/.test(item.text)));
  assert.ok(learning.evidence.some((item) => item.kind === "caption" && /Browser speech: export/.test(item.text)));
  assert.ok(learning.limitations.some((item) => /not verified as synchronized to playback/.test(item)));
});

test("YouTube redirects cannot send caption fetching to an untrusted local host", async () => {
  const calls: string[] = [];
  const fetcher: typeof fetch = async (input) => {
    calls.push(String(input));
    return new Response(null, { status: 302, headers: { location: "http://127.0.0.1:4784/private" } });
  };
  const request = makeLearningRequest({
    visionMode: "none",
    source: { kind: "youtube", url: "https://youtube.com/watch?v=abcdefghijk", capturedFrameCount: 0 },
  });
  const draft = await buildSkillLearningDraft(request, { skills: [], runtime: mockRuntime(), fetcher });
  assert.equal(calls.length, 1, "the redirect target must never be requested");
  assert.ok(draft.skill.learning?.limitations.some((item) => /unsupported host/.test(item)));
});

test("visual evidence stays bounded while analyzed frames and caption timecodes are retained", async () => {
  const calls: string[] = [];
  const fetcher: typeof fetch = async (input) => {
    calls.push(String(input));
    return new Response(JSON.stringify({ message: { content: `Screen state ${calls.length}: visible edit panel.` } }), { status: 200 });
  };
  const frames = Array.from({ length: 24 }, (_, index) => ({ dataUrl: "data:image/jpeg;base64,AA==", timestampSeconds: index * 2 }));
  const captions = Array.from({ length: 24 }, (_, index) => ({ timestampSeconds: index * 2, text: `Narration cue ${index}` }));
  const notes = Array.from({ length: 20 }, (_, index) => ({ timestampSeconds: index * 3, text: `Observed step ${index}` }));
  const request = makeLearningRequest({
    visionMode: "local-oss",
    source: { kind: "live-demo", capturedFrameCount: 24 },
    frames,
    captions,
    notes,
  });
  const draft = await buildSkillLearningDraft(request, { skills: [], runtime: mockRuntime(), fetcher, ollamaUrl: "http://127.0.0.1:11434/v1" });
  assert.equal(calls.length, 24);
  assert.equal(draft.skill.learning?.analyzedFrameCount, 24);
  assert.equal(draft.skill.learning?.evidence.filter((item) => item.kind === "frame").length, 18);
  assert.equal(draft.skill.learning?.evidence.filter((item) => item.kind === "caption").length, 16);
  assert.equal(draft.skill.learning?.evidence.filter((item) => item.kind === "note").length, 8);
  assert.ok(draft.skill.learning!.evidence.length <= 48);
});

test("skill.learn returns an unsaved, unassigned proposal and skill.upsert retains its evidence", async () => {
  const directory = await mkdtemp(join(tmpdir(), "opencrew-skill-learning-"));
  try {
    const store = new Store(join(directory, "opencrew.json"));
    await store.ready;
    const agent = makeAgent();
    store.upsertAgent(agent);
    const deps = {
      store,
      runtime: mockRuntime(),
      workflows: {},
      teams: {},
      accounts: {},
      rea: {},
      browser: {},
      startedAt: new Date().toISOString(),
    } as unknown as Parameters<typeof dispatch>[1];
    const before = store.skills.length;

    const draft = await dispatch(makeLearningRequest() as ClientRequest, deps) as import("@opencrew/contracts").SkillDraft;
    assert.equal(draft.skill.autoGenerated, true);
    assert.equal(draft.skill.learning?.source, "live-demo");
    assert.ok(draft.skill.learning?.evidence.some((item) => item.kind === "note" && item.timestampSeconds === 12.5));
    assert.ok(draft.skill.learning?.limitations.some((item) => /Raw keystrokes/.test(item)));
    assert.equal(store.skills.length, before, "learning must not persist the proposed skill");
    assert.equal(store.skill(draft.skill.id), undefined);
    assert.deepEqual(store.agent(agent.id)?.skills, [], "learning must not assign the proposed skill");

    const saved = await dispatch({ type: "skill.upsert", skill: draft.skill } as ClientRequest, deps) as Skill;
    assert.ok(saved.learning);
    assert.equal(saved.learning?.evidence[0]?.kind, "note");
    assert.equal(store.skill(saved.id)?.learning?.source, "live-demo");
    assert.deepEqual(store.agent(agent.id)?.skills, []);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
