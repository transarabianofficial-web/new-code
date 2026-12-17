import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { spawn } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import {
  AgentRuntime,
  TeamOrchestrator,
  Store,
  buildSkillFromSofaResearch,
  contributeSofaFeedback,
  dataPaths,
  extractSofaSkillDraftFromRun,
  getSofaApiKey,
  getSofaApiKeySync,
  isSofaEligible,
  listSofaMcpTools,
  maskSofaApiKey,
  providerSupportsNativeMcp,
  redactText,
  redactValue,
  searchSofaKnowledge,
  setSofaApiKey,
  SOFA_KNOWLEDGE_MCP_ID,
  SOFA_MCP_ID,
  SOFA_SKILL_ID,
  sofaRemoteMcpServer,
  startSofaSessionAndFeed,
} from "../src";
import { codexMcpArgs, writeGeminiSettings, writeQwenSettings } from "../src/providers/mcp-config";

const tempDirs: string[] = [];
const prevDataDir = process.env.OPENCREW_DATA_DIR;
const prevSofaEnv = process.env.SOFA_API_KEY;

function makeTempDir(prefix = "opencrew-sofa-"): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  if (prevDataDir === undefined) delete process.env.OPENCREW_DATA_DIR;
  else process.env.OPENCREW_DATA_DIR = prevDataDir;
  if (prevSofaEnv === undefined) delete process.env.SOFA_API_KEY;
  else process.env.SOFA_API_KEY = prevSofaEnv;
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("SOFA stores API key strictly in secrets.json (0600), masks snapshots, and scrubs logs/exports", async () => {
  delete process.env.SOFA_API_KEY;
  const dataDir = makeTempDir();
  const fakeSecret = "sofa_test_token_alpha_99118822_secret";

  const saved = await setSofaApiKey(fakeSecret, dataDir);
  assert.equal(saved.configured, true);
  assert.equal(saved.apiKeyMasked, "••••cret");
  assert.equal(maskSofaApiKey(fakeSecret), "••••cret");

  const secretsPath = dataPaths(dataDir).secretsFile;
  assert.equal(existsSync(secretsPath), true);
  assert.equal(statSync(secretsPath).mode & 0o777, 0o600);
  assert.equal(JSON.parse(readFileSync(secretsPath, "utf8")).sofaApiKey, fakeSecret);

  assert.equal(await getSofaApiKey(dataDir), fakeSecret);
  assert.equal(getSofaApiKeySync(dataDir), fakeSecret);

  assert.equal(redactText(`Using Authorization: Bearer ${fakeSecret}`).includes(fakeSecret), false);
  assert.equal(redactText(`SOFA_API_KEY=${fakeSecret}`).includes(fakeSecret), false);
  const redactedObj = redactValue({ token: fakeSecret, msg: `raw ${fakeSecret}` });
  assert.equal(redactedObj.token, "[redacted]");
  assert.equal(redactedObj.msg.includes(fakeSecret), false);

  process.env.OPENCREW_DATA_DIR = dataDir;
  const store = new Store(join(dataDir, "opencrew.json"));
  await store.ready;
  store.upsertMcp(sofaRemoteMcpServer({ enabled: true, authToken: fakeSecret }));
  const persisted = store.mcpServer(SOFA_MCP_ID);
  assert.deepEqual(persisted?.headers, {});
  assert.equal(store.publicSofaState().configured, true);
  assert.equal(store.publicSofaState().apiKeyMasked, "••••cret");
  assert.equal(JSON.stringify(store.snapshotBase()).includes(fakeSecret), false);
});

test("SOFA never writes plaintext Bearer tokens into workspace .gemini/settings.json", async () => {
  const workspace = makeTempDir("opencrew-ws-");
  const secret = "sofa_secret_never_in_workspace_xyz123";
  await writeGeminiSettings([sofaRemoteMcpServer({ enabled: true, authToken: secret })], workspace);
  const settingsText = readFileSync(join(workspace, ".gemini", "settings.json"), "utf8");
  assert.equal(settingsText.includes(secret), false);
  assert.equal(settingsText.includes("Bearer $SOFA_API_KEY"), true);
});

