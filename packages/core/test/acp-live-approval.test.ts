import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { AgentRuntime, Store } from "@opencrew/core";
import { dispatch } from "../../../apps/server/src/server";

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

function eventWait<T>(register: (resolve: (value: T) => void) => () => void): Promise<T> {
  return new Promise((resolve, reject) => {
    let unsub = () => {};
    const timer = setTimeout(() => { unsub(); reject(new Error("Timed out waiting for event")); }, 5000);
    unsub = register((value) => { clearTimeout(timer); unsub(); resolve(value); });
  });
}

test("explicit human approval resumes the same live ACP request without creating a second task", async () => {
  const dir = mkdtempSync(join(tmpdir(), "acp-review-"));
  const previousHome = process.env.HOME;
  process.env.HOME = dir;
  try {
    const script = join(dir, "provider.cjs");
    writeFileSync(script, `const readline=require('node:readline');let promptId;
readline.createInterface({input:process.stdin}).on('line',(line)=>{const m=JSON.parse(line);
if(m.method==='initialize') console.log(JSON.stringify({jsonrpc:'2.0',id:m.id,result:{}}));
if(m.method==='session/new') console.log(JSON.stringify({jsonrpc:'2.0',id:m.id,result:{sessionId:'s'}}));
if(m.method==='session/prompt'){promptId=m.id;console.log(JSON.stringify({jsonrpc:'2.0',id:99,method:'session/request_permission',params:{options:[{kind:'allow_always',optionId:'persistent'}],toolCall:{title:'Write report',rawInput:{path:'report.txt',content:'hello'}}}}));}
if(m.id===99 && m.result){console.log(JSON.stringify({jsonrpc:'2.0',method:'session/update',params:{update:{sessionUpdate:'agent_message_chunk',content:{type:'text',text:m.result.outcome.outcome}}}}));console.log(JSON.stringify({jsonrpc:'2.0',id:promptId,result:{stopReason:'end_turn'}}));}
});`);
    installQwenFixture(dir, script);
    const store = new Store(join(dir, "db.json")); await store.ready;
    store.updateSettings({ workspacesRoot: join(dir, "workspaces"), autoContinue: false });
    const runtime = new AgentRuntime(store);
    const agent = await runtime.createAgent({ name: "Tester", provider: "acp", model: "test", acpCommand: "qwen", acpArgs: ["--acp"], autoApprove: false });
    const conversation = runtime.ensureDm(agent.id);
    const pending = eventWait<string>((done) => store.bus.subscribe((event) => { if (event.type === "approval.upsert" && event.approval.source === "acp-permission" && event.approval.status === "pending") done(event.approval.id); }));
    await runtime.sendMessage({ conversationId: conversation.id, text: "Write the report" });
    const approvalId = await pending;
    const approval = store.approval(approvalId)!;
    assert.match(approval.summary, /persistent allow/);
    assert.match(approval.payloadPreview, /report.txt/);
    assert.equal(store.tasks.at(-1)?.status, "waiting-approval");
    const originalTaskCount = store.tasks.length;
    const deps = { store, runtime } as unknown as Parameters<typeof dispatch>[1];
    await assert.rejects(dispatch({ type: "approval.resolve", id: approvalId, decision: "edited", editedPayload: "changed" }, deps), /cannot be edited/);
    const finished = eventWait<void>((done) => store.bus.subscribe((event) => { if (event.type === "run.finished" && event.agentId === agent.id) done(); }));
    await dispatch({ type: "approval.resolve", id: approvalId, decision: "approved" }, deps);
    await finished;
    assert.equal(store.tasks.length, originalTaskCount);
    assert.equal(store.approval(approvalId)?.status, "approved");
    assert.equal(runtime.isAcpPermissionPending(approvalId), false);
    assert.equal(store.messages.filter((m) => m.role === "agent").at(-1)?.text, "selected");
    await assert.rejects(dispatch({ type: "approval.resolve", id: approvalId, decision: "approved" }, deps), /no longer waiting/);
  } finally {
    if (previousHome === undefined) delete process.env.HOME;
    else process.env.HOME = previousHome;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("cancelling a running agent rejects the pending ACP request and prevents stale approval", async () => {
  const dir = mkdtempSync(join(tmpdir(), "acp-review-cancel-"));
  const previousHome = process.env.HOME;
  process.env.HOME = dir;
  try {
    const script = join(dir, "provider.cjs");
    writeFileSync(script, `const readline=require('node:readline');
readline.createInterface({input:process.stdin}).on('line',(line)=>{const m=JSON.parse(line);
if(m.method==='initialize') console.log(JSON.stringify({jsonrpc:'2.0',id:m.id,result:{}}));
if(m.method==='session/new') console.log(JSON.stringify({jsonrpc:'2.0',id:m.id,result:{sessionId:'s'}}));
if(m.method==='session/prompt')console.log(JSON.stringify({jsonrpc:'2.0',id:99,method:'session/request_permission',params:{options:[{kind:'allow_once',optionId:'once'}],toolCall:{title:'Write report',rawInput:{path:'report.txt'}}}}));
});`);
    installQwenFixture(dir, script);
    const store = new Store(join(dir, "db.json")); await store.ready;
    store.updateSettings({ workspacesRoot: join(dir, "workspaces"), autoContinue: false });
    const runtime = new AgentRuntime(store);
    const agent = await runtime.createAgent({ name: "Tester", provider: "acp", model: "test", acpCommand: "qwen", acpArgs: ["--acp"], autoApprove: false });
    const conv = runtime.ensureDm(agent.id);
    const pending = eventWait<string>((done) => store.bus.subscribe((event) => { if (event.type === "approval.upsert" && event.approval.source === "acp-permission" && event.approval.status === "pending") done(event.approval.id); }));
    await runtime.sendMessage({ conversationId: conv.id, text: "Write a report" });
    const approvalId = await pending;
    runtime.stopAgent(agent.id);
    assert.equal(runtime.isAcpPermissionPending(approvalId), false);
    assert.equal(store.approval(approvalId)?.status, "rejected");
    const deps = { store, runtime } as unknown as Parameters<typeof dispatch>[1];
    await assert.rejects(dispatch({ type: "approval.resolve", id: approvalId, decision: "approved" }, deps), /no longer waiting/);
  } finally {
    if (previousHome === undefined) delete process.env.HOME;
    else process.env.HOME = previousHome;
    rmSync(dir, { recursive: true, force: true });
  }
});
