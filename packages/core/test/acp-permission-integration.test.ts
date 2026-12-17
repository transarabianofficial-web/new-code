import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { AcpAdapter } from "../src/providers/acp";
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

test("generic ACP adapter respects autoApprove on permission requests", async () => {
  const dir = mkdtempSync(join(tmpdir(), "acp-permission-"));
  const previousHome = process.env.HOME;
  process.env.HOME = dir;
  try {
    const script = join(dir, "mock.cjs");
    writeFileSync(script, `const readline=require('node:readline');let promptId;
readline.createInterface({input:process.stdin}).on('line',(line)=>{
 const m=JSON.parse(line);
 if(m.method==='initialize') console.log(JSON.stringify({jsonrpc:'2.0',id:m.id,result:{}}));
 if(m.method==='session/new') console.log(JSON.stringify({jsonrpc:'2.0',id:m.id,result:{sessionId:'s'}}));
 if(m.method==='session/prompt') { promptId=m.id; console.log(JSON.stringify({jsonrpc:'2.0',id:99,method:'session/request_permission',params:{options:[{kind:'allow_once',optionId:'allow'}]}})); }
 if(m.id===99 && m.result) {
  console.log(JSON.stringify({jsonrpc:'2.0',method:'session/update',params:{update:{sessionUpdate:'agent_message_chunk',content:{type:'text',text:m.result.outcome.outcome}}}}));
  console.log(JSON.stringify({jsonrpc:'2.0',id:promptId,result:{stopReason:'end_turn'}}));
 }
});`);
    const cwd = installQwenFixture(dir, script);
    for (const [autoApprove, expected] of [[false, "cancelled"], [true, "selected"]] as const) {
      const ctx = { agent: { id: "a", name: "a", provider: "acp", model: "x", autoApprove }, cwd, env: process.env, prompt: "test", instructionFile: "AGENTS.md", mcpServers: [], signal: new AbortController().signal, onStep() {}, onText() {}, onUsage() {}, onSessionId() {}, onLog() {} } as unknown as RunContext;
      const result = await new AcpAdapter({ command: "qwen", args: ["--acp"], cwd }).run(ctx);
      assert.equal(result.text, expected);
    }
  } finally {
    if (previousHome === undefined) delete process.env.HOME;
    else process.env.HOME = previousHome;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("generic ACP process failure after prompt returns promptly without retry", async () => {
  const dir = mkdtempSync(join(tmpdir(), "acp-exit-"));
  const previousHome = process.env.HOME;
  process.env.HOME = dir;
  try {
    const script = join(dir, "fail.cjs");
    writeFileSync(script, `const readline=require('node:readline');
readline.createInterface({input:process.stdin}).on('line',(line)=>{const m=JSON.parse(line);
if(m.method==='initialize') console.log(JSON.stringify({jsonrpc:'2.0',id:m.id,result:{}}));
if(m.method==='session/new') console.log(JSON.stringify({jsonrpc:'2.0',id:m.id,result:{sessionId:'s'}}));
if(m.method==='session/prompt') process.exit(2);
});`);
    const cwd = installQwenFixture(dir, script);
    const ctx = { agent: { id: "a", name: "a", provider: "acp", model: "x", autoApprove: false }, cwd, env: process.env, prompt: "test", instructionFile: "AGENTS.md", mcpServers: [], signal: new AbortController().signal, onStep() {}, onText() {}, onUsage() {}, onSessionId() {}, onLog() {} } as unknown as RunContext;
    await assert.rejects(new AcpAdapter({ command: "qwen", args: ["--acp"], cwd }).run(ctx), /Inspect partial work before retrying/);
  } finally {
    if (previousHome === undefined) delete process.env.HOME;
    else process.env.HOME = previousHome;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("ACP plan notifications stream snapshots to the provider callback", async () => {
  const dir = mkdtempSync(join(tmpdir(), "acp-plan-"));
  const previousHome = process.env.HOME;
  process.env.HOME = dir;
  try {
    const script = join(dir, "plan.cjs");
    writeFileSync(script, `const readline=require('node:readline');readline.createInterface({input:process.stdin}).on('line',line=>{const m=JSON.parse(line);
if(m.method==='initialize') console.log(JSON.stringify({jsonrpc:'2.0',id:m.id,result:{}}));
if(m.method==='session/new') console.log(JSON.stringify({jsonrpc:'2.0',id:m.id,result:{sessionId:'s'}}));
if(m.method==='session/prompt') {
console.log(JSON.stringify({jsonrpc:'2.0',method:'session/update',params:{sessionId:'s',update:{sessionUpdate:'plan',entries:[{content:'Inspect files',status:'in_progress',priority:'high'},{content:'Verify output',status:'pending',priority:'medium'}]}}}));
console.log(JSON.stringify({jsonrpc:'2.0',id:m.id,result:{stopReason:'end_turn'}}));
}});`);
    const cwd = installQwenFixture(dir, script);
    const plans: unknown[] = [];
    const ctx = { agent: { id: "a", name: "a", provider: "acp", model: "x", autoApprove: false }, cwd, env: process.env, prompt: "test", instructionFile: "AGENTS.md", mcpServers: [], signal: new AbortController().signal, onStep() {}, onPlan(p: unknown) { plans.push(p); }, onText() {}, onUsage() {}, onSessionId() {}, onLog() {} } as unknown as RunContext;
    await new AcpAdapter({ command: "qwen", args: ["--acp"], cwd }).run(ctx);
    assert.deepEqual(plans, [[{ title: "Inspect files", status: "in_progress" }, { title: "Verify output", status: "pending" }]]);
  } finally {
    if (previousHome === undefined) delete process.env.HOME;
    else process.env.HOME = previousHome;
    rmSync(dir, { recursive: true, force: true });
  }
});
