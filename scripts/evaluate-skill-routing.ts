import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Skill } from "@opencrew/contracts";
import { SkillNeuralEngine } from "../packages/core/src/skill-neural-engine";

type Example = { prompt: string; expected: string | null };
const cases = JSON.parse(readFileSync(resolve("packages/core/test/fixtures/skill-routing-cases.json"), "utf8")) as Example[];
const skill = (id: string, name: string, description: string, tags: string[]): Skill => ({ id, name, description, instructions: "", tags, targets: [], builtin: false });
const skills = [
  skill("browser", "Browser Automation", "Navigate websites and inspect page elements", ["browser", "playwright"]),
  skill("data", "SQL Analytics", "Analyze data and write SQL queries", ["database", "sql"]),
  skill("deploy", "Deployment Checks", "Verify release health and rollback procedures", ["deploy", "release"]),
  skill("security", "Security Audit", "Review vulnerabilities and security controls", ["security", "audit"]),
  skill("sheets", "Spreadsheet Modeling", "Build spreadsheet formulas and reports", ["spreadsheet", "excel"]),
];
const ranker = new SkillNeuralEngine();
const results = cases.map(({ prompt, expected }) => {
  const ranked = ranker.rankSkillsForPrompt(prompt, skills, 1)[0];
  const actual = ranked && ranked.score > 0.15 ? ranked.skill.id : null;
  return { prompt, expected, actual, passed: actual === expected };
});
console.log(JSON.stringify({ description: "Hand-authored lexical routing regression set; not a real-world accuracy estimate", passed: results.filter((x) => x.passed).length, total: results.length, results }, null, 2));
