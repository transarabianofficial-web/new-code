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
  const atlas = await req({ type: "agent.create", input: {
    name: "Atlas", role: "Full-stack engineer", provider: "opencode", model: "opencode/big-pickle",
    instructions: "Own the main product. Keep components small, test changes, and report what shipped.",
    skills: ["skill_code_review", "skill_write_tests", "skill_frontend"],
  }});
  await req({ type: "agent.create", input: {
    name: "Scout", role: "Reverse engineer", provider: "opencode", model: "opencode/deepseek-v4.1-flash-free",
    instructions: "Investigate software with REA. Cite evidence, state limitations, build clean-room equivalents.",
    skills: ["skill_rea_reverse_engineer", "skill_research"],
  }});
  await req({ type: "agent.create", input: {
    name: "Gem", role: "Researcher", provider: "gemini", model: "gemini-2.5-pro",
    instructions: "Research questions with primary sources and write concise briefs.",
    skills: ["skill_research"],
  }});
  await req({ type: "agent.create", input: {
    name: "Forge", role: "DevOps engineer", provider: "opencode", model: "opencode/glm-5.3-flash-free",
    instructions: "Automate builds, deployments, CI/CD checks, and workspace reliability.",
    skills: ["skill_code_review", "skill_write_tests"],
  }});
  await req({ type: "agent.create", input: {
    name: "Nova", role: "Frontend engineer", provider: "opencode", model: "opencode/big-pickle",
    instructions: "Design and craft tactile 3D UI components, visual workflows, and responsive layouts.",
    skills: ["skill_frontend", "skill_browser"],
  }});
  await req({ type: "agent.create", input: {
    name: "Cipher", role: "Code reviewer", provider: "opencode", model: "opencode/beam-free",
    instructions: "Audit code security, MCP permissions, and API credential handling.",
    skills: ["skill_code_review", "skill_security_audit"],
  }});
  const conv = (await req({ type: "snapshot" })).conversations.find(c => c.kind === "dm" && c.agentIds[0] === atlas.id);
  if (process.argv.includes("--welcome") && conv) {
    await req({ type: "message.send", conversationId: conv.id, text: "Introduce yourself and list what you can do." });
  }
  console.log("Seeded 6 agents cleanly.");
} else {
  console.log("Agents already exist, skipping seed.");
}
ws.close(); process.exit(0);
