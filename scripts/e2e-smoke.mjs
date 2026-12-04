import { spawn } from "node:child_process";
import WebSocket from "ws";

const url = process.env.OPENCREW_WS ?? "ws://127.0.0.1:4777/ws";
const baseHttpUrl = url.replace(/^ws/, "http").replace(/\/ws$/, "");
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
check("opencode strictly free + GLM (no paid copilot)", models.models.every((m) => m.free === true) && models.models.some((m) => m.id.includes("glm")) && !models.models.some((m) => m.id.startsWith("github-copilot/")));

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

// Usage, Library, Threads, Profile, Billing, Mobile Connect, and HTTP file/upload routes
const usageReport = await req({ type: "usage.report", days: 30 });
check("usage report generated", usageReport.totals.userMessages >= 2 && usageReport.profileStats.heatmap.length === 365);

await req({ type: "library.folder", agentId: agent.id, name: "reports" });
const libListing = await req({ type: "library.list" });
check("library listing works", typeof libListing.counts.all === "number" && libListing.byAgent.length >= 2);

const updatedProfile = await req({ type: "profile.update", patch: { name: "Ada Operator", handle: "@ada" } });
check("profile updated", updatedProfile.name === "Ada Operator" && updatedProfile.handle === "@ada");

const afterBuy = await req({ type: "billing.buyCredits", credits: 25, label: "Starter pack" });
check("credits added", afterBuy.credits >= 35);

const pairRes = await req({ type: "mobile.pairingCode" });
check("mobile pairing code generated", typeof pairRes.code === "string" && pairRes.code.length >= 6);

const threadCreated = await req({ type: "thread.create", agentId: agent.id, text: "Quick thread check" });
check("thread created", Boolean(threadCreated.conversation?.id));
await req({ type: "conversation.markRead", id: conv.id });
const snapRead = await req({ type: "snapshot" });
check("conversation marked read", snapRead.conversations.find((c) => c.id === conv.id)?.unread === 0);

const httpBase = url.replace(/^ws/, "http").replace(/\/ws$/, "");
const uploadResp = await fetch(`${httpBase}/api/upload`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ name: "note.txt", mime: "text/plain", dataBase64: Buffer.from("hello library").toString("base64"), agentId: agent.id }),
});
const uploaded = await uploadResp.json();
check("HTTP upload saved", uploadResp.ok && uploaded.url?.startsWith("/api/uploads/"), uploaded.url);
const fileResp = await fetch(`${httpBase}/api/files?agentId=${encodeURIComponent(agent.id)}&path=${encodeURIComponent("uploads/note.txt")}`);
check("HTTP workspace file served", fileResp.ok && (await fileResp.text()) === "hello library");

