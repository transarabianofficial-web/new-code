import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, chmodSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";

const bridge = resolve("scripts/swebench-run.mjs");
test("benchmark bridge invokes verifier without a shell and records a fresh report", () => {
  const dir = mkdtempSync(join(tmpdir(), "swebridge-"));
  try {
    const bin = join(dir, "bin"); mkdirSync(bin);
    const verifier = join(bin, "swebench");
    writeFileSync(verifier, `#!/usr/bin/env node
const fs=require('node:fs'),path=require('node:path');
const a=process.argv.slice(2), id=a[a.indexOf('--run-id')+1];
if(a[0]!=='eval'||a[1]!=='verified') process.exit(3);
const ids=a.flatMap((x,i)=>x==='-i'?[a[i+1]]:[]);
const dest=path.join(process.cwd(),'logs/evaluation',id); fs.mkdirSync(dest,{recursive:true});
fs.writeFileSync(path.join(dest,'results.json'),JSON.stringify({resolved_ids:[ids[0]]}));
`); chmodSync(verifier, 0o755);
    const pred = join(dir, "input.jsonl");
    writeFileSync(pred, JSON.stringify({ instance_id: "example__repo-1", model_name_or_path: "our-model", model_patch: "diff --git a/a b/a", ignored: "discard" }) + "\n");
    const out = join(dir, "out");
    const run = () => spawnSync(process.execPath, [bridge, "--predictions", pred, "--out", out], { encoding: "utf8", env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } });
    const first = run(); assert.equal(first.status, 0, first.stderr);
    const report = JSON.parse(first.stdout); const manifest = JSON.parse(readFileSync(report.manifest, "utf8"));
    assert.deepEqual(manifest.instanceIds, ["example__repo-1"]);
    assert.deepEqual(manifest.resolvedIds, ["example__repo-1"]);
    assert.match(manifest.reportSha256, /^[a-f0-9]{64}$/);
    assert.ok(!readFileSync(join(report.runDir, "predictions.jsonl"), "utf8").includes("discard"));
    const second = run(); assert.equal(second.status, 0, second.stderr);
    assert.notEqual(JSON.parse(second.stdout).runDir, report.runDir);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("benchmark bridge rejects unsafe, duplicate or mixed predictions before invoking verifier", () => {
  const dir = mkdtempSync(join(tmpdir(), "swebridge-invalid-"));
  try {
    const file = join(dir, "in.jsonl"), out = join(dir, "out");
    const cases = [
      [{ instance_id: "../../escape", model_name_or_path: "model", model_patch: "x" }],
      [{ instance_id: "a", model_name_or_path: "model", model_patch: "x" }, { instance_id: "a", model_name_or_path: "model", model_patch: "x" }],
      [{ instance_id: "a", model_name_or_path: "one", model_patch: "x" }, { instance_id: "b", model_name_or_path: "two", model_patch: "x" }],
    ];
    for (const rows of cases) {
      writeFileSync(file, rows.map((r) => JSON.stringify(r)).join("\n"));
      const result = spawnSync(process.execPath, [bridge, "--predictions", file, "--out", out], { encoding: "utf8" });
      assert.notEqual(result.status, 0); assert.equal(existsSync(out), false);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