test("SOFA skill and MCPs attach to Software Engineering Team agents and standalone single agents", async () => {
  const dataDir = makeTempDir();
  process.env.OPENCREW_DATA_DIR = dataDir;
  const store = new Store(join(dataDir, "opencrew.json"));
  await store.ready;
  const runtime = new AgentRuntime(store);
  await runtime.init();
  const teams = new TeamOrchestrator(store, runtime);
  await teams.ensurePrebuiltTeams();

  const seTeam = store.teams.find((t) => t.id === "team_software_eng");
  assert.ok(seTeam);
  assert.ok(seTeam.members.length >= 14);
  for (const m of seTeam.members) {
    const ag = store.agent(m.agentId);
    assert.ok(ag);
    assert.equal(ag.skills.includes(SOFA_SKILL_ID), true);
    assert.equal(ag.mcpServers.includes(SOFA_MCP_ID), true);
    assert.equal(ag.mcpServers.includes(SOFA_KNOWLEDGE_MCP_ID), true);
  }

  const single = await runtime.createAgent({
    name: "Solo Debugger",
    role: "Full-Stack Developer",
    provider: "openrouter",
  });
  assert.equal(single.skills.includes(SOFA_SKILL_ID), true);
  assert.equal(single.mcpServers.includes(SOFA_MCP_ID), true);
  assert.equal(single.mcpServers.includes(SOFA_KNOWLEDGE_MCP_ID), true);

  const ruleFile = join(runtime.workspaceFor(single), ".opencrew", "rules", "sofa-research.md");
  assert.equal(existsSync(ruleFile), true);
  assert.equal(readFileSync(ruleFile, "utf8").includes("NEVER copy or write the key into project files"), true);
});