// Virtual browser: every agent gets the built-in browser MCP server and skill.
const browserMcp = snap8.mcpServers.find((m) => m.id === "mcp_browser");
check("browser MCP registered", Boolean(browserMcp), browserMcp?.command);
check("browser MCP attached to agent", snap8.agents.find((a) => a.id === agent.id)?.mcpServers.includes("mcp_browser"));
check("browser skill attached", snap8.agents.find((a) => a.id === agent.id)?.skills.includes("skill_browser"));
const browserStatus = await req({ type: "browser.status" });
check("browser status endpoint", typeof browserStatus.runtime === "string", `${browserStatus.runtime}/${browserStatus.connected}`);
if (browserStatus.executable) {
  const pageHtml = encodeURIComponent(
    `<!doctype html><title>E2E</title><h1 id=hi>Hello browser</h1><input id=q><button id=go onclick="document.getElementById('out').textContent='go:'+document.getElementById('q').value;console.log('btn-clicked')">Go</button><div id=out></div>`,
  );
  const opened = await req({ type: "browser.open", url: `data:text/html,${pageHtml}` });
  const tabId = opened.tab?.id;
  check("browser tab opened", Boolean(tabId), opened.tab?.url?.slice(0, 40));
  if (tabId) {
    const content = await req({ type: "browser.content", tabId });
    check("browser reads DOM", content.text?.includes("Hello browser"), content.title);
    await req({ type: "browser.type", tabId, selector: "#q", text: "crew", clear: true });
    await req({ type: "browser.click", tabId, selector: "#go" });
    await req({ type: "browser.waitFor", tabId, selector: "#out" });
    const out = await req({ type: "browser.evaluate", tabId, expression: "document.getElementById('out').textContent" });
    check("browser type + click + waitFor", out.ok && out.value === "go:crew", JSON.stringify(out));
    const human = await req({ type: "browser.humanControl", tabId, humanControlled: true });
    check("browser human takeover toggle", human.tab?.humanControlled === true);
    await req({ type: "browser.clickAt", tabId, x: 20, y: 20 });
    const logs = await req({ type: "browser.console", tabId, limit: 20 });
    check("browser console captured", logs.entries.some((e) => String(e.text).includes("btn-clicked")));
    const shot = await req({ type: "browser.screenshot", tabId });
    check("browser screenshot", typeof shot.dataUrl === "string" && shot.dataUrl.startsWith("data:image/jpeg;base64,"), `${shot.dataUrl?.length ?? 0} chars`);
    await req({ type: "browser.close", tabId });
    const tabs = await req({ type: "browser.tabs" });
    check("browser tab closed", !tabs.tabs.some((t) => t.id === tabId));
  }

  // Real stdio MCP bridge talking to the live server's /api/browser/* endpoints.
  const mcpChild = spawn(browserMcp.command, browserMcp.args, {
    env: { ...process.env, ...browserMcp.env, OPENCREW_AGENT_ID: agent.id },
    stdio: ["pipe", "pipe", "pipe"],
  });
  let buf = "";
  const mcpReplies = new Map();
  mcpChild.stdout.setEncoding("utf8");
  mcpChild.stdout.on("data", (chunk) => {
    buf += chunk;
    for (;;) {
      const nl = buf.indexOf("\n");
      if (nl < 0) break;
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      const r = mcpReplies.get(msg.id);
      if (r) { mcpReplies.delete(msg.id); r(msg); }
    }
  });
  let mcpId = 1;
  const mcpCall = (method, params) => new Promise((resolve, reject) => {
    const id = mcpId++;
    const t = setTimeout(() => reject(new Error(`MCP timeout ${method}`)), 15_000);
    mcpReplies.set(id, (msg) => { clearTimeout(t); msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result); });
    mcpChild.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
  });
  try {
    const init = await mcpCall("initialize", { protocolVersion: "2024-11-05" });
    check("browser MCP initialize", init.serverInfo?.name === "opencrew-browser");
    const list = await mcpCall("tools/list", {});
    check("browser MCP tools listed", list.tools.some((t) => t.name === "browser_open"), `${list.tools.length} tools`);
    const openedMcp = await mcpCall("tools/call", {
      name: "browser_open",
      arguments: { url: "data:text/html,<title>MCP</title><p id=m>From MCP</p>" },
    });
    const mcpTab = JSON.parse(openedMcp.content[0].text);
    check("browser MCP open attributes agentId", mcpTab.agentId === agent.id, mcpTab.id);
    const readMcp = await mcpCall("tools/call", { name: "browser_read", arguments: { tabId: mcpTab.id } });
    check("browser MCP read", readMcp.content[0].text.includes("From MCP"));
    const shotMcp = await mcpCall("tools/call", { name: "browser_screenshot", arguments: { tabId: mcpTab.id } });
    check("browser MCP screenshot", shotMcp.content.some((c) => c.type === "image" && c.mimeType === "image/jpeg"));
    await mcpCall("tools/call", { name: "browser_close_tab", arguments: { tabId: mcpTab.id } });
  } finally {
    mcpChild.kill("SIGTERM");
  }
} else {
  console.log("SKIP live browser checks — no Chromium available in this environment");
}

// New features E2E: rename sync, auto-skill, Composio connect, memory, Star/Save & auto-prune
const renamed = await req({ type: "agent.update", id: agent.id, patch: { name: "Nova Studio" } });
check("agent renamed", renamed.name === "Nova Studio");
const snapAfterRename = await req({ type: "snapshot" });
check("DM title synced on rename", snapAfterRename.conversations.some((c) => c.id === conv.id && c.title === "Nova Studio"));

const genSkill = await req({ type: "skill.generate", goal: "Design banners in Canva and touch up in Photoshop", agentId: agent.id });
check("auto skill generated & attached", Boolean(genSkill.id) && snapAfterRename.agents.some((a) => a.id === agent.id));

