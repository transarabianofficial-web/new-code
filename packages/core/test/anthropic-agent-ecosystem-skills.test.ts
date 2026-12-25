import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { ANTHROPIC_AGENT_ECOSYSTEM_SKILLS } from "../src/anthropic-agent-ecosystem-skills";
import { Store } from "../src/store";

test("agent ecosystem skills are focused, provider-scoped, and security-conscious", () => {
  assert.equal(ANTHROPIC_AGENT_ECOSYSTEM_SKILLS.length, 5);
  assert.equal(
    new Set(ANTHROPIC_AGENT_ECOSYSTEM_SKILLS.map((skill) => skill.id)).size,
    ANTHROPIC_AGENT_ECOSYSTEM_SKILLS.length,
  );

  for (const skill of ANTHROPIC_AGENT_ECOSYSTEM_SKILLS) {
    assert.equal(skill.builtin, true);
    assert.ok(skill.name.trim());
    assert.ok(skill.description.trim());
    assert.ok(skill.instructions.length > 500, `${skill.id} should contain usable guidance`);
    assert.ok(skill.tags?.includes("anthropic-agent-ecosystem"));
    assert.ok(skill.targets.includes("agents"));
    assert.doesNotMatch(skill.instructions, /\b(api[_ -]?key|token)\s*[:=]\s*['"][^'"]+['"]/i);
  }

  const sdk = ANTHROPIC_AGENT_ECOSYSTEM_SKILLS.find((skill) => skill.id === "skill_claude_agent_sdk_typescript");
  assert.deepEqual(sdk?.targets, ["agents", "claude"]);
  assert.match(sdk?.instructions ?? "", /installed package version/);
  assert.match(sdk?.instructions ?? "", /permission checks/);

  const sessions = ANTHROPIC_AGENT_ECOSYSTEM_SKILLS.find((skill) => skill.id === "skill_agent_sdk_session_store");
  assert.match(sessions?.instructions ?? "", /project, session, and optional subpath/);
  assert.match(sessions?.instructions ?? "", /fresh isolated namespace per test/);

  const sandbox = ANTHROPIC_AGENT_ECOSYSTEM_SKILLS.find((skill) => skill.id === "skill_agent_sandbox_policy");
  assert.match(sandbox?.instructions ?? "", /Fail closed/);
  assert.match(sandbox?.instructions ?? "", /positive and negative probes/);

  const ci = ANTHROPIC_AGENT_ECOSYSTEM_SKILLS.find((skill) => skill.id === "skill_ai_ci_workflow_security");
  assert.match(ci?.instructions ?? "", /untrusted contributions/);
  assert.match(ci?.instructions ?? "", /minimum needed/);

  const plugins = ANTHROPIC_AGENT_ECOSYSTEM_SKILLS.find((skill) => skill.id === "skill_claude_code_plugin_development");
  assert.deepEqual(plugins?.targets, ["agents", "claude"]);
  assert.match(plugins?.instructions ?? "", /\.claude-plugin\/plugin\.json/);
  assert.match(plugins?.instructions ?? "", /do not blindly install third-party plugins/);
});

test("catalog upgrade adds ecosystem skills to existing stores without replacing user skills", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "opencrew-agent-ecosystem-skills-"));
  const file = join(directory, "opencrew.json");
  t.after(async () => {
    // Store migrations debounce persistence; let the final migration flush finish before removing its directory.
    await new Promise((resolve) => setTimeout(resolve, 180));
    await rm(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  const initial = new Store(file);
  await initial.ready;
  await initial.persist();
  // Drain this Store's initial debounced write before constructing an older snapshot.
  await new Promise((resolve) => setTimeout(resolve, 180));

  const saved = JSON.parse(await readFile(file, "utf8")) as {
    meta: { catalogRevision: number };
    skills: { id: string; name: string; description: string; instructions: string; targets: string[]; builtin: boolean }[];
  };
  saved.meta.catalogRevision = 16;
  const ecosystemIds = new Set(ANTHROPIC_AGENT_ECOSYSTEM_SKILLS.map((skill) => skill.id));
  saved.skills = saved.skills.filter((skill) => !ecosystemIds.has(skill.id));
  saved.skills.push({
    id: "skill_user_custom_agent_notes",
    name: "My Agent Integration Notes",
    description: "User-authored content must not be replaced by a catalog migration.",
    instructions: "Keep this user's custom integration notes unchanged.",
    targets: ["agents"],
    builtin: false,
  });
  await writeFile(file, JSON.stringify(saved), "utf8");

  const upgraded = new Store(file);
  await upgraded.ready;
  for (const skill of ANTHROPIC_AGENT_ECOSYSTEM_SKILLS) {
    assert.equal(upgraded.skill(skill.id)?.name, skill.name, `${skill.id} should be available to assign`);
  }
  assert.equal(upgraded.skill("skill_user_custom_agent_notes")?.instructions, "Keep this user's custom integration notes unchanged.");
  await upgraded.persist();

  const upgradedSnapshot = JSON.parse(await readFile(file, "utf8")) as { meta: { catalogRevision: number } };
  assert.equal(upgradedSnapshot.meta.catalogRevision, 26);

  const reloaded = new Store(file);
  await reloaded.ready;
  for (const skill of ANTHROPIC_AGENT_ECOSYSTEM_SKILLS) assert.ok(reloaded.skill(skill.id));
  assert.equal(reloaded.skill("skill_user_custom_agent_notes")?.instructions, "Keep this user's custom integration notes unchanged.");
});
