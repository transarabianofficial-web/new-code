import { test } from "node:test";
import assert from "node:assert/strict";
import { chmod, mkdtemp, writeFile } from "node:fs/promises";
import { join, delimiter } from "node:path";
import { tmpdir } from "node:os";
import { ClaudeAdapter } from "../src/providers/claude";
import { CodexAdapter } from "../src/providers/codex";
import { GeminiAdapter } from "../src/providers/gemini";
import { QwenAdapter } from "../src/providers/qwen";
import { dataPaths } from "../src/paths";
import type { ProviderAdapter, RunContext } from "../src/providers/types";

test("CLI adapters retain zero process exit and separately report structured provider errors", async () => {
  const dir = await mkdtemp(join(tmpdir(), "provider-reported-error-"));
  const script = `#!/usr/bin/env node
const path = require('node:path');
const who = path.basename(process.argv[1]);
const events = {
  claude: [{type:'assistant',message:{content:[{type:'text',text:'Partial answer'}]}},{type:'result',is_error:true,result:'structured failure'}],
  codex: [{type:'item.completed',item:{type:'agent_message',text:'Partial answer'}},{type:'turn.failed',error:{message:'structured failure'}}],
  gemini: [{type:'message',role:'assistant',content:'Partial answer'},{type:'result',status:'error',error:'structured failure'}],
  qwen: [{type:'message',role:'assistant',content:'Partial answer'},{type:'error',message:'structured failure'}],
};
for (const event of events[who]) console.log(JSON.stringify(event));
console.error('warning: prior error was handled');
`;
  for (const name of ["claude", "codex", "gemini", "qwen"]) { const path = join(dir, name); await writeFile(path, script); await chmod(path, 0o755); }
  const oldPath = process.env.PATH;
  process.env.PATH = `${dir}${delimiter}${oldPath}`;
  dataPaths(join(dir, "data"));
  try {
    const adapters: ProviderAdapter[] = [new ClaudeAdapter(), new CodexAdapter(), new GeminiAdapter(), new QwenAdapter()];
    for (const adapter of adapters) {
      const ctx = { agent: { id: "a", name: "A", provider: adapter.id, model: "test", extraArgs: [], env: {}, autoApprove: false }, prompt: "test", cwd: dir, instructionFile: "AGENTS.md", env: { ...process.env }, mcpServers: [], signal: new AbortController().signal, onStep() {}, onText() {}, onUsage() {}, onSessionId() {}, onLog() {} } as unknown as RunContext;
      const result = await adapter.run(ctx);
      assert.equal(result.exitCode, 0, adapter.id);
      assert.equal(result.providerError, "structured failure", adapter.id);
      assert.match(result.text, /Partial answer/, adapter.id);
    }
  } finally { process.env.PATH = oldPath; }
});

test("stderr text alone does not become a structured provider failure", async () => {
  const dir = await mkdtemp(join(tmpdir(), "provider-stderr-warning-"));
  const file = join(dir, "gemini");
  await writeFile(file, `#!/usr/bin/env node\nconsole.error('warning: recovered from an earlier error'); console.log(JSON.stringify({type:'message',role:'assistant',content:'Finished'}));\n`); await chmod(file, 0o755);
  const ctx = { agent: { id: "a", name: "A", provider: "gemini", model: "auto", extraArgs: [], autoApprove: false }, prompt: "test", cwd: dir, instructionFile: "AGENTS.md", env: { ...process.env, PATH: `${dir}${delimiter}${process.env.PATH}` }, mcpServers: [], signal: new AbortController().signal, onStep() {}, onText() {}, onUsage() {}, onSessionId() {}, onLog() {} } as unknown as RunContext;
  const result = await new GeminiAdapter().run(ctx);
  assert.equal(result.exitCode, 0); assert.equal(result.providerError, undefined); assert.equal(result.text, "Finished");
});