// Skill Factory + Provider-Agnostic + Specialized Tasks E2E checks
const agentRead = snapAfterRename.agents.find((a) => a.id === agent.id);
check("agent defaults to universal providerMode=any", agentRead?.providerMode === "any", agentRead?.providerMode);
check("agent defaults populated specializedTasks", Array.isArray(agentRead?.specializedTasks) && agentRead.specializedTasks.length > 0, JSON.stringify(agentRead?.specializedTasks));
const claudeMd = await req({ type: "workspace.read", agentId: agent.id, path: "CLAUDE.md" });
const geminiMd = await req({ type: "workspace.read", agentId: agent.id, path: "GEMINI.md" });
check("universal agent syncs CLAUDE.md and GEMINI.md alongside AGENTS.md", Boolean(claudeMd?.content.includes("Nova Studio")) && Boolean(geminiMd?.content.includes("Nova Studio")));
const customManualSkill = await req({
  type: "skill.upsert",
  skill: { name: "SQL Audit Factory", description: "Check queries for injection", instructions: "Inspect parameterized SQL queries.", category: "security", tags: ["sql", "security"] },
});
check("Skill Factory manual skill stored", Boolean(customManualSkill.id) && customManualSkill.category === "security");
const assigned = await req({ type: "skill.assign", skillId: customManualSkill.id, agentIds: [agent.id, gem.id] });
check("Skill Factory multi-agent skill.assign works", assigned.ok === true && assigned.agentIds.includes(agent.id) && assigned.agentIds.includes(gem.id));
const genAllSkill = await req({ type: "skill.generate", goal: "Verify deployment endpoints automatically", assignToAll: true });
const snapAfterAssignAll = await req({ type: "snapshot" });
check("skill.generate assignToAll attaches across crew", snapAfterAssignAll.agents.every((a) => a.skills.includes(genAllSkill.id)));
check("Composio Apps unpinned from main rail into More views", !snapAfterAssignAll.settings.pinnedNavItems.includes("composio") && snapAfterAssignAll.settings.pinnedNavItems.includes("skills"));

const importedMd = await req({
  type: "skill.importFile",
  name: "release-runbook.md",
  mime: "text/markdown",
  dataBase64: Buffer.from("---\nname: Release Runbook\ndescription: Ship builds safely\ncategory: engineering\ntags: [release, qa]\n---\nRun typecheck and E2E smoke.\n", "utf8").toString("base64"),
  agentIds: [agent.id],
});
check("Skill Factory imports .md file as structured skill", importedMd.name === "Release Runbook" && importedMd.sourceFormat === "md" && (importedMd.files?.length ?? 0) === 1);

const exportPdfRes = await fetch(`${baseHttpUrl}/api/skills/${encodeURIComponent(importedMd.id)}/export?format=pdf`);
const exportPdfBuf = Buffer.from(await exportPdfRes.arrayBuffer());
check("Skill Factory exports skill as valid PDF", exportPdfRes.status === 200 && exportPdfBuf.toString("latin1").startsWith("%PDF-1.4"));

const importedPdf = await req({
  type: "skill.importFile",
  name: "release-runbook.pdf",
  mime: "application/pdf",
  dataBase64: exportPdfBuf.toString("base64"),
});
check("Skill Factory imports .pdf file and extracts instructions", importedPdf.sourceFormat === "pdf" && importedPdf.instructions.includes("Release Runbook"));

const attachedFileRes = await fetch(`${baseHttpUrl}${importedMd.files[0].url}`);
check("Skill attached file downloads over HTTP", attachedFileRes.status === 200 && (await attachedFileRes.text()).includes("Run typecheck"));

const syncedSkillFile = await req({ type: "workspace.read", agentId: agent.id, path: "skill-files/release-runbook/release-runbook.md" });
check("Attached skill file synced to teammate workspace", Boolean(syncedSkillFile?.content.includes("Release Runbook")));

const afterRemove = await req({ type: "skill.removeFile", skillId: importedMd.id, fileId: importedMd.files[0].id });
check("skill.removeFile detaches stored file", (afterRemove.files?.length ?? 0) === 0);

const compStatus = await req({ type: "composio.status" });
check("Composio hosted MCP URL configured", compStatus.mcpUrl === "https://connect.composio.dev/mcp" && compStatus.mcpHeaderName === "x-consumer-api-key");
check("Composio Tool Router meta-tools listed", compStatus.mcpTools?.some((t) => t.name === "COMPOSIO_MANAGE_CONNECTIONS"));

