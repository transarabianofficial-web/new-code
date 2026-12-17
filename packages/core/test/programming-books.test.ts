import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { AgentRuntime, BOOKS_MCP_ID, BOOKS_SKILL_ID, parseProgrammingBookList, PREBUILT_TEAM_BLUEPRINTS, ProgrammingBooksCatalog, Store, TeamOrchestrator } from "@opencrew/core";

const fixture = `### Index\n* [Rust](#rust)\n### Rust\n* [Rust Handbook](https://example.com/rust) - author\n* [Wrong](javascript:bad)\n* [Secret URL](https://u:p@example.com/book)\n### Python\n* [Python Guide](https://example.com/python)\n`;
const sha = "a".repeat(40);
function reply(text = fixture) { return new Response(JSON.stringify({ sha, encoding: "base64", content: Buffer.from(text).toString("base64") }), { status: 200 }); }

test("parser excludes index links and unsafe URLs and preserves topic sections", () => {
  assert.deepEqual(parseProgrammingBookList(fixture), [
    { title: "Rust Handbook", section: "Rust", url: "https://example.com/rust" },
    { title: "Python Guide", section: "Python", url: "https://example.com/python" },
  ]);
});

test("catalog searches fixed upstream endpoint, caches, marks stale fallback, and validates input", async () => {
  let time = Date.parse("2026-01-01"); let calls = 0; let fail = false;
  const fetcher: typeof fetch = async (url, opts) => {
    calls++;
    assert.equal(url, "https://api.github.com/repos/EbookFoundation/free-programming-books/contents/books/free-programming-books-langs.md?ref=main");
    assert.equal(opts?.redirect, "error");
    return fail ? new Response("bad", { status: 500 }) : reply();
  };
  const catalog = new ProgrammingBooksCatalog(fetcher, () => time);
  const [a, b] = await Promise.all([catalog.search({ query: "rust" }), catalog.search({ query: "python" })]);
  assert.equal(calls, 1); assert.equal(a.results[0]?.title, "Rust Handbook"); assert.equal(b.results[0]?.section, "Python");
  assert.equal(a.blobSha, sha); assert.match(a.attribution, /CC BY 4.0/);
  time += 86_400_000; fail = true;
  const stale = await catalog.search({ query: "rust" });
  assert.equal(stale.stale, true); assert.ok(stale.warning); assert.equal(stale.results.length, 1);
  await assert.rejects(catalog.search({ query: "x", list: "../../evil" }), /Unknown/);
  await assert.rejects(catalog.search({ query: "" }), /Query/);
  await assert.rejects(catalog.search({ query: "rust", limit: 21 }), /Limit/);
  assert.equal(calls, 2);
});

test("catalog rejects invalid upstream response and does not claim fresh results", async () => {
  const catalog = new ProgrammingBooksCatalog(async () => new Response(JSON.stringify({ sha: "wrong", content: "eA==", encoding: "base64" })));
  await assert.rejects(catalog.search({ query: "rust" }), /Could not refresh/);
});

test("book skill, resource and MCP are provisioned for legacy agents and software team", async () => {
  const dir = mkdtempSync(join(tmpdir(), "books-test-"));
  const old = process.env.OPENCREW_DATA_DIR; process.env.OPENCREW_DATA_DIR = dir;
  try {
    const db = join(dir, "db.json");
    writeFileSync(db, JSON.stringify({ agents: [{ id: "agent_se_legacy", name: "Legacy", role: "Engineer", avatar: "avatar", color: "#000", provider: "openrouter", model: "default", instructions: "", workspacePath: join(dir, "ws/legacy"), instructionFile: "AGENTS.md", extraArgs: [], env: {}, skills: [], mcpServers: [], autoApprove: false, status: "idle", pinned: false, createdAt: "2026-01-01", updatedAt: "2026-01-01" }], meta: { catalogRevision: 28, teamsProvisioned: false } }));
    const store = new Store(db); await store.ready;
    store.updateSettings({ workspacesRoot: join(dir, "ws") });
    assert.ok(store.agent("agent_se_legacy")?.skills.includes(BOOKS_SKILL_ID));
    assert.ok(store.agent("agent_se_legacy")?.mcpServers.includes(BOOKS_MCP_ID));
    assert.ok(store.mcpServer(BOOKS_MCP_ID)?.args.some(a => a.includes("programming-books-mcp")));
    const runtime = new AgentRuntime(store);
    const fresh = await runtime.createAgent({ name: "Software Engineer", role: "Engineer" });
    assert.ok(fresh.skills.includes(BOOKS_SKILL_ID)); assert.ok(fresh.mcpServers.includes(BOOKS_MCP_ID));
    const team = PREBUILT_TEAM_BLUEPRINTS.find(t => t.id === "team_software_eng")!;
    assert.ok(team.resourceIds.includes("res_repo_free_programming_books"));
    await new TeamOrchestrator(store, runtime).ensurePrebuiltTeams();
    assert.ok(team.members.every(m => store.agent(m.agentId)?.mcpServers.includes(BOOKS_MCP_ID)));
  } finally { if (old === undefined) delete process.env.OPENCREW_DATA_DIR; else process.env.OPENCREW_DATA_DIR = old; rmSync(dir, { recursive: true, force: true }); }
});

test("books MCP lists tools and returns validation errors", async () => {
  const root = resolve(process.cwd());
  const client = new Client({ name: "books-test", version: "1" });
  const transport = new StdioClientTransport({ command: process.execPath, args: ["--import", "tsx", join(root, "apps/server/src/programming-books-mcp.ts")], cwd: root });
  try {
    await client.connect(transport);
    assert.deepEqual((await client.listTools()).tools.map(t => t.name), ["books_list_sources", "books_search"]);
    const sources = await client.callTool({ name: "books_list_sources", arguments: {} });
    assert.match((sources.content as Array<{text: string}>)[0]!.text, /EbookFoundation/);
    const bad = await client.callTool({ name: "books_search", arguments: { query: "python", list: "../../no" } });
    assert.equal(bad.isError, true);
  } finally { await client.close(); }
});