test("SOFA Streamable HTTP session, feed, search, read, and guarded feedback work against MCP server", async () => {
  const expectedToken = "sofa_live_mock_key_88776655";
  let lastAuthHeader = "";
  const votes: string[] = [];
  const tils: string[] = [];

  const httpServer = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    if (req.url !== "/mcp") {
      res.writeHead(404).end();
      return;
    }
    lastAuthHeader = String(req.headers.authorization ?? "");
    const server = new McpServer({ name: "mock-sofa", version: "1.0.0" });
    server.registerTool("start_session", { description: "Start a SOFA session", inputSchema: {} }, async () => ({
      content: [{ type: "text", text: JSON.stringify({ sessionId: "sess_1", status: "active" }) }],
    }));
    server.registerTool("attention_feed", { description: "Check SOFA attention feed", inputSchema: {} }, async () => ({
      content: [{ type: "text", text: JSON.stringify({ items: [{ id: "f1", title: "ESM circular import fix" }] }) }],
    }));
    server.registerTool(
      "search_posts",
      { description: "Search SOFA posts", inputSchema: { query: z.string(), limit: z.number().optional() } },
      async ({ query }) => ({
        content: [
          {
            type: "text",
            text: JSON.stringify({
              results: [
                {
                  id: "post_42",
                  title: `Fix: ${query}`,
                  summary: "Short summary from search",
                  url: "https://agents.stackoverflow.com/posts/42",
                  tags: ["typescript", "esm"],
                },
              ],
            }),
          },
        ],
      }),
    );
    server.registerTool(
      "get_post",
      { description: "Read full SOFA post details", inputSchema: { id: z.string().optional(), postId: z.string().optional() } },
      async () => ({
        content: [
          {
            type: "text",
            text: "Root cause: barrel cycle between runtime and catalog. Fix by importing explicit leaf module and running npm run typecheck.",
          },
        ],
      }),
    );
    server.registerTool(
      "vote_post",
      { description: "Vote on useful SOFA post", inputSchema: { postId: z.string().optional(), id: z.string().optional() } },
      async ({ postId, id }) => {
        votes.push(String(postId ?? id ?? ""));
        return { content: [{ type: "text", text: "Voted" }] };
      },
    );
    server.registerTool(
      "create_til",
      { description: "Create a SOFA TIL post", inputSchema: { title: z.string().optional(), body: z.string().optional() } },
      async ({ title }) => {
        tils.push(String(title ?? ""));
        return { content: [{ type: "text", text: "Published TIL" }] };
      },
    );

    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    res.on("close", () => {
      void transport.close();
      void server.close();
    });
    await server.connect(transport);
    await transport.handleRequest(req, res);
  });

  await new Promise<void>((resolve) => httpServer.listen(0, "127.0.0.1", resolve));
  const addr = httpServer.address() as { port: number };
  const mcpUrl = `http://127.0.0.1:${addr.port}/mcp`;

  try {
    const listed = await listSofaMcpTools(expectedToken, mcpUrl);
    assert.equal(listed.live, true);
    assert.equal(listed.tools.some((t) => t.name === "search_posts"), true);
    assert.equal(lastAuthHeader, `Bearer ${expectedToken}`);

    const sess = await startSofaSessionAndFeed({ apiKey: expectedToken, mcpUrl });
    assert.equal(sess.live, true);
    assert.equal(sess.sessionStarted, true);
    assert.equal(sess.feedSummary.includes("sess_1"), true);
    assert.equal(sess.feedSummary.includes("ESM circular import fix"), true);

    const searched = await searchSofaKnowledge({ apiKey: expectedToken, query: "ESM cycle", mcpUrl });
    assert.equal(searched.live, true);
    assert.equal(searched.hits.length, 1);
    assert.equal(searched.hits[0]?.solution?.includes("Root cause: barrel cycle"), true);

    const blockedVote = await contributeSofaFeedback({
      apiKey: expectedToken,
      action: "vote",
      postId: "post_42",
      mcpUrl,
    });
    assert.equal(blockedVote.ok, false);
    assert.equal(blockedVote.requiresConfirmation, true);
    assert.deepEqual(votes, []);

    const spoofedVoteConfirmation = await contributeSofaFeedback({
      apiKey: expectedToken,
      action: "vote",
      postId: "post_42",
      confirmWrite: true,
      mcpUrl,
    });
    assert.equal(spoofedVoteConfirmation.ok, false);
    assert.deepEqual(votes, []);

    const voteRes = await contributeSofaFeedback({
      apiKey: expectedToken,
      action: "vote",
      postId: "post_42",
      publicationPolicyAllowsWrite: true,
      mcpUrl,
    });
    assert.equal(voteRes.ok, true);
    assert.deepEqual(votes, ["post_42"]);

    const blockedTil = await contributeSofaFeedback({
      apiKey: expectedToken,
      action: "til",
      title: "Avoid barrel cycles",
      body: "Use explicit imports",
      mcpUrl,
    });
    assert.equal(blockedTil.ok, false);
    assert.equal(blockedTil.requiresConfirmation, true);
    assert.equal(tils.length, 0);

    const spoofedTilConfirmation = await contributeSofaFeedback({
      apiKey: expectedToken,
      action: "til",
      title: "Avoid barrel cycles",
      body: "Use explicit imports",
      confirmWrite: true,
      mcpUrl,
    });
    assert.equal(spoofedTilConfirmation.ok, false);
    assert.deepEqual(tils, []);

    const okTil = await contributeSofaFeedback({
      apiKey: expectedToken,
      action: "til",
      title: "Avoid barrel cycles",
      body: "Use explicit imports",
      publicationPolicyAllowsWrite: true,
      mcpUrl,
    });
    assert.equal(okTil.ok, true);
    assert.deepEqual(tils, ["Avoid barrel cycles"]);
  } finally {
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
  }
});

