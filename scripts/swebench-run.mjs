#!/usr/bin/env node
// Operator-invoked bridge to the separately installed official SWE-bench CLI.
import { createHash, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

function fail(message) { throw new Error(message); }
function sha(bytes) { return createHash('sha256').update(bytes).digest('hex'); }
function parseArgs(args) {
  const options = {};
  for (let i = 0; i < args.length; i += 2) {
    const key = args[i];
    if (!['--predictions', '--out', '--task-repo', '--workers'].includes(key) || !args[i + 1] || options[key]) fail(`Invalid or duplicate option: ${key}`);
    options[key] = args[i + 1];
  }
  if (!options['--predictions'] || !options['--out']) fail('Usage: node scripts/swebench-run.mjs --predictions FILE.jsonl --out DIRECTORY [--task-repo DIRECTORY] [--workers 1-8]');
  const workers = Number(options['--workers'] ?? 1);
  if (!Number.isInteger(workers) || workers < 1 || workers > 8) fail('workers must be an integer from 1 to 8');
  return { predictions: resolve(options['--predictions']), out: resolve(options['--out']), taskRepo: options['--task-repo'] ? resolve(options['--task-repo']) : undefined, workers };
}
function validatePredictions(bytes) {
  if (bytes.length > 50_000_000) fail('Prediction file exceeds 50 MB');
  const lines = bytes.toString('utf8').split(/\r?\n/).filter((x) => x.trim());
  if (!lines.length || lines.length > 500) fail('Predictions must contain 1-500 JSONL rows');
  const ids = new Set(); let model;
  const rows = lines.map((line) => {
    const r = JSON.parse(line);
    if (!r || typeof r.instance_id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,179}$/.test(r.instance_id) || ids.has(r.instance_id)) fail('Invalid or duplicate instance_id');
    if (typeof r.model_name_or_path !== 'string' || !/^[A-Za-z0-9_./-]{1,100}$/.test(r.model_name_or_path) || r.model_name_or_path.includes('..')) fail('Invalid model_name_or_path');
    if (model && model !== r.model_name_or_path) fail('A run must contain exactly one system');
    if (typeof r.model_patch !== 'string' || r.model_patch.length > 2_000_000) fail('Invalid or oversized model_patch');
    model = r.model_name_or_path; ids.add(r.instance_id);
    return { instance_id: r.instance_id, model_name_or_path: model, model_patch: r.model_patch };
  });
  return { rows, ids: [...ids].sort(), model };
}
function main() {
  const options = parseArgs(process.argv.slice(2));
  const input = readFileSync(options.predictions);
  const { rows, ids, model } = validatePredictions(input);
  mkdirSync(options.out, { recursive: true });
  const runDir = mkdtempSync(join(options.out, 'swebench-'));
  const runId = `oc-${randomUUID()}`;
  const normalized = rows.map((row) => JSON.stringify(row)).join('\n') + '\n';
  const predictionsPath = join(runDir, 'predictions.jsonl');
  writeFileSync(predictionsPath, normalized, { mode: 0o600 });
  const args = ['eval', 'verified', '-p', predictionsPath, '--run-id', runId, '-j', String(options.workers), ...ids.flatMap((id) => ['-i', id]), ...(options.taskRepo ? ['--task-repo', options.taskRepo] : [])];
  console.error(`Running official SWE-bench CLI in ${runDir}; this executes submitted code in Docker. Inspect artifacts before sharing.`);
  const result = spawnSync('swebench', args, { cwd: runDir, stdio: 'inherit', shell: false });
  if (result.error) throw result.error;
  if (result.status !== 0) fail(`SWE-bench failed (exit ${result.status ?? result.signal}); artifacts: ${runDir}`);
  const reportPath = join(runDir, 'logs', 'evaluation', runId, 'results.json');
  const reportBytes = readFileSync(reportPath);
  if (reportBytes.length > 2_000_000) fail('SWE-bench report too large');
  const report = JSON.parse(reportBytes.toString('utf8'));
  if (!Array.isArray(report.resolved_ids) || !report.resolved_ids.every((x) => typeof x === 'string' && ids.includes(x)) || new Set(report.resolved_ids).size !== report.resolved_ids.length) fail('Unexpected report or unknown resolved IDs');
  const checkIds = (key) => {
    const value = report[key] ?? [];
    if (!Array.isArray(value) || !value.every((x) => typeof x === 'string' && ids.includes(x)) || new Set(value).size !== value.length) fail(`Unexpected ${key} in report`);
    return [...value].sort();
  };
  const unresolvedIds = checkIds('unresolved_ids');
  const errorIds = checkIds('error_ids');
  const resolvedIds = [...report.resolved_ids].sort();
  if (new Set([...resolvedIds, ...unresolvedIds, ...errorIds]).size !== resolvedIds.length + unresolvedIds.length + errorIds.length) fail('Conflicting verdicts in report');
  const unreportedIds = ids.filter((id) => !resolvedIds.includes(id) && !unresolvedIds.includes(id) && !errorIds.includes(id));
  const manifest = { schema: 1, verifier: 'SWE-bench CLI (operator-installed; version not independently attested)', dataset: 'SWE-bench Verified', split: 'test', model, runId, instanceIds: ids, inputSha256: sha(input), normalizedPredictionsSha256: sha(normalized), reportSha256: sha(reportBytes), resolvedIds, unresolvedIds, errorIds, unreportedIds, workers: options.workers, taskRepo: options.taskRepo ?? null, timestamp: new Date().toISOString(), reportPath };
  writeFileSync(join(runDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify({ runDir, manifest: join(runDir, 'manifest.json'), resolved: manifest.resolvedIds.length, submitted: ids.length }, null, 2));
}
try { main(); } catch (error) { console.error(error instanceof Error ? error.message : String(error)); process.exitCode = 1; }
