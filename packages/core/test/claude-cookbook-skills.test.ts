import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { CLAUDE_COOKBOOK_SKILLS } from "../src/claude-cookbook-skills";
import { Store } from "../src/store";

test("Cookbook-derived skills are provider-neutral, safe templates available to assign", async (t) => {
  assert.equal(CLAUDE_COOKBOOK_SKILLS.length, 7);
  assert.equal(new Set(CLAUDE_COOKBOOK_SKILLS.map((skill) => skill.id)).size, CLAUDE_COOKBOOK_SKILLS.length);
  for (const skill of CLAUDE_COOKBOOK_SKILLS) {
    assert.equal(skill.builtin, true);
    assert.ok(skill.tags?.includes("claude-cookbooks"));
    assert.ok(skill.instructions.length > 300, `${skill.id} should have actionable instructions`);
    assert.deepEqual(skill.targets, ["agents", "claude", "gemini"]);
    assert.doesNotMatch(skill.instructions, /anthropic-beta|claude-haiku|Acme Corporation/i);
  }

  const financial = CLAUDE_COOKBOOK_SKILLS.find((skill) => skill.id === "skill_financial_statement_analysis");
  assert.match(financial?.instructions ?? "", /Do not present generic thresholds as authoritative/);
  assert.match(CLAUDE_COOKBOOK_SKILLS.find((skill) => skill.id === "skill_brand_guidelines_application")?.instructions ?? "", /never apply sample-company colors/);
  assert.match(CLAUDE_COOKBOOK_SKILLS.find((skill) => skill.id === "skill_grounded_retrieval")?.instructions ?? "", /cite the specific source location/i);
});

test("catalog upgrade preserves Cookbook skills and user content in existing stores", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "opencrew-cookbook-skills-"));
  const file = join(directory, "opencrew.json");
  t.after(async () => {
    // Store migrations debounce persistence; let the final migration flush finish before removing its directory.
    await new Promise((resolve) => setTimeout(resolve, 180));
    await rm(directory, { recursive: true, force: true });
  });

  const initial = new Store(file);
  await initial.ready;
  await initial.persist();
  // Let the initial Store's debounced migration write finish before mutating the legacy snapshot.
  await new Promise((resolve) => setTimeout(resolve, 180));

  const saved = JSON.parse(await readFile(file, "utf8")) as {
    meta: { catalogRevision: number };
    skills: { id: string; name: string; description: string; instructions: string; targets: string[]; builtin: boolean }[];
  };
  saved.meta.catalogRevision = 15;
  const cookbookIds = new Set(CLAUDE_COOKBOOK_SKILLS.map((skill) => skill.id));
  saved.skills = saved.skills.filter((skill) => !cookbookIds.has(skill.id));
  saved.skills.push({
    id: "skill_user_custom_analysis",
    name: "My Analysis Notes",
    description: "User-authored skill that must remain unchanged.",
    instructions: "Keep this user-authored text as-is.",
    targets: ["agents"],
    builtin: false,
  });
  await writeFile(file, JSON.stringify(saved), "utf8");

  const upgraded = new Store(file);
  await upgraded.ready;
  for (const skill of CLAUDE_COOKBOOK_SKILLS) {
    assert.equal(upgraded.skill(skill.id)?.name, skill.name);
  }
  assert.equal(upgraded.skill("skill_user_custom_analysis")?.instructions, "Keep this user-authored text as-is.");
  await upgraded.persist();
  const upgradedSnapshot = JSON.parse(await readFile(file, "utf8")) as { meta: { catalogRevision: number } };
  assert.equal(upgradedSnapshot.meta.catalogRevision, 26);

  const reloaded = new Store(file);
  await reloaded.ready;
  for (const skill of CLAUDE_COOKBOOK_SKILLS) assert.ok(reloaded.skill(skill.id));
});
