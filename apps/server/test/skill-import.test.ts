import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Agent, ClientRequest, Skill } from "@opencrew/contracts";
import { dataPaths } from "@opencrew/core";
import { dispatch } from "../src/server";

const GITHUB_SKILL_URL = "https://github.com/opencrew/examples/blob/main/SKILL.md";

test("direct URL skill imports stay in Skill Factory for review, even when legacy team and agent fields are sent", async () => {
  const directory = await mkdtemp(join(tmpdir(), "opencrew-import-review-"));
  const oldDataDir = process.env.OPENCREW_DATA_DIR;
  const originalFetch = globalThis.fetch;
  process.env.OPENCREW_DATA_DIR = join(directory, "data");
  dataPaths();

  const agent = { id: "agent_import_review", skills: [] } as unknown as Agent;
  let workspaceSyncs = 0;
  let agentUpdates = 0;
  const savedSkills: Skill[] = [];
  const store = {
    agents: [agent],
    skills: savedSkills,
    agent: (id: string) => id === agent.id ? agent : undefined,
    upsertAgent: (updated: Agent) => {
      agentUpdates += 1;
      return updated;
    },
    upsertSkill: (skill: Skill) => {
      savedSkills.push(skill);
      return skill;
    },
  };
  const deps = {
    store,
    runtime: { ensureWorkspace: async () => { workspaceSyncs += 1; } },
    workflows: {},
    teams: {},
    accounts: {},
    rea: {},
    browser: {},
    startedAt: new Date().toISOString(),
  } as unknown as Parameters<typeof dispatch>[1];

  globalThis.fetch = async (input, init) => {
    assert.equal(new URL(String(input)).hostname, "api.github.com");
    assert.equal(init?.redirect, "manual");
    return new Response("---\nname: Imported Review Skill\ncategory: media\n---\nReview these instructions before equipping a teammate.\n", {
      status: 200,
      headers: { "content-type": "text/markdown" },
    });
  };

  try {
    const response = await dispatch({
      type: "skill.importFromUrl",
      url: `${GITHUB_SKILL_URL}?access_token=must-not-persist#private-fragment`,
      teamId: "team_context_only",
      agentIds: [agent.id],
    } as ClientRequest, deps) as { skills: Skill[]; sourceUrl: string };

    assert.equal(response.skills.length, 1);
    assert.equal(savedSkills.length, 1, "the imported skill is saved to Skill Factory");
    assert.equal(response.skills[0]?.id, savedSkills[0]?.id);
    assert.deepEqual(agent.skills, [], "import must not equip repository instructions before review");
    assert.equal(agentUpdates, 0, "legacy agentIds must not trigger assignments");
    assert.equal(workspaceSyncs, 0, "unreviewed instructions must not be synced into a teammate workspace");
    assert.equal(response.sourceUrl, GITHUB_SKILL_URL, "query data and fragments are removed from the public source URL");

    const attachment = savedSkills[0]?.files?.[0];
    assert.equal(attachment?.sourceUrl, GITHUB_SKILL_URL, "per-file source provenance is retained");
    assert.ok(attachment?.retrievedAt, "per-file retrieval time is retained");
    assert.equal(attachment?.addedAt, attachment?.retrievedAt);
    assert.ok(Number.isFinite(Date.parse(attachment?.retrievedAt ?? "")));
  } finally {
    globalThis.fetch = originalFetch;
    if (oldDataDir === undefined) delete process.env.OPENCREW_DATA_DIR;
    else process.env.OPENCREW_DATA_DIR = oldDataDir;
    await rm(directory, { recursive: true, force: true });
  }
});