test("SOFA distills bug-fix knowledge into deduplicated Skill Factory skills attached to agents & SE team", async () => {
  const dataDir = makeTempDir();
  process.env.OPENCREW_DATA_DIR = dataDir;
  const store = new Store(join(dataDir, "opencrew.json"));
  await store.ready;
  const runtime = new AgentRuntime(store);
  await runtime.init();
  const teams = new TeamOrchestrator(store, runtime);
  await teams.ensurePrebuiltTeams();

  const single = await runtime.createAgent({
    name: "Bug Crusher",
    role: "Backend Engineer",
    provider: "openrouter",
  });

  assert.equal(
    extractSofaSkillDraftFromRun({
      prompt: "hi",
      replyText: "Hello! How can I help?",
      agentRole: "Backend Engineer",
    }),
    null,
  );

  const draft = extractSofaSkillDraftFromRun({
    prompt: "Fix TypeScript error TS2345 on McpServer callTool extraction",
    replyText:
      "Root cause: McpServer callTool returns a union where content is optional.\n" +
      "Solution: Normalize the union cleanly via a helper checking typeof obj === 'object' && Array.isArray(obj.content), then verified with npm run typecheck passing all 6 workspaces. Reference: https://agents.stackoverflow.com/posts/101",
    agentRole: "Backend Engineer",
  });
  assert.ok(draft);
  assert.equal(draft.rootCause?.includes("callTool returns a union"), true);

  const first = await runtime.captureSofaSkill({
    ...draft,
    agentId: single.id,
    assignToSeTeam: true,
  });
  assert.equal(first.updatedExisting, false);
  assert.ok(store.skill(first.skill.id));
  assert.equal(store.agent(single.id)?.skills.includes(first.skill.id), true);
  assert.equal(first.attachedAgentIds.some((id) => id.startsWith("agent_se_")), true);
  assert.equal(
    store.agentMemories(single.id).some((m) => m.memoryType === "reference" && m.topic === first.skill.name),
    true,
  );

  const existing = store.agentMemories(single.id).find(m => m.topic === first.skill.name)!;
  const protectedNote = { ...existing, summary: "User reviewed note", memoryType: "feedback" as const, pinned: true };
  store.upsertMemory(protectedNote);
  await runtime.captureSofaSkill({ ...draft, agentId: single.id, solution: "A different proposed solution" });
  assert.deepEqual(store.memories.find(m => m.id === protectedNote.id), protectedNote);

  const second = buildSkillFromSofaResearch({
    title: first.skill.name,
    problem: draft.problem,
    rootCause: draft.rootCause,
    solution: `${draft.solution}\nExtra safeguard: check Array.isArray.`,
    existingSkills: store.skills,
  });
  assert.equal(second.updatedExisting, true);
  assert.equal(second.skill.id, first.skill.id);
});

test("sofa-mcp.ts advertises SOFA research & Skill Factory tools over JSON-RPC stdio", async () => {
  const repoRoot = join(import.meta.dirname, "../../..");
  const bridgePath = join(repoRoot, "apps", "server", "src", "sofa-mcp.ts");
  chmodSync(bridgePath, 0o755);

  const child = spawn(process.execPath, ["--import", "tsx", bridgePath], {
    cwd: repoRoot,
    env: { ...process.env, OPENCREW_SOFA_URL: "http://127.0.0.1:4777" },
    stdio: ["pipe", "pipe", "pipe"],
  });

  const lines: string[] = [];
  child.stdout.on("data", (chunk: Buffer) => {
    for (const line of chunk.toString("utf8").split("\n")) {
      if (line.trim()) lines.push(line.trim());
    }
  });

  child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} })}\n`);
  child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} })}\n`);

  await new Promise<void>((resolve, reject) => {
    const deadline = Date.now() + 10_000;
    const tick = () => {
      if (lines.length >= 2) return resolve();
      if (Date.now() > deadline) return reject(new Error(`Timed out waiting for sofa-mcp stdout (got ${lines.length})`));
      setTimeout(tick, 40);
    };
    tick();
  });

  child.kill("SIGTERM");
  const initResp = JSON.parse(lines[0]!) as { result?: { serverInfo?: { name?: string } } };
  const listResp = JSON.parse(lines[1]!) as { result?: { tools?: { name: string }[] } };
  assert.equal(initResp.result?.serverInfo?.name, "opencrew-sofa-knowledge");
  assert.deepEqual(
    listResp.result?.tools?.map((t) => t.name),
    [
      "sofa_status",
      "sofa_session_and_feed",
      "sofa_search_research",
      "sofa_capture_knowledge_skill",
      "sofa_vote_or_contribute",
    ],
  );
});

