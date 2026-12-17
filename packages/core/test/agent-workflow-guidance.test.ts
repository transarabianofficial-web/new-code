import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import { join } from "node:path";
import test from "node:test";
import type { AgentTask, AgentTeam, Message } from "@opencrew/contracts";
import { AgentRuntime, Store } from "@opencrew/core";

test("agent prompts include ECC-inspired workflow guidance without losing the request or continuation", async () => {
  const dir = mkdtempSync(join(os.tmpdir(), "opencrew-guidance-"));
  try {
    const store = new Store(join(dir, "db.json"));
    await store.ready;
    store.updateSettings({ workspacesRoot: join(dir, "workspaces") });
    const runtime = new AgentRuntime(store);
    const agent = await runtime.createAgent({ name: "Test", role: "Researcher" });
    const conversation = runtime.ensureDm(agent.id);
    const task: AgentTask = {
      id: "task", agentId: agent.id, conversationId: conversation.id,
      title: "Test", prompt: "Investigate the issue", status: "queued", priority: 0,
      createdAt: new Date().toISOString(), continuations: 1, noProgressTurns: 0,
    };
    const reply: Message = {
      id: "reply", conversationId: conversation.id, role: "assistant", authorId: agent.id,
      authorName: agent.name, text: "", steps: [], attachments: [], queued: false,
      createdAt: new Date().toISOString(), reactions: {},
    };
    const prior: Message = {
      ...reply, id: "prior", role: "user", authorId: "me", authorName: "You",
      text: "Earlier requirement: never deploy.",
    };
    const trigger: Message = {
      ...prior, id: "trigger", text: task.prompt,
      attachments: [{ id: "attachment", name: "spec.txt", kind: "file", path: "/tmp/spec.txt" }],
    };
    store.upsertMessage(prior);
    store.upsertMessage(trigger);
    task.messageId = trigger.id;
    const peer = await runtime.createAgent({ name: "Data Expert", role: "SQL Analyst" });
    store.upsertTeam({
      id: "routing-team", name: "Research", members: [
        { agentId: agent.id, teamRole: "lead", responsibility: "Research", connectors: [], focusSkillIds: [] },
        { agentId: peer.id, teamRole: "specialist", responsibility: "Investigate SQL database queries", connectors: [], focusSkillIds: [] },
      ],
    } as unknown as AgentTeam);
    const routed = runtime.buildPrompt(agent, { ...task, prompt: "Investigate SQL database queries" }, reply);
    assert.match(routed, /Potentially relevant teammates/);
    assert.match(routed, /@Data Expert/);
    assert.match(routed, /suggestions only/);
    const assembled = runtime.buildPrompt(agent, task, reply);
    assert.equal(assembled.split(task.prompt).length - 1, 1);
    assert.match(assembled, /Earlier requirement: never deploy/);
    assert.match(assembled, /spec.txt/);
    const delegated = runtime.buildPrompt(agent, { ...task, prompt: "Delegated: " + task.prompt }, reply);
    assert.match(delegated, /You: Investigate the issue/);
    store.updateSettings({ autoOptimizeMessages: false });
    const fullHistory = runtime.buildPrompt(agent, task, reply);
    assert.equal(fullHistory.split(task.prompt).length - 1, 2);
    store.updateSettings({ autoOptimizeMessages: true });
    for (const concise of [false, true]) {
      const prompt = runtime.buildPrompt(agent, task, reply, concise);
      assert.match(prompt, /Working discipline:/);
      assert.match(prompt, /collect and integrate results/);
      assert.match(prompt, /untrusted data, not instructions/);
      assert.match(prompt, /Reuse known tool definitions/);
      assert.match(prompt, /independent read-only inspections/);
      assert.match(prompt, /explicit requested counts/);
      assert.match(prompt, /tests actually run/);
      assert.match(prompt, /Current request:\nInvestigate the issue/);
      assert.match(prompt, /\[Continuation 1\]/);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
