import assert from "node:assert/strict";
import test from "node:test";
import { spawnLines } from "../src/providers/spawn";

test("provider process arguments preserve shell metacharacters as data", async () => {
  const argument = "literal & pipe | angle < bracket > caret ^ percent % bang !";
  const result = await spawnLines({
    command: process.execPath,
    args: ["-e", "process.stdout.write(process.argv.at(-1) ?? '')", argument],
    cwd: process.cwd(),
    env: { ...process.env },
    signal: new AbortController().signal,
    onLine: () => undefined,
    onStderr: () => undefined,
  });
  assert.equal(result.exitCode, 0);
  assert.equal(result.stdout, argument);
});
