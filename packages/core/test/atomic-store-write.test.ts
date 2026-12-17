import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { writeJsonAtomic } from "../src/util";

test("atomic JSON writes restrict permissions and replace the target with complete JSON", async () => {
  const dir = await mkdtemp(join(tmpdir(), "atomic-store-"));
  const file = join(dir, "store.json");
  await writeFile(file, "old data", { mode: 0o644 });
  await writeJsonAtomic(file, { text: "private data", count: 2 });
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), { text: "private data", count: 2 });
  if (process.platform !== "win32") assert.equal((await stat(file)).mode & 0o777, 0o600);
  assert.deepEqual(await readdir(dir), ["store.json"]);
});

test("failed serialization and failed rename clean up the temporary file", async () => {
  const dir = await mkdtemp(join(tmpdir(), "atomic-store-failure-"));
  const file = join(dir, "store.json");
  await writeFile(file, "previous content");
  const circular: { itself?: unknown } = {}; circular.itself = circular;
  await assert.rejects(writeJsonAtomic(file, circular), /circular/i);
  assert.equal(await readFile(file, "utf8"), "previous content");
  assert.deepEqual(await readdir(dir), ["store.json"]);
  const directoryTarget = join(dir, "directory-target"); await mkdir(directoryTarget);
  await assert.rejects(writeJsonAtomic(directoryTarget, { text: "sensitive" }));
  assert.ok((await stat(directoryTarget)).isDirectory());
  assert.deepEqual((await readdir(dir)).sort(), ["directory-target", "store.json"]);
});
