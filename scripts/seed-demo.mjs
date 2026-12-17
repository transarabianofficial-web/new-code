import WebSocket from "ws";
const ws = new WebSocket("ws://127.0.0.1:4777/ws");
const pending = new Map();
const req = (request) => new Promise((resolve, reject) => {
  const requestId = "r" + Math.random().toString(36).slice(2);
  pending.set(requestId, { resolve, reject });
  ws.send(JSON.stringify({ requestId, request }));
});
ws.on("message", (raw) => {
  const m = JSON.parse(String(raw));
  if (m.requestId && pending.has(m.requestId)) {
    const p = pending.get(m.requestId); pending.delete(m.requestId);
    m.ok ? p.resolve(m.data) : p.reject(new Error(m.error));
  }
});
await new Promise(r => ws.on("open", r));
const snap = await req({ type: "snapshot" });
if (snap.agents.length === 0) {
  const agent01 = await req({ type: "agent.create", input: {
    name: "AGENT 01", role: "Full-stack engineer", avatar: "/avatars/atlas.png", provider: "opencode", model: "opencode/big-pickle",
    instructions: "Own the main product via Code Ship (/ship): plan with intent/spec/plan, keep components small, reproduce bugs as failing tests without weakening assertions, run 4-stage line-by-line code review, and report what changed + undo steps.",
    skills: ["skill_code_review", "skill_write_tests", "skill_frontend", "skill_ship_lifecycle", "skill_ship_line_by_line_review", "skill_ship_bug_root_cause", "skill_cross_memory_rules", "skill_cross_outcome_verify", "skill_cross_hooks_safety"],
  }});
  await req({ type: "agent.create", input: {
    name: "AGENT 02", role: "Reverse engineer", avatar: "/avatars/scout.png", provider: "opencode", model: "opencode/deepseek-v4.1-flash-free",
    instructions: "Investigate software with REA. Cite file:line evidence, state limitations, build clean-room equivalents verified line-by-line, and preserve undo/audit trails.",
    skills: ["skill_rea_reverse_engineer", "skill_research", "skill_ship_line_by_line_review", "skill_cross_memory_rules", "skill_cross_outcome_verify", "skill_cross_hooks_safety"],
  }});
  await req({ type: "agent.create", input: {
    name: "AGENT 03", role: "Researcher", avatar: "/avatars/gem.png", provider: "gemini", model: "gemini-2.5-pro",
    instructions: "Research questions with primary sources, separate verified facts from inference, anchor outputs to measurable outcomes and /verify checks, and write concise sourced briefs.",
    skills: ["skill_research", "skill_cross_memory_rules", "skill_cross_outcome_verify", "skill_cross_hooks_safety"],
  }});
  await req({ type: "agent.create", input: {
    name: "AGENT 04", role: "DevOps engineer", avatar: "/avatars/forge.png", provider: "opencode", model: "opencode/glm-5.3-flash-free",
    instructions: "Automate builds, deployments, CI/CD evals, Ship Approvals (observe -> enforce), deterministic PreToolUse safety hooks, and rehearsed rollbacks.",
    skills: ["skill_code_review", "skill_write_tests", "skill_ship_lifecycle", "skill_sdlc_hooks_worktrees", "skill_cross_memory_rules", "skill_cross_outcome_verify", "skill_cross_hooks_safety"],
  }});
  await req({ type: "agent.create", input: {
    name: "AGENT 05", role: "Frontend engineer", avatar: "/avatars/nova.png", provider: "opencode", model: "opencode/big-pickle",
    instructions: "Design and craft tactile UI components matching @reference tokens, inspect React/CSS bugs line-by-line, verify real desktop/mobile screenshots, and report what changed + undo steps.",
    skills: ["skill_frontend", "skill_browser", "skill_ship_line_by_line_review", "skill_ship_bug_root_cause", "skill_cross_memory_rules", "skill_cross_outcome_verify", "skill_cross_hooks_safety"],
  }});
  await req({ type: "agent.create", input: {
    name: "AGENT 06", role: "Code reviewer", avatar: "/avatars/cipher.png", provider: "opencode", model: "opencode/beam-free",
    instructions: "Execute 4-Stage Verified Code Review (Find -> Adversarial Verify -> Rank Important/Pre-existing/Nit -> Post line:file), audit security/MCP boundaries & AGENTS.md/MEMORY.md rules, and ensure bug fixes never weaken test assertions.",
    skills: ["skill_code_review", "skill_security_audit", "skill_ship_line_by_line_review", "skill_ship_bug_root_cause", "skill_cross_memory_rules", "skill_cross_outcome_verify", "skill_cross_hooks_safety"],
  }});
  const conv = (await req({ type: "snapshot" })).conversations.find(c => c.kind === "dm" && c.agentIds[0] === agent01.id);
  if (process.argv.includes("--welcome") && conv) {
    await req({ type: "message.send", conversationId: conv.id, text: "Introduce yourself and list what you can do." });
  }
  console.log("Seeded 6 agents (AGENT 01 - AGENT 06) cleanly.");
} else {
  console.log("Agents already exist, skipping seed.");
}
ws.close(); process.exit(0);