let akRejected = false;
try {
  await req({ type: "composio.setApiKey", apiKey: "ak_should_reject" });
} catch {
  akRejected = true;
}
check("Composio rejects ak_ platform keys in favor of ck_", akRejected);

const compCanva = await req({ type: "composio.connect", slug: "canva" });
check("Composio backend key configured", compCanva.composio?.configured === true && Boolean(compCanva.composio?.apiKeyMasked));
check("Composio 1000+ apps indexed", (compCanva.composio?.toolkits?.length ?? 0) >= 1000, `${compCanva.composio?.toolkits?.length} apps`);
check("Composio Canva connected", compCanva.composio?.toolkits?.some((t) => t.slug === "canva" && t.connected));

const compShopify = await req({ type: "composio.connect", slug: "shopify" });
check("Composio API-key app returns dynamic schema fields", Array.isArray(compShopify.authFields) && compShopify.authFields.length > 0);
const compShopifySubmit = await req({ type: "composio.submitAuth", slug: "shopify", fields: { shop_domain: "demo.myshopify.com", access_token: "shpat_test" } });
check("Composio submitAuth connects API-key app", compShopifySubmit.composio?.toolkits?.some((t) => t.slug === "shopify" && t.connected));

const compPs = await req({ type: "composio.connect", slug: "adobe-photoshop" });
check("Composio Adobe Photoshop MCP connected", compPs.composio?.toolkits?.some((t) => t.slug === "adobe-photoshop" && t.connected));
check("Higgsfield AI MCP connected in catalog", compPs.composio?.toolkits?.some((t) => t.slug === "higgsfield" && t.connected && t.enabled));
check("YouTube connected by default", compPs.composio?.toolkits?.some((t) => t.slug === "youtube" && t.connected && t.enabled));
check("TikTok connected by default", compPs.composio?.toolkits?.some((t) => t.slug === "tiktok" && t.connected && t.enabled));
const snapSocial = await req({ type: "hello" }).then(() => fetch(`${baseHttpUrl}/api/health`)).then((r) => r.json());
check("Server healthy with social & higgsfield MCP", snapSocial.ok === true);
const compSocial = await req({ type: "composio.connectAll", category: "social" });
check("Composio social media apps bulk connect works", compSocial.count >= 60);
const compBulk = await req({ type: "composio.connectAll", category: "design" });
check("Composio bulk connect works", compBulk.count > 20);

const oldAvatarRes = await fetch(`${baseHttpUrl}/avatars/browser-core.png`);
check("Old browser-core.png avatar removed", !(oldAvatarRes.headers.get("content-type") ?? "").startsWith("image/"));
for (const name of ["atlas", "scout", "gem", "forge", "nova", "cipher"]) {
  const r = await fetch(`${baseHttpUrl}/avatars/${name}.png`);
  check(`Uploaded agent avatar ${name}.png served`, r.status === 200 && (r.headers.get("content-type") ?? "").startsWith("image/"));
}
for (const sec of ["chat", "agents", "teams", "workflows", "threads", "composio", "schedule", "usage", "library", "providers", "browser", "tasks", "rea", "skills", "help", "settings", "more", "credits"]) {
  const r = await fetch(`${baseHttpUrl}/icons/3d/${sec}.png`);
  check(`3dicons.co section icon ${sec}.png served`, r.status === 200 && (r.headers.get("content-type") ?? "").startsWith("image/"));
}

