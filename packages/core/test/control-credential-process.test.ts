import assert from "node:assert/strict";
import test from "node:test";
import { spawnLines } from "../src/providers/spawn";

test("provider child-process runner strips master and agent-scoped control credentials", async () => {
  const master = "test-master-control-token-not-for-child";
  const scoped = "test-agent-scoped-control-token-not-for-child";
  const lowerMaster = "test-lowercase-master-control-token-not-for-child";
  const mixedScoped = "test-mixedcase-scoped-control-token-not-for-child";
  const result = await spawnLines({
    command: process.execPath,
    args: [
      "-e",
      "const reserved=Object.entries(process.env).filter(([k])=>['opencrew_browser_token','opencrew_control_token_scoped'].includes(k.toLowerCase()));process.stdout.write(JSON.stringify({master:process.env.OPENCREW_BROWSER_TOKEN??null,scoped:process.env.OPENCREW_CONTROL_TOKEN_SCOPED??null,reserved:reserved.map(([k])=>k),keep:process.env.OPENCREW_CHILD_ENV_TEST??null}))",
    ],
    cwd: process.cwd(),
    env: {
      ...process.env,
      OPENCREW_BROWSER_TOKEN: master,
      OPENCREW_CONTROL_TOKEN_SCOPED: scoped,
      opencrew_browser_token: lowerMaster,
      OpenCrew_Control_Token_Scoped: mixedScoped,
      OPENCREW_CHILD_ENV_TEST: "preserved",
    },
    signal: new AbortController().signal,
    onLine: () => undefined,
    onStderr: () => undefined,
  });

  assert.equal(result.exitCode, 0);
  assert.deepEqual(JSON.parse(result.stdout), { master: null, scoped: null, reserved: [], keep: "preserved" });
  for (const credential of [master, scoped, lowerMaster, mixedScoped]) {
    assert.equal(result.stdout.includes(credential), false);
  }
});
