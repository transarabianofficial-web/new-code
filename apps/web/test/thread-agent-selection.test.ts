import assert from "node:assert/strict";
import test from "node:test";
import { makeThreadCreateRequest, resolveThreadAgentId } from "../src/lib/thread-agent-selection";

test("thread agent selection preserves the chosen available agent", () => {
  const selectedAgentId = resolveThreadAgentId(["agent-atlas", "agent-scout"], "agent-scout");

  assert.equal(selectedAgentId, "agent-scout");
  assert.deepEqual(makeThreadCreateRequest(selectedAgentId, "Review this draft"), {
    type: "thread.create",
    agentId: "agent-scout",
    text: "Review this draft",
  });
});

test("thread agent selection resets an unavailable choice and handles no agents", () => {
  assert.equal(resolveThreadAgentId(["agent-atlas", "agent-scout"], "removed-agent"), "agent-atlas");
  assert.equal(resolveThreadAgentId([], "removed-agent"), "");
});
