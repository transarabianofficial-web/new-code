import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { OPENAI_ECOSYSTEM_SKILLS } from "../src/openai-ecosystem-skills";
import { Store } from "../src/store";

test("OpenAI-inspired skills add focused SDK, Codex, security, and math guidance", () => {
  assert.equal(OPENAI_ECOSYSTEM_SKILLS.length, 5);
  assert.equal(new Set(OPENAI_ECOSYSTEM_SKILLS.map((skill) => skill.id)).size, OPENAI_ECOSYSTEM_SKILLS.length);

  for (const skill of OPENAI_ECOSYSTEM_SKILLS) {
    assert.equal(skill.builtin, true);
    assert.ok(skill.name.trim());
    assert.ok(skill.description.trim());
    assert.ok(skill.instructions.length > 700, `${skill.id} should contain actionable guidance`);
    assert.ok(skill.tags?.includes("openai-repositories"));
    assert.deepEqual(skill.targets, ["agents", "claude", "gemini"]);
    assert.doesNotMatch(skill.instructions, /\u001b/);
    assert.doesNotMatch(skill.instructions, /\b(?:sk-[A-Za-z0-9]{16,}|ghp_[A-Za-z0-9]{20,})\b/);
  }

  const byId = (id: string) => OPENAI_ECOSYSTEM_SKILLS.find((skill) => skill.id === id)?.instructions ?? "";
  assert.match(byId("skill_openai_agents_python"), /handoffs/);
  assert.match(byId("skill_openai_agents_python"), /agent-as-tool/);
  assert.match(byId("skill_openai_agents_python"), /parallel input check/);
  assert.match(byId("skill_openai_agents_python"), /authorization/);

  assert.match(byId("skill_openai_python_sdk"), /retry defaults/);
  assert.match(byId("skill_openai_python_sdk"), /partial-stream failure/);
  assert.match(byId("skill_openai_python_sdk"), /raw request body/);

  assert.match(byId("skill_codex_cli_workflow"), /sandbox controls resource access/);
  assert.match(byId("skill_codex_cli_workflow"), /approval prompt controls/);
  assert.match(byId("skill_codex_cli_workflow"), /installed version/);

  assert.match(byId("skill_codex_security_workflow"), /Do not install packages/);
  assert.match(byId("skill_codex_security_workflow"), /Discovery and triage are different tasks/);
  assert.match(byId("skill_codex_security_workflow"), /never characterize an unscanned path as clean/);

  assert.match(byId("skill_math_proof_verification"), /research material, not a correctness certificate/);
  assert.match(byId("skill_math_proof_verification"), /theorem's statement to the paper's claim/);
  assert.match(byId("skill_math_proof_verification"), /sorry\/admit/);
  assert.match(byId("skill_math_proof_verification"), /does not show that the encoding faithfully captures/);
});

test("catalog upgrade adds OpenAI-inspired skills without replacing user skills", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "opencrew-openai-skills-"));
  const file = join(directory, "opencrew.json");
  t.after(async () => {
    // Store migrations debounce persistence; let the final migration flush finish before removing its directory.
    await new Promise((resolve) => setTimeout(resolve, 180));
    await rm(directory, { recursive: true, force: true });
  });

  const initial = new Store(file);
  await initial.ready;
  await initial.persist();
  await new Promise((resolve) => setTimeout(resolve, 180));

  const saved = JSON.parse(await readFile(file, "utf8")) as {
    meta: { catalogRevision: number };
    skills: { id: string; name: string; description: string; instructions: string; targets: string[]; builtin: boolean }[];
  };
  saved.meta.catalogRevision = 17;
  const openAIIds = new Set(OPENAI_ECOSYSTEM_SKILLS.map((skill) => skill.id));
  saved.skills = saved.skills.filter((skill) => !openAIIds.has(skill.id));
  saved.skills.push({
    id: "skill_user_custom_openai_notes",
    name: "My OpenAI Integration Notes",
    description: "User-authored content must not be replaced by a catalog migration.",
    instructions: "Keep these private integration notes unchanged.",
    targets: ["agents"],
    builtin: false,
  });
  await writeFile(file, JSON.stringify(saved), "utf8");

  const upgraded = new Store(file);
  await upgraded.ready;
  for (const skill of OPENAI_ECOSYSTEM_SKILLS) {
    assert.equal(upgraded.skill(skill.id)?.name, skill.name, `${skill.id} should be available to assign`);
  }
  assert.equal(upgraded.skill("skill_user_custom_openai_notes")?.instructions, "Keep these private integration notes unchanged.");
  await upgraded.persist();

  const upgradedSnapshot = JSON.parse(await readFile(file, "utf8")) as { meta: { catalogRevision: number } };
  assert.equal(upgradedSnapshot.meta.catalogRevision, 26);

  const reloaded = new Store(file);
  await reloaded.ready;
  for (const skill of OPENAI_ECOSYSTEM_SKILLS) assert.ok(reloaded.skill(skill.id));
  assert.equal(reloaded.skill("skill_user_custom_openai_notes")?.instructions, "Keep these private integration notes unchanged.");
});
