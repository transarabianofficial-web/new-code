import WebSocket from "ws";

const url = process.env.OPENCREW_WS ?? "ws://127.0.0.1:4777/ws";
const ws = new WebSocket(url);
const pending = new Map();
const events = [];

const req = (request) =>
  new Promise((resolve, reject) => {
    const requestId = "r" + Math.random().toString(36).slice(2);
    pending.set(requestId, { resolve, reject });
    ws.send(JSON.stringify({ requestId, request }));
    setTimeout(() => pending.has(requestId) && reject(new Error("timeout " + request.type)), 30_000).unref();
  });

ws.on("message", (raw) => {
  const m = JSON.parse(String(raw));
  if (m.requestId && pending.has(m.requestId)) {
    const p = pending.get(m.requestId);
    pending.delete(m.requestId);
    m.ok ? p.resolve(m.data) : p.reject(new Error(m.error));
    return;
  }
  events.push(m);
});

await new Promise((resolve, reject) => {
  ws.on("open", resolve);
  ws.on("error", reject);
});

const checks = [];
const check = (name, ok, detail = "") => {
  checks.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
};

const snap = await req({ type: "snapshot" });
check("snapshot has providers", snap.server.providers.length >= 5, `${snap.server.providers.length} providers`);
const opencode = snap.server.providers.find((p) => p.provider === "opencode");
check("mock opencode detected", opencode?.installed === true, opencode?.version);
const gemini = snap.server.providers.find((p) => p.provider === "gemini");
check("mock gemini detected", gemini?.installed === true, gemini?.version);

const models = await req({ type: "models.list", provider: "opencode" });
check("opencode free models listed", models.models.some((m) => m.id === "opencode/big-pickle"), `${models.models.length} models`);

const agent = await req({ type: "agent.create", input: { name: "Atlas", provider: "opencode", model: "opencode/big-pickle", role: "Frontend engineer" } });
check("agent created", Boolean(agent.id), agent.workspacePath);
check("workspace has AGENTS.md", (await req({ type: "workspace.read", agentId: agent.id, path: "AGENTS.md" }))?.content.includes("Atlas"));

const snap2 = await req({ type: "snapshot" });
const conv = snap2.conversations.find((c) => c.kind === "dm" && c.agentIds[0] === agent.id);
check("dm conversation auto-created", Boolean(conv), conv?.title);

await req({ type: "message.send", conversationId: conv.id, text: "Create hello.txt please" });
await new Promise((r) => setTimeout(r, 2500));
const snap3 = await req({ type: "snapshot" });
const agentMsg = snap3.messages.find((m) => m.role === "agent");
check("agent replied", Boolean(agentMsg?.text), agentMsg?.text.slice(0, 60));
check("steps normalized", (agentMsg?.steps.length ?? 0) >= 3, `${agentMsg?.steps.length} steps`);
check("usage recorded", (agentMsg?.usage?.inputTokens ?? 0) > 0, JSON.stringify(agentMsg?.usage));
check("task done", snap3.tasks.some((t) => t.status === "done"), snap3.tasks.map((t) => t.status).join(","));
check("session persisted", events.some((e) => e.type === "run.finished"), "run.finished emitted");

const gem = await req({ type: "agent.create", input: { name: "Gem", provider: "gemini", model: "gemini-2.5-pro", role: "Researcher" } });
const snap4 = await req({ type: "snapshot" });
const gemConv = snap4.conversations.find((c) => c.kind === "dm" && c.agentIds[0] === gem.id);
await req({ type: "message.send", conversationId: gemConv.id, text: "Hello Gemini" });
await new Promise((r) => setTimeout(r, 2500));
const snap5 = await req({ type: "snapshot" });
const gemMsg = snap5.messages.find((m) => m.role === "agent" && m.authorId === gem.id);
check("gemini replied", Boolean(gemMsg?.text && gemMsg.text.length > 5), gemMsg?.text.slice(0, 50));
check("gemini steps", (gemMsg?.steps.length ?? 0) >= 2, `${gemMsg?.steps.length} steps`);

const rea = await req({ type: "rea.analyze", agentId: agent.id, target: "https://example.com", question: "How does search work?" });
check("REA task queued", Boolean(rea.taskId), rea.taskId);
const snap6 = await req({ type: "snapshot" });
check("REA MCP enabled", snap6.mcpServers.find((m) => m.id === "mcp_rea")?.enabled === true);
check("REA skill attached", snap6.agents.find((a) => a.id === agent.id)?.skills.includes("skill_rea_reverse_engineer"));

const wf = await req({ type: "workflow.run", id: snap6.workflows.find((w) => w.name === "Review and ship").id });
check("workflow started", Boolean(wf.id), wf.status);
await new Promise((r) => setTimeout(r, 1500));
const snap7 = await req({ type: "snapshot" });
const run = snap7.workflowRuns.find((r) => r.id === wf.id);
check("workflow reached approval", run?.status === "waiting-approval", run?.status);
const approved = await req({ type: "workflow.approve", runId: wf.id, approved: true });
check("workflow approval accepted", approved.status === "running" || approved.status === "done", approved.status);

await req({ type: "settings.update", patch: { sendShortcut: "mod-enter", chatSort: "unread", blurEffects: false } });
const snap8 = await req({ type: "snapshot" });
check("settings persisted", snap8.settings.sendShortcut === "mod-enter" && snap8.settings.chatSort === "unread" && snap8.settings.blurEffects === false);

const failed = checks.filter((c) => !c.ok);
console.log(`\n${checks.length - failed.length}/${checks.length} checks passed`);
ws.close();
process.exit(failed.length ? 1 : 0);
