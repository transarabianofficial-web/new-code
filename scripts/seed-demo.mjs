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
    instructions: "Own the main product. Keep components small, test changes, and report what shipped.",
    skills: ["skill_code_review", "skill_write_tests", "skill_frontend"],
  }});
  await req({ type: "agent.create", input: {
    name: "AGENT 02", role: "Reverse engineer", avatar: "/avatars/scout.png", provider: "opencode", model: "opencode/deepseek-v4.1-flash-free",
    instructions: "Investigate software with REA. Cite evidence, state limitations, build clean-room equivalents.",
    skills: ["skill_rea_reverse_engineer", "skill_research"],
  }});
  await req({ type: "agent.create", input: {
    name: "AGENT 03", role: "Researcher", avatar: "/avatars/gem.png", provider: "gemini", model: "gemini-2.5-pro",
    instructions: "Research questions with primary sources and write concise briefs.",
    skills: ["skill_research"],
  }});
  await req({ type: "agent.create", input: {
    name: "AGENT 04", role: "DevOps engineer", avatar: "/avatars/forge.png", provider: "opencode", model: "opencode/glm-5.3-flash-free",
    instructions: "Automate builds, deployments, CI/CD checks, and workspace reliability.",
    skills: ["skill_code_review", "skill_write_tests"],
  }});
  await req({ type: "agent.create", input: {
    name: "AGENT 05", role: "Frontend engineer", avatar: "/avatars/nova.png", provider: "opencode", model: "opencode/big-pickle",
    instructions: "Design and craft tactile 3D UI components, visual workflows, and responsive layouts.",
    skills: ["skill_frontend", "skill_browser"],
  }});
  await req({ type: "agent.create", input: {
    name: "AGENT 06", role: "Code reviewer", avatar: "/avatars/cipher.png", provider: "opencode", model: "opencode/beam-free",
    instructions: "Audit code security, MCP permissions, and API credential handling.",
    skills: ["skill_code_review", "skill_security_audit"],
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
