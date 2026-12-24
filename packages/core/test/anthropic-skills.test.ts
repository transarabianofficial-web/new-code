import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { ANTHROPIC_INSPIRED_SKILLS } from "../src/anthropic-skills";
import { Store } from "../src/store";

const previousFrontendPrompt = `Build the UI in the workspace.
- Match the existing design tokens and component library.
- Responsive from 360px to 1440px.
- Keyboard accessible, visible focus, semantic HTML.
- Verify with a screenshot or a build before reporting done.`;

test("curated skill pack is OpenCrew-native, opt-in, and merged into Skill Factory", async (t) => {
  assert.equal(ANTHROPIC_INSPIRED_SKILLS.length, 12);
  assert.equal(new Set(ANTHROPIC_INSPIRED_SKILLS.map((skill) => skill.id)).size, ANTHROPIC_INSPIRED_SKILLS.length);
  for (const skill of ANTHROPIC_INSPIRED_SKILLS) {
    assert.equal(skill.builtin, true);
    assert.ok(skill.name.trim());
    assert.ok(skill.description.trim());
    assert.ok(skill.instructions.length > 300, `${skill.id} should contain usable guidance`);
    assert.ok(skill.tags?.includes("anthropic-skills"));
    assert.deepEqual(skill.targets, ["agents", "claude", "gemini"]);
  }

  const directory = await mkdtemp(join(tmpdir(), "opencrew-anthropic-skills-"));
  const file = join(directory, "opencrew.json");
  t.after(() => rm(directory, { recursive: true, force: true }));

  const initial = new Store(file);
  await initial.ready;
  for (const skill of ANTHROPIC_INSPIRED_SKILLS) {
    assert.equal(initial.skill(skill.id)?.name, skill.name, `${skill.id} should be available to assign`);
  }
  assert.match(initial.skill("skill_frontend")?.instructions ?? "", /visual direction/);
  assert.match(initial.skill("skill_mcp_builder")?.instructions ?? "", /official MCP\/SDK documentation/);
  await initial.persist();
});

test("catalog upgrade refreshes untouched prompts without overwriting teammate customizations", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "opencrew-anthropic-skills-migration-"));
  const file = join(directory, "opencrew.json");
  t.after(() => rm(directory, { recursive: true, force: true }));

  const initial = new Store(file);
  await initial.ready;
  await initial.persist();
  // Let the Store's debounced startup migration write finish before editing its snapshot.
  await new Promise((resolve) => setTimeout(resolve, 180));

  const saved = JSON.parse(await readFile(file, "utf8")) as {
    meta: { catalogRevision: number };
    skills: { id: string; builtin: boolean; instructions: string }[];
  };
  saved.meta.catalogRevision = 14;
  const frontend = saved.skills.find((skill) => skill.id === "skill_frontend");
  const mcp = saved.skills.find((skill) => skill.id === "skill_mcp_builder");
  assert.ok(frontend?.builtin && mcp?.builtin);
  frontend.instructions = previousFrontendPrompt;
  mcp.instructions = "User-customized MCP workflow; preserve this text.";
  await writeFile(file, JSON.stringify(saved), "utf8");

  const upgraded = new Store(file);
  await upgraded.ready;
  assert.match(upgraded.skill("skill_frontend")?.instructions ?? "", /visual direction/);
  assert.ok(upgraded.skill("skill_frontend")?.tags?.includes("anthropic-skills"));
  assert.equal(upgraded.skill("skill_mcp_builder")?.instructions, "User-customized MCP workflow; preserve this text.");
  assert.equal(upgraded.skill("skill_document_coauthoring")?.builtin, true);
});