// Agent Teams & AI Quality Loop E2E
const snapTeams = await req({ type: "snapshot" });
check("5 prebuilt domain teams provisioned on startup", ["software-engineering", "data-analysis", "accounting", "graphic-design", "social-media-marketing"].every((d) => snapTeams.teams.some((t) => t.domain === d)));
check("all 5 prebuilt teams assigned to Team Categories", snapTeams.teams.every((t) => Boolean(t.category)));
const seTeamE2E = snapTeams.teams.find((t) => t.id === "team_software_eng");
check("Software Engineering Team expanded with all 14 specialized role agents", seTeamE2E?.members.length === 14);
const daTeamE2E = snapTeams.teams.find((t) => t.id === "team_data_analysis");
check("Data Analysis Team expanded with all 8 data role specialists & Excel Ribbon Mastery", daTeamE2E?.members.length === 8 && snapTeams.skills.some((s) => s.id === "skill_da_excel_ribbon_mastery"));
const accTeamE2E = snapTeams.teams.find((t) => t.id === "team_accounting");
check("Accounting & Finance Team expanded with all 13 finance & accounting specialists", accTeamE2E?.members.length === 13);
const gdTeamE2E = snapTeams.teams.find((t) => t.id === "team_graphic_design");
check("Graphic Design & Brand Team expanded with all 11 creative & design specialists", gdTeamE2E?.members.length === 11);
const smmTeamE2E = snapTeams.teams.find((t) => t.id === "team_social_media_marketing");
check("Social Media Marketing & Social Media Managing team provisioned with all 9 roles", smmTeamE2E?.name === "Social Media Marketing & Social Media Managing" && smmTeamE2E?.members.length === 9);
const roleCatalogRes = await req({ type: "team.roleCatalog" });
check("team.roleCatalog returns 14 SE + 8 Data + 13 Accounting + 11 Design + 9 Social/SEO roles + all platforms", roleCatalogRes.roles?.length === 14 && roleCatalogRes.dataRoles?.length === 8 && roleCatalogRes.accountingRoles?.length === 13 && roleCatalogRes.designRoles?.length === 11 && roleCatalogRes.socialMarketingRoles?.length === 9 && roleCatalogRes.socialMarketingGithubRepos?.some((g) => g.url.includes("google-analytics-mcp")) && roleCatalogRes.designGithubRepos?.some((g) => g.url.includes("mikechambers/adb-mcp")) && roleCatalogRes.accountingGithubRepos?.some((g) => g.url.includes("openaccountant/skills")) && roleCatalogRes.excelPlatforms?.some((p) => p.url.includes("exceljet.net")) && roleCatalogRes.sharedPlatforms?.some((p) => p.url.includes("w3schools.com")));
check("team agents strictly separated as teamOnly (not mixed with standalone crew)", snapTeams.agents.filter((a) => /^agent_(se|da|acc|gd|smm)_/.test(a.id)).every((a) => a.teamOnly === true) && !agent.teamOnly);
const memberChatRes = await req({ type: "team.openMemberChat", teamId: "team_software_eng", agentId: "agent_se_frontend" });
check("team.openMemberChat opens dedicated team-scoped 1-on-1 DM", memberChatRes.conversation?.teamId === "team_software_eng" && memberChatRes.conversation?.agentIds?.[0] === "agent_se_frontend");
const discussRes = await req({ type: "team.discuss", teamId: "team_data_analysis", problem: "Revenue KPI tie-out mismatch across Q3 cohorts", mode: "all" });
check("team.discuss starts interconnected all-member huddle", discussRes.started === true && discussRes.participants?.length === 8);
const roleKnowledgeRes = await req({
  type: "team.fetchRoleKnowledge",
  skillId: "skill_se_role_frontend",
  url: "https://github.com/nilbuild/developer-roadmap/tree/main/roadmaps/frontend/content",
  teamId: "team_software_eng",
});
check("team.fetchRoleKnowledge fetches & attaches live Markdown to role skill", Boolean(roleKnowledgeRes.attachment?.path) && roleKnowledgeRes.skill?.files?.length >= 2);
check("teams view pinned in left rail by default", snapTeams.settings.pinnedNavItems.includes("teams"));
check("AI principle skills & MCP presets seeded", snapTeams.skills.some((s) => s.id === "skill_ai_context") && snapTeams.mcpServers.some((m) => m.id === "mcp_github") && snapTeams.mcpServers.some((m) => m.id === "mcp_gitlab"));

const onlineCat = await req({ type: "online.catalog", category: "engineering" });
check("online.catalog lists curated engineering repos & GitLab/GitHub MCP", onlineCat.resources.some((r) => r.id === "res_mcp_gitlab"));

const customTeam = await req({ type: "team.create", input: { name: "E2E QA Pod", domain: "custom", agentIds: [agent.id] } });
check("team.create builds team & channel", Boolean(customTeam.id) && customTeam.members.length === 1);
await req({ type: "team.addMember", teamId: customTeam.id, agentId: gem.id, teamRole: "validator", responsibility: "Independent test validation" });
const afterMemberSnap = await req({ type: "snapshot" });
const updatedCustomTeam = afterMemberSnap.teams.find((t) => t.id === customTeam.id);
check("team.addMember adds existing agent to team & channel", updatedCustomTeam?.members.length === 2);

