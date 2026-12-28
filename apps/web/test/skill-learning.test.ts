import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeSocialVideoSourceUrl } from "@opencrew/contracts";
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

test("social-video source links are HTTPS-only and discard obvious tracking and secret parameters", () => {
  assert.equal(
    normalizeSocialVideoSourceUrl("https://www.instagram.com/reel/ABC123/?igshid=share&utm_source=profile&token=private#comments"),
    "https://www.instagram.com/reel/ABC123/",
  );
  assert.equal(
    normalizeSocialVideoSourceUrl("https://www.facebook.com/watch/?v=123456&ref=share"),
    "https://www.facebook.com/watch/?v=123456",
  );
  assert.throws(() => normalizeSocialVideoSourceUrl("http://example.com/video/1"), /HTTPS/);
  assert.throws(() => normalizeSocialVideoSourceUrl("https://user:pass@example.com/video/1"), /username or password/);
  assert.throws(() => normalizeSocialVideoSourceUrl("https://localhost/video/1"), /localhost/);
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
