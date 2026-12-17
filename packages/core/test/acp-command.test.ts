import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { AcpAdapter } from "../src/providers/acp";
import { validateAcpCommand } from "../src/providers/acp-command";
import type { RunContext } from "../src/providers/types";

function installQwenFixture(home: string, script: string): string {
  const binDir = join(home, ".opencrew", "bin");
  const cwd = join(home, "workspace");
  mkdirSync(binDir, { recursive: true, mode: 0o700 });
  mkdirSync(cwd, { recursive: true, mode: 0o700 });
  const launcher = join(binDir, "qwen");
  writeFileSync(launcher, `#!/bin/sh
exec ${JSON.stringify(process.execPath)} ${JSON.stringify(script)} "$@"
`);
  chmodSync(launcher, 0o755);
  return cwd;
}

test("ACP launcher only accepts fixed named executable profiles and exact arguments", () => {
  assert.deepEqual(validateAcpCommand("qwen", ["--acp"]), { command: "qwen", args: ["--acp"] });
  assert.throws(() => validateAcpCommand(process.execPath, ["-e", "process.exit(0)"]), /supported executable name/i);
  assert.throws(() => validateAcpCommand("npx", ["-y", "attacker-package@latest", "mcp"]), /unsupported ACP launch profile/i);
  assert.throws(() => validateAcpCommand("npx", ["-y", "rea-agents@latest", "mcp"]), /package-manager launchers.*not allowed/i);
  assert.throws(() => validateAcpCommand("qwen", ["--acp", "--yolo"]), /unsupported ACP launch profile/i);
  assert.throws(() => validateAcpCommand("/tmp/qwen", ["--acp"]), /supported executable name/i);
});

test("ACP process receives a narrow environment without inherited or configured credentials", async () => {
  const dir = mkdtempSync(join(tmpdir(), "acp-env-"));
  const previousHome = process.env.HOME;
  process.env.HOME = dir;
  try {
    const script = join(dir, "mock.cjs");
    writeFileSync(script, `const fs=require('node:fs');const path=require('node:path');const readline=require('node:readline');
readline.createInterface({input:process.stdin}).on('line',(line)=>{const m=JSON.parse(line);
if(m.method==='initialize'){fs.writeFileSync(path.join(process.cwd(),'child-env.json'),JSON.stringify(process.env));console.log(JSON.stringify({jsonrpc:'2.0',id:m.id,result:{}}));}
if(m.method==='session/new')console.log(JSON.stringify({jsonrpc:'2.0',id:m.id,result:{sessionId:'s'}}));
if(m.method==='session/prompt')console.log(JSON.stringify({jsonrpc:'2.0',id:m.id,result:{stopReason:'end_turn'}}));
});`);
    const cwd = installQwenFixture(dir, script);
    const contextEnv = {
      PATH: "/attacker/bin",
      HOME: "/attacker/home",
      OPENCREW_AGENT_ID: "agent_test",
      OPENCREW_WORKSPACE: cwd,
      OPENCREW_DATA_DIR: "/private/data",
      OPENCREW_BROWSER_TOKEN: "browser-secret",
      OPENAI_API_KEY: "openai-secret",
      AWS_SECRET_ACCESS_KEY: "aws-secret",
      GITHUB_TOKEN: "github-secret",
      NODE_OPTIONS: "--require /tmp/evil.js",
      LANG: "C.UTF-8",
    };
    const ctx = {
      agent: { id: "agent_test", name: "Test", provider: "acp", model: "test", autoApprove: false },
      cwd,
      env: contextEnv,
      prompt: "run safely",
      instructionFile: "AGENTS.md",
      mcpServers: [],
      signal: new AbortController().signal,
      onStep() {}, onText() {}, onUsage() {}, onSessionId() {}, onLog() {},
    } as unknown as RunContext;
    await new AcpAdapter({
      command: "qwen",
      args: ["--acp"],
      cwd,
      env: { OPENAI_API_KEY: "configured-secret", NODE_OPTIONS: "--require /tmp/config-evil.js", LC_ALL: "C.UTF-8" },
    }).run(ctx);

    const childEnv = JSON.parse(readFileSync(join(cwd, "child-env.json"), "utf8")) as Record<string, string>;
    for (const key of ["OPENCREW_BROWSER_TOKEN", "OPENAI_API_KEY", "AWS_SECRET_ACCESS_KEY", "GITHUB_TOKEN", "NODE_OPTIONS", "OPENCREW_DATA_DIR"]) {
      assert.equal(childEnv[key], undefined, `${key} must not reach ACP`);
    }
    assert.equal(childEnv.HOME, dir);
    assert.equal(childEnv.OPENCREW_AGENT_ID, "agent_test");
    assert.equal(childEnv.OPENCREW_WORKSPACE, cwd);
    assert.equal(childEnv.LANG, "C.UTF-8");
    assert.equal(childEnv.LC_ALL, "C.UTF-8");
    assert.ok(childEnv.PATH.includes(join(dir, ".opencrew", "bin")));
    assert.ok(!childEnv.PATH.includes("/attacker/bin"));
  } finally {
    if (previousHome === undefined) delete process.env.HOME;
    else process.env.HOME = previousHome;
    rmSync(dir, { recursive: true, force: true });
  }
});
