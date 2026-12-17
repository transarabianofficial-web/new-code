import assert from "node:assert/strict";
import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import test from "node:test";
import { QwenAdapter } from "../src/providers/qwen";
import type { RunContext } from "../src/providers/types";

test("Qwen keeps native approval enabled regardless of the ACP-only autoApprove setting", async () => {
  const dir = await mkdtemp(join(tmpdir(), "qwen-approval-"));
  const binary = join(dir, "qwen");
  const capture = join(dir, "args.json");
  const script = join(dir, "fixture.cjs");
  try {
    await writeFile(script, `const fs=require('node:fs');
fs.writeFileSync(process.env.CAPTURE_PATH, JSON.stringify(process.argv.slice(2)));
process.stdin.resume();
process.stdin.on('end', () => console.log(JSON.stringify({type:'message',role:'assistant',content:'done'})));
`);
    await writeFile(binary, `#!/bin/sh\nexec ${JSON.stringify(process.execPath)} ${JSON.stringify(script)} "$@"\n`);
    await chmod(binary, 0o755);
    const adapter = new QwenAdapter();
    for (const autoApprove of [false, true]) {
      const context = {
        agent: { id: "a", name: "Test", provider: "qwen", model: "default", extraArgs: [], autoApprove },
        prompt: "do work",
        cwd: dir,
        instructionFile: "AGENTS.md",
        env: { ...process.env, PATH: `${dir}${delimiter}${process.env.PATH ?? ""}`, CAPTURE_PATH: capture },
        mcpServers: [],
        signal: new AbortController().signal,
        onStep() {}, onText() {}, onUsage() {}, onSessionId() {}, onLog() {},
      } as unknown as RunContext;
      const result = await adapter.run(context);
      assert.equal(result.exitCode, 0);
      const args: string[] = JSON.parse(await readFile(capture, "utf8"));
      assert.deepEqual(args.slice(0, 4), ["--output-format", "stream-json", "--approval-mode", "default"]);
      assert.ok(!args.includes("--yolo"));
      assert.ok(!args.includes("-y"));
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