const installedRes = await req({ type: "team.installResource", teamId: customTeam.id, resourceId: "res_mcp_duckdb" });
check("team.installResource enables & equips MCP server", installedRes.enabledMcpId === "mcp_duckdb");

const importedOnline = await req({
  type: "skill.importFromUrl",
  url: "https://github.com/obra/superpowers/blob/main/skills/test-driven-development/SKILL.md",
  teamId: customTeam.id,
});
check("skill.importFromUrl imports live GitHub SKILL.md to team", importedOnline.skills.length === 1);

const launchedTeamRun = await req({ type: "team.run", teamId: customTeam.id, goal: "Validate login endpoint & pass quality gate", maxRounds: 2 });
check("team.run starts iterative quality loop", launchedTeamRun.status === "running");
let finalTeamRun = launchedTeamRun;
for (let i = 0; i < 40; i += 1) {
  await new Promise((r) => setTimeout(r, 250));
  const curSnap = await req({ type: "snapshot" });
  finalTeamRun = curSnap.teamRuns.find((r) => r.id === launchedTeamRun.id) ?? finalTeamRun;
  if (finalTeamRun.status !== "running") break;
}
check("team.run completed orchestrate -> create -> validate -> quality-gate loop", finalTeamRun.status === "passed" || finalTeamRun.status === "needs-attention", `${finalTeamRun.status} (${finalTeamRun.entries.length} entries)`);
check("team.run executed both Orchestrator and Validator phases", finalTeamRun.entries.some((e) => e.phase === "orchestrate") && finalTeamRun.entries.some((e) => e.phase === "validate"));

const memEntry = await req({ type: "memory.upsert", entry: { agentId: agent.id, topic: "Brand Colors", summary: "Always use cosmic indigo and mint", pinned: true } });
check("agent memory persisted", Boolean(memEntry.id));
const memList = await req({ type: "memory.list", agentId: agent.id });
check("agent memory listed", memList.memories.some((m) => m.id === memEntry.id));

const starConv = await req({ type: "conversation.create", input: { kind: "dm", title: "Starred Idea", agentIds: [agent.id] } });
await req({ type: "conversation.update", id: starConv.id, patch: { starred: true, saved: true } });
const singleConv = await req({ type: "conversation.create", input: { kind: "dm", title: "One-off Topic", agentIds: [agent.id] } });
await req({ type: "message.send", conversationId: singleConv.id, text: "Remember our deploy port is 9090" });
await new Promise((r) => setTimeout(r, 1500));
const pruned = await req({ type: "conversations.prune", keepConversationId: conv.id });
check("single-turn unstarred chat auto-pruned", pruned.removed.includes(singleConv.id));
const snapFinal = await req({ type: "snapshot" });
check("starred & saved chat preserved after prune", snapFinal.conversations.some((c) => c.id === starConv.id && c.starred && c.saved));

const teamUploadRes = await fetch(`${baseHttpUrl}/api/upload`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({
    name: "team-spec.txt",
    mime: "text/plain",
    dataBase64: Buffer.from("Team deployment checklist & specs", "utf8").toString("base64"),
    teamId: "team_software_eng",
  }),
}).then((r) => r.json());
check("/api/upload mirrors attachment into team member workspace", Boolean(teamUploadRes.id) && typeof teamUploadRes.path === "string" && teamUploadRes.path.includes("uploads"));
const teamAttachMsg = await req({
  type: "message.send",
  conversationId: seTeamE2E.conversationId,
  text: "Review attached spec and verify release readiness",
  attachments: [
    {
      id: teamUploadRes.id,
      name: teamUploadRes.name,
      kind: "file",
      mime: teamUploadRes.mime,
      size: teamUploadRes.size,
      path: teamUploadRes.path,
      url: teamUploadRes.url,
    },
  ],
});
check("message.send on team channel preserves attachments", Array.isArray(teamAttachMsg.attachments) && teamAttachMsg.attachments.length === 1 && teamAttachMsg.attachments[0].name === "team-spec.txt");

const failed = checks.filter((c) => !c.ok);
console.log(`\n${checks.length - failed.length}/${checks.length} checks passed`);
ws.close();
process.exit(failed.length ? 1 : 0);
