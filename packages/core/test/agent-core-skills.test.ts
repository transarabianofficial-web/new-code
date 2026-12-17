import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { AGENT_CORE_SKILL_IDS, AGENT_CORE_SKILLS, AgentRuntime, Store } from "@opencrew/core";

test("core workflow skills migrate existing agents and provision new standalone and team agents", async () => {
  const dir = mkdtempSync(join(tmpdir(), "core-workflows-"));
  try {
    const db = join(dir, "db.json");
    writeFileSync(db, JSON.stringify({ meta: { catalogRevision: 31 }, agents: [{ id: "old", name: "Legacy", role: "Researcher", skills: ["custom-skill"], mcpServers: [], instructions: "Keep custom instructions", workspacePath: "", instructionFile: "AGENTS.md", env: {}, extraArgs: [], provider: "openrouter", model: "default", autoApprove: false, status: "idle", pinned: false }] }));
    const store = new Store(db); await store.ready;
    store.updateSettings({ workspacesRoot: join(dir, "workspaces") });
    const old = store.agent("old")!;
    assert.equal(store.catalogRevision, 35);
    assert.ok(old.skills.includes("custom-skill"));
    assert.equal(old.instructions, "Keep custom instructions");
    for (const id of AGENT_CORE_SKILL_IDS) assert.ok(old.skills.includes(id) && store.skill(id));
    const runtime = new AgentRuntime(store);
    for (const input of [{ name: "Standalone", skills: [] }, { name: "Teammate", teamOnly: true, skills: ["custom"] }]) {
      const agent = await runtime.createAgent(input);
      for (const skill of AGENT_CORE_SKILLS) {
        assert.ok(agent.skills.includes(skill.id));
        const slug = skill.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48);
        const path = join(agent.workspacePath, ".opencrew", "skills", slug, "SKILL.md");
        assert.ok(existsSync(path), path);
        assert.ok(readFileSync(path, "utf8").includes(skill.instructions));
      }
      const rootInstructions = readFileSync(join(agent.workspacePath, "AGENTS.md"), "utf8");
      assert.match(rootInstructions, /Task Scope and Reasoning/);
      assert.ok(!rootInstructions.includes(AGENT_CORE_SKILLS[0]!.instructions), "full skill stays on demand");
    }
    // Agents inserted through the store, rather than runtime, also receive defaults.
    const direct = store.upsertAgent({ ...old, id: "direct", skills: [] });
    assert.ok(AGENT_CORE_SKILL_IDS.every((id) => direct.skills.includes(id)));
    // Explicit edits remain possible; defaults are not forcibly re-added on update.
    direct.skills = [];
    store.upsertAgent(direct);
    assert.deepEqual(store.agent("direct")?.skills, []);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