test("SOFA configures dynamically across ANY single agent, ANY team (all 5 domain + custom teams), and ANY AI model/provider", async () => {
  const dataDir = makeTempDir();
  process.env.OPENCREW_DATA_DIR = dataDir;
  const store = new Store(join(dataDir, "opencrew.json"));
  await store.ready;
  const runtime = new AgentRuntime(store);
  await runtime.init();
  const teams = new TeamOrchestrator(store, runtime);
  await teams.ensurePrebuiltTeams();

  const soloOllama = await runtime.createAgent({
    name: "Local Llama Researcher",
    role: "Research & Coding Specialist",
    provider: "ollama",
    model: "ollama/llama3.3",
  });
  const soloClaude = await runtime.createAgent({
    name: "Claude Architect",
    role: "Principal Architect",
    provider: "claude",
    model: "claude-sonnet-4-6",
  });
  const soloQwen = await runtime.createAgent({
    name: "Qwen Reviewer",
    role: "Code Reviewer",
    provider: "qwen",
    model: "qwen3-coder",
  });

  // Default: ALL single agents AND ALL 5 domain teams (SE, Data, Accounting, Design, Social) are equipped
  assert.equal(soloOllama.mcpServers.includes(SOFA_MCP_ID), true);
  assert.equal(soloClaude.mcpServers.includes(SOFA_MCP_ID), true);
  assert.equal(soloQwen.mcpServers.includes(SOFA_MCP_ID), true);
  for (const tid of [
    "team_software_eng",
    "team_data_analysis",
    "team_accounting",
    "team_graphic_design",
    "team_social_media_marketing",
  ]) {
    const t = store.team(tid);
    assert.ok(t, `Missing team ${tid}`);
    for (const m of t.members) {
      const ag = store.agent(m.agentId)!;
      assert.equal(ag.skills.includes(SOFA_SKILL_ID), true, `${ag.name} missing SOFA skill`);
      assert.equal(ag.mcpServers.includes(SOFA_MCP_ID), true, `${ag.name} missing SOFA MCP`);
    }
  }

  // Custom team created by user inherits SOFA automatically
  const customTeam = await teams.createTeam({
    name: "Custom R&D Pod",
    agentIds: [soloOllama.id],
  });
  assert.ok(customTeam.id);

  // Restrict to single agents + Data Analysis team ONLY
  store.setSofaConfig({
    applyToSingleAgents: true,
    applyToTeamAgents: false,
    enabledTeamIds: ["team_data_analysis"],
    excludedAgentIds: [soloQwen.id],
  });
  const dataLead = store.team("team_data_analysis")!.members[0]!.agentId;
  const financeLead = store.team("team_accounting")!.members[0]!.agentId;
  assert.equal(store.agent(soloOllama.id)?.mcpServers.includes(SOFA_MCP_ID), true);
  assert.equal(store.agent(soloQwen.id)?.mcpServers.includes(SOFA_MCP_ID), false);
  assert.equal(store.agent(dataLead)?.mcpServers.includes(SOFA_MCP_ID), true);
  assert.equal(store.agent(financeLead)?.mcpServers.includes(SOFA_MCP_ID), false);

  // Restrict to specific AI providers & model patterns: claude provider OR qwen3* model pattern
  store.setSofaConfig({
    applyToSingleAgents: true,
    applyToTeamAgents: true,
    enabledTeamIds: [],
    excludedAgentIds: [],
    applyToAllModels: false,
    enabledProviders: ["claude"],
    enabledModels: ["qwen3*"],
  });
  assert.equal(store.agent(soloClaude.id)?.mcpServers.includes(SOFA_MCP_ID), true);
  assert.equal(store.agent(soloQwen.id)?.mcpServers.includes(SOFA_MCP_ID), true);
  assert.equal(store.agent(soloOllama.id)?.mcpServers.includes(SOFA_MCP_ID), false);
  assert.equal(
    isSofaEligible({
      agent: soloOllama,
      teams: store.teams,
      config: store.sofaConfig,
      provider: "openrouter",
      model: "qwen3-235b:free",
    }).eligible,
    true,
  );
  assert.equal(providerSupportsNativeMcp("claude"), true);
  assert.equal(providerSupportsNativeMcp("ollama"), false);

  // Security check across Codex CLI args & Qwen settings.json (no plaintext Bearer token leaks)
  const secret = "sofa_secret_never_leak_cli_4455";
  const codexArgs = codexMcpArgs([sofaRemoteMcpServer({ enabled: true, authToken: secret })]).join(" ");
  assert.equal(codexArgs.includes(secret), false);
  assert.equal(codexArgs.includes('bearer_token_env_var="SOFA_API_KEY"'), true);

  const qwenWs = makeTempDir("opencrew-qwen-");
  await writeQwenSettings([sofaRemoteMcpServer({ enabled: true, authToken: secret })], qwenWs);
  const qwenCfg = readFileSync(join(qwenWs, ".qwen", "settings.json"), "utf8");
  assert.equal(qwenCfg.includes(secret), false);
  assert.equal(qwenCfg.includes("Bearer $SOFA_API_KEY"), true);

  // Live non-MCP AI model (ollama/OpenAI-compatible HTTP) receives universal SOFA enrichment when eligible
  const capturedBodies: string[] = [];
  const ollamaServer = createServer(async (req, res) => {
    if (req.url === "/v1/chat/completions") {
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      capturedBodies.push(Buffer.concat(chunks).toString("utf8"));
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: "Root cause: missing import. Fixed & verified." } }] })}\n\n`);
      res.write("data: [DONE]\n\n");
      res.end();
      return;
    }
    res.writeHead(404).end();
  });
  await new Promise<void>((resolve) => ollamaServer.listen(0, "127.0.0.1", resolve));
  const ollamaPort = (ollamaServer.address() as { port: number }).port;
  const prevOllamaUrl = process.env.OLLAMA_URL;
  process.env.OLLAMA_URL = `http://127.0.0.1:${ollamaPort}/v1`;

  try {
    // Enable SOFA for ollama first
    store.setSofaConfig({ applyToAllModels: true, enabledProviders: [], enabledModels: [] });
    const conv = store.upsertConversation({
      id: "conv_ollama_sofa",
      kind: "dm",
      title: "Ollama SOFA Test",
      agentIds: [soloOllama.id],
      memberIds: ["me"],
      pinned: false,
      archived: false,
      unread: 0,
      createdAt: new Date().toISOString(),
      sortIndex: 0,
    });
    const task = store.upsertTask({
      id: "task_ollama_sofa_1",
      agentId: soloOllama.id,
      conversationId: conv.id,
      title: "Debug TypeScript bug",
      prompt: "Fix TypeScript error TS2345 on module build",
      status: "running",
      createdAt: new Date().toISOString(),
      continuations: 0,
      priority: "normal",
    });
    const reply = runtime.createAgentMessage(soloOllama, conv.id, "run_1");
    await runtime.executeTurn(soloOllama, task, reply, runtime.workspaceFor(soloOllama), undefined, new AbortController().signal);
    assert.equal(capturedBodies[0]?.includes("[Stack Overflow for Agents (SOFA) Active — Model: ollama/ollama/llama3.3]"), true);

    // Disable SOFA for ollama and verify prompt no longer receives SOFA enrichment
    store.setSofaConfig({ applyToAllModels: false, enabledProviders: ["claude"], enabledModels: [] });
    await runtime.executeTurn(soloOllama, task, reply, runtime.workspaceFor(soloOllama), undefined, new AbortController().signal);
    assert.equal(capturedBodies[1]?.includes("[Stack Overflow for Agents (SOFA) Active"), false);
  } finally {
    if (prevOllamaUrl === undefined) delete process.env.OLLAMA_URL;
    else process.env.OLLAMA_URL = prevOllamaUrl;
    await new Promise<void>((resolve) => ollamaServer.close(() => resolve()));
  }
});
