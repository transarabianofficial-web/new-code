import { test } from "node:test";
import assert from "node:assert/strict";
import type { Skill } from "@opencrew/contracts";
import { findSimilarSkills, normalizedSkillName, sameSkillName } from "@opencrew/contracts";

function skill(id: string, name: string, description: string, tags: string[] = []): Skill {
  return {
    id,
    name,
    description,
    instructions: "",
    targets: ["agents"],
    builtin: false,
    tags,
  };
}

test("skill review matching surfaces likely duplicates and normalizes duplicate names", () => {
  const existing = [
    skill("skill_api_review", "API Contract Reviewer", "Review REST API contracts and verify schema changes", ["api", "review", "schema"]),
    skill("skill_brand", "Brand Voice Guide", "Keep social posts consistent with brand tone", ["brand", "social"]),
  ];
  const draft = skill("draft", "REST API Contract Review", "Review API schemas and verify contract changes", ["api", "schema"]);

  assert.deepEqual(findSimilarSkills(draft, existing).map((match) => match.id), ["skill_api_review"]);
  assert.equal(normalizedSkillName("  API—Contract Reviewer! "), "api contract reviewer");
  assert.equal(sameSkillName("API—Contract Reviewer!", "api contract reviewer"), true);
  assert.equal(sameSkillName("API Reviewer", "API Contract Reviewer"), false);
});

test("skill review matching returns no matches for unrelated skills", () => {
  const draft = skill("draft", "Landscape Photo Color Grading", "Create a natural color grade for outdoor landscape images", ["photo", "color"]);
  const existing = [
    skill("skill_security", "Security Incident Triage", "Classify alerts and verify containment steps", ["security", "incident"]),
    skill("skill_meeting", "Meeting Notes Summarizer", "Turn a meeting transcript into decisions and action items", ["notes", "meeting"]),
  ];
  assert.deepEqual(findSimilarSkills(draft, existing), []);
});
