import assert from "node:assert/strict";
import test from "node:test";
import type { Skill } from "@opencrew/contracts";
import { SkillNeuralEngine } from "../src/skill-neural-engine";

function skill(id: string, name: string, description: string, tags: string[]): Skill {
  return { id, name, description, instructions: "Follow the skill instructions.", tags, targets: ["agents"], builtin: false };
}

const skills = [
  skill("browser", "Browser Automation", "Navigate websites and inspect page elements", ["browser", "playwright"]),
  skill("data", "SQL Analytics", "Analyze data and write SQL queries", ["database", "sql"]),
  skill("deploy", "Deployment Checks", "Verify release health and rollback procedures", ["deploy", "release"]),
  skill("security", "Security Audit", "Review vulnerabilities and security controls", ["security", "audit"]),
  skill("sheets", "Spreadsheet Modeling", "Build spreadsheet formulas and reports", ["spreadsheet", "excel"]),
];

test("skill ranking selects relevant assigned skills on a small labeled task set", () => {
  const engine = new SkillNeuralEngine();
  const examples = [
    ["Use playwright to inspect the browser", "browser"],
    ["Write SQL queries for this database", "data"],
    ["Check release health before deploy", "deploy"],
    ["Perform a security audit of controls", "security"],
    ["Build an Excel spreadsheet with formulas", "sheets"],
  ];
  for (const [prompt, expected] of examples) {
    const ranked = engine.rankSkillsForPrompt(prompt!, skills, 3);
    assert.equal(ranked[0]?.skill.id, expected, `wrong skill for: ${prompt}`);
    assert.ok(ranked[0]!.score > 0.15);
  }
});

test("unrelated skills stay below the runtime selection threshold", () => {
  const engine = new SkillNeuralEngine();
  for (const prompt of ["Compose a haiku about autumn", "", "请翻译这篇文章"]) {
    const ranked = engine.rankSkillsForPrompt(prompt, skills, 5);
    assert.ok(ranked.every((result) => result.score <= 0.15), prompt);
  }
});
