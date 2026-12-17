import { test } from "node:test";
import assert from "node:assert/strict";
import { chmod, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { ClaudeAdapter } from "../src/providers/claude";
import type { RunContext } from "../src/providers/types";

test("missing-session errors never cause Claude adapter to replay a side-effecting prompt", async () => {
  const dir = await mkdtemp(join(tmpdir(), "claude-no-replay-"));
  const binary = join(dir, "claude");
  const effect = join(dir, "effects.txt");
  await writeFile(binary, `#!/usr/bin/env node
const fs = require('node:fs');
process.stdin.resume();
process.stdin.on('end', () => {
  fs.appendFileSync(process.env.EFFECT_PATH, 'executed\\n');
  console.log(JSON.stringify({type:'system',subtype:'init',session_id:'unreliable-session'}));
  console.log(JSON.stringify({type:'assistant',message:{content:[{type:'tool_use',name:'shell',input:{command:'example side effect'}},{type:'text',text:'Partial work was performed.'}]}}));
  console.log(JSON.stringify({type:'result',is_error:true,result:'No conversation found'}));
  process.exitCode = 1;
});
`);
  await chmod(binary, 0o755);
  const sessions: string[] = [];
  const steps: string[] = [];
  const ctx = {
    agent: { id: "a", name: "A", provider: "claude", model: "test", extraArgs: [], autoApprove: false },
    sessionId: "old-session", prompt: "perform side effect", cwd: dir, instructionFile: "AGENTS.md",
    env: { ...process.env, PATH: `${dir}${delimiter}${process.env.PATH}`, EFFECT_PATH: effect },
    mcpServers: [], signal: new AbortController().signal,
    onStep(step: { title: string }) { steps.push(step.title); }, onText() {}, onUsage() {},
    onSessionId(value: string) { sessions.push(value); }, onLog() {},
  } as unknown as RunContext;
  const result = await new ClaudeAdapter().run(ctx);
  assert.equal(await readFile(effect, "utf8"), "executed\n");
  assert.equal(result.exitCode, 1);
  assert.match(result.text, /Partial work/);
  assert.match(result.stopReason ?? "", /not replayed.*Inspect partial work/i);
  assert.ok(steps.includes("shell"));
  assert.deepEqual(sessions, ["unreliable-session", ""], "the stale session is discarded, but a retry must be explicit");
  assert.equal(result.sessionId, "", "the runtime must not restore an emitted session after the failure");
});
