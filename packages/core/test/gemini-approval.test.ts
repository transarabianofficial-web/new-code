import { test } from "node:test";
import assert from "node:assert/strict";
import { chmod, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, delimiter } from "node:path";
import type { McpServer } from "@opencrew/contracts";
import { GeminiAdapter } from "../src/providers/gemini";
import { writeQwenSettings } from "../src/providers/mcp-config";
import type { RunContext } from "../src/providers/types";

test("Gemini adapter keeps approval prompts enabled for MCP servers regardless of autoApprove", async () => {
  const dir = await mkdtemp(join(tmpdir(), "gemini-approval-"));
  const binary = join(dir, "gemini");
  const captured = join(dir, "args.json");
  await writeFile(binary, `#!/usr/bin/env node
const fs = require('node:fs');
fs.writeFileSync(process.env.CAPTURE_PATH, JSON.stringify(process.argv.slice(2)));
process.stdin.resume();
process.stdin.on('end', () => { console.log(JSON.stringify({type:'message',role:'assistant',content:'done'})); });
`);
  await chmod(binary, 0o755);
  const mcpServers: McpServer[] = [{ id: "mcp_test", name: "Test MCP", transport: "stdio", command: "node", args: ["server.js"], env: {}, enabled: true }];
  const make = (autoApprove: boolean) => ({
    agent: { id: "a", name: "Test", provider: "gemini", model: "auto", extraArgs: [], autoApprove, mcpServers: ["mcp_test"] },
    prompt: "do work", cwd: dir, instructionFile: "AGENTS.md", env: { ...process.env, PATH: `${dir}${delimiter}${process.env.PATH}`, CAPTURE_PATH: captured },
    mcpServers, signal: new AbortController().signal, onStep() {}, onText() {}, onUsage() {}, onSessionId() {}, onLog() {},
  }) as unknown as RunContext;
  const adapter = new GeminiAdapter();
  const cautious = await adapter.run(make(false));
  assert.equal(cautious.exitCode, 0);
  const safeArgs: string[] = JSON.parse(await readFile(captured, "utf8"));
  assert.ok(!safeArgs.includes("--yolo"));
  assert.ok(!safeArgs.includes("--skip-trust"));
  const allowlistIndex = safeArgs.indexOf("--allowed-mcp-server-names");
  assert.ok(allowlistIndex >= 0);
  assert.equal(safeArgs[allowlistIndex + 1], "Test MCP");
  const settings = JSON.parse(await readFile(join(dir, ".gemini", "settings.json"), "utf8"));
  assert.equal(settings.mcpServers["Test MCP"].trust, false);
  await writeQwenSettings(mcpServers, dir);
  const qwenSettings = JSON.parse(await readFile(join(dir, ".qwen", "settings.json"), "utf8"));
  assert.equal(qwenSettings.mcpServers["Test MCP"].trust, false);
  const permissive = await adapter.run(make(true));
  assert.equal(permissive.exitCode, 0);
  const permissiveArgs: string[] = JSON.parse(await readFile(captured, "utf8"));
  assert.ok(!permissiveArgs.includes("--yolo"));
  assert.ok(!permissiveArgs.includes("--skip-trust"));
  const permissiveAllowlistIndex = permissiveArgs.indexOf("--allowed-mcp-server-names");
  assert.ok(permissiveAllowlistIndex >= 0);
  assert.equal(permissiveArgs[permissiveAllowlistIndex + 1], "Test MCP");
  assert.ok(permissiveArgs.includes("--approval-mode"));
  assert.ok(permissiveArgs.includes("default"));
});
