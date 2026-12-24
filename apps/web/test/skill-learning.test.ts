import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCaptionText, selectRepresentativeFrames } from "../src/lib/skill-learning";
import type { SkillLearningFrame } from "@opencrew/contracts";

test("client caption parser preserves subtitle timecodes and decodes common entities", () => {
  assert.deepEqual(parseCaptionText("WEBVTT\n\n00:00:01.250 --> 00:00:03.000\nUse <b>Preview</b> &amp; compare.\n"), [
    { timestampSeconds: 1.25, text: "Use Preview & compare." },
  ]);
  assert.deepEqual(parseCaptionText("1\n00:01:02,400 --> 00:01:04,000\nExport the final version\n"), [
    { timestampSeconds: 62.4, text: "Export the final version" },
  ]);
  assert.deepEqual(parseCaptionText("plain transcript without timecodes"), []);
});

test("representative frame selection is bounded and retains timeline endpoints", () => {
  const frames: SkillLearningFrame[] = Array.from({ length: 100 }, (_, index) => ({
    dataUrl: "data:image/jpeg;base64,AA==",
    timestampSeconds: index * 1.5,
  }));
  const selected = selectRepresentativeFrames(frames, 24);
  assert.equal(selected.length, 24);
  assert.equal(selected[0]?.timestampSeconds, 0);
  assert.equal(selected.at(-1)?.timestampSeconds, 148.5);
  assert.equal(selectRepresentativeFrames(frames, 150).length, 100);
});
