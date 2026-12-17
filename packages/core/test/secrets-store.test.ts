import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, readdir, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { getSofaApiKey, getSofaApiKeySync, setSofaApiKey } from "../src/sofa";
import { getOpenJevApiKey, getOpenJevApiKeySync, setOpenJevApiKey } from "../src/openjev";
import { browserToken } from "../src/browser/token";

const exec = promisify(execFile);

test("concurrent integration writes and token initialization preserve all credential fields", async () => {
  const dir = await mkdtemp(join(tmpdir(), "shared-secrets-"));
  const savedEnv = process.env.OPENCREW_BROWSER_TOKEN;
  delete process.env.OPENCREW_BROWSER_TOKEN;
  try {
    await writeFile(join(dir, "secrets.json"), JSON.stringify({ unrelated: { keep: true } }), { mode: 0o644 });
    const [, , ...tokens] = await Promise.all([
      setSofaApiKey("sofa-test-secret", dir),
      setOpenJevApiKey("openjev-test-secret", dir),
      ...Array.from({ length: 8 }, () => browserToken(dir)),
    ]);
    assert.ok(tokens.every(token => token === tokens[0]));
    const saved = JSON.parse(await readFile(join(dir, "secrets.json"), "utf8"));
    assert.deepEqual(saved.unrelated, { keep: true });
    assert.equal(saved.sofaApiKey, "sofa-test-secret");
    assert.equal(saved.openjevApiKey, "openjev-test-secret");
    assert.equal(saved.browserToken, tokens[0]);
    if (process.platform !== "win32") assert.equal((await stat(join(dir, "secrets.json"))).mode & 0o777, 0o600);
    assert.deepEqual((await readdir(dir)).filter(name => name.startsWith("secrets.json")), ["secrets.json"]);
  } finally { if (savedEnv === undefined) delete process.env.OPENCREW_BROWSER_TOKEN; else process.env.OPENCREW_BROWSER_TOKEN = savedEnv; }
});

test("credentials updates fail closed on damaged files and dangling symlinks", async () => {
  const dir = await mkdtemp(join(tmpdir(), "bad-secrets-"));
  const file = join(dir, "secrets.json");
  const savedEnv = process.env.OPENCREW_BROWSER_TOKEN; delete process.env.OPENCREW_BROWSER_TOKEN;
  try {
    for (const contents of ["{broken", "null", "[]", '{"sofaApiKey":null}', '{"browserToken":7}']) {
      await writeFile(file, contents);
      await assert.rejects(setSofaApiKey("replacement", dir), /credentials file/i);
      await assert.rejects(setOpenJevApiKey("replacement", dir), /credentials file/i);
      await assert.rejects(browserToken(dir), /credentials file/i);
      assert.equal(await readFile(file, "utf8"), contents);
      assert.deepEqual((await readdir(dir)).filter(name => name.startsWith("secrets.json")), ["secrets.json"]);
    }
    const { unlink } = await import("node:fs/promises");
    await unlink(file); await symlink(join(dir, "missing.json"), file);
    await assert.rejects(setSofaApiKey("replacement", dir), /Cannot read the credentials/);
    await assert.rejects(browserToken(dir), /Cannot read the credentials/);
  } finally { if (savedEnv === undefined) delete process.env.OPENCREW_BROWSER_TOKEN; else process.env.OPENCREW_BROWSER_TOKEN = savedEnv; }
});

test("independent processes coordinate shared credentials and browser token", async () => {
  const dir = await mkdtemp(join(tmpdir(), "secrets-processes-"));
  const env = { ...process.env }; delete env.OPENCREW_BROWSER_TOKEN;
  const base = ["--import", "tsx", "--input-type=module", "-e"];
  const commands = [
    `import { setSofaApiKey } from './packages/core/src/sofa.ts'; await setSofaApiKey('from-sofa', process.argv[1]);`,
    `import { setOpenJevApiKey } from './packages/core/src/openjev.ts'; await setOpenJevApiKey('from-openjev', process.argv[1]);`,
    `import { browserToken } from './packages/core/src/browser/token.ts'; console.log(await browserToken(process.argv[1]));`,
    `import { browserToken } from './packages/core/src/browser/token.ts'; console.log(await browserToken(process.argv[1]));`,
  ];
  const result = await Promise.all(commands.map(command => exec(process.execPath, [...base, command, dir], { cwd: process.cwd(), env, timeout: 20000 })));
  const data = JSON.parse(await readFile(join(dir, "secrets.json"), "utf8"));
  assert.equal(data.sofaApiKey, "from-sofa"); assert.equal(data.openjevApiKey, "from-openjev");
  assert.equal(result[2]?.stdout.trim(), data.browserToken); assert.equal(result[3]?.stdout.trim(), data.browserToken);
  assert.deepEqual((await readdir(dir)).filter(name => name.startsWith("secrets.json")), ["secrets.json"]);
});

test("existing credentials lock is not automatically removed", async () => {
  const dir = await mkdtemp(join(tmpdir(), "stale-secrets-lock-"));
  const lock = join(dir, "secrets.json.lock"); await mkdir(lock);
  await assert.rejects(setSofaApiKey("new-key", dir), /locked.*stale lock/i);
  assert.ok((await stat(lock)).isDirectory());
});

test("credential read errors appear in status snapshots and clear after explicit recheck", async () => {
  const dir = await mkdtemp(join(tmpdir(), "secrets-status-"));
  const file = join(dir, "secrets.json");
  const names = ["SOFA_API_KEY", "STACKOVERFLOW_AGENTS_API_KEY", "OPENJEV_API_KEY", "CODIV_API_KEY", "TYPESAFE_API_KEY"] as const;
  const saved = names.map(name => process.env[name]);
  for (const name of names) delete process.env[name];
  try {
    const { Store } = await import("../src/store");
    const { dispatch } = await import("../../../apps/server/src/server");
    const store = new Store(join(dir, "db.json")); await store.ready;
    const events: string[] = [];
    store.bus.subscribe(event => { if (event.type === "credentials.status") events.push(event.status.state); });
    await writeFile(file, "{broken");
    assert.throws(() => getSofaApiKeySync(dir), /invalid JSON/);
    assert.throws(() => getOpenJevApiKeySync(dir), /invalid JSON/);
    await assert.rejects(getSofaApiKey(dir), /invalid JSON/);
    await assert.rejects(getOpenJevApiKey(dir), /invalid JSON/);
    const snapshot = store.snapshotBase();
    assert.equal(snapshot.credentialStore.state, "error");
    assert.equal(snapshot.sofa.configured, false);
    assert.ok(events.includes("error"));
    assert.equal(await readFile(file, "utf8"), "{broken");
    process.env.SOFA_API_KEY = "env-key";
    assert.equal(getSofaApiKeySync(dir), "env-key");
    assert.equal(store.checkCredentialStore().state, "error", "environment keys do not hide damaged file status");
    await writeFile(file, JSON.stringify({ sofaApiKey: "restored-key" }));
    delete process.env.SOFA_API_KEY;
    const deps = { store } as unknown as Parameters<typeof dispatch>[1];
    const result = await dispatch({ type: "credentials.check" }, deps) as { status: { state: string; version: number } };
    assert.equal(result.status.state, "available");
    assert.equal(events.at(-1), "available");
    assert.equal(store.publicSofaState().configured, true);
    assert.ok(result.status.version > snapshot.credentialStore.version);
  } finally {
    names.forEach((name, i) => { if (saved[i] === undefined) delete process.env[name]; else process.env[name] = saved[i]; });
  }
});
