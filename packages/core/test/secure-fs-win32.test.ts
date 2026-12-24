import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { parseWin32RelativePath } from "../src/secure-fs-win32";
import { secureRoot } from "../src/secure-fs";

test("Windows secure paths reject traversal and reserved device names", () => {
  assert.deepEqual(parseWin32RelativePath("."), []);
  assert.deepEqual(parseWin32RelativePath("teams/blue/notes.txt"), ["teams", "blue", "notes.txt"]);
  for (const path of [
    "../outside.txt",
    "teams/../../outside.txt",
    "C:/outside.txt",
    "C:outside.txt",
    "\\\\server\\share\\outside.txt",
    "teams\\blue\\notes.txt",
    "CON",
    "CONIN$.txt",
    "COM¹",
    "report.txt.",
    "folder/COM1.log",
    `folder/${"x".repeat(256)}`,
    "folder/name:stream",
    "folder/bad\u0001name",
  ]) {
    assert.throws(() => parseWin32RelativePath(path), undefined, `expected ${JSON.stringify(path)} to be rejected`);
  }
});

test("SecureRoot uses handle-anchored Windows filesystem operations", {
  skip: process.platform !== "win32" || process.arch !== "x64",
}, async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "opencrew-secure-win32-"));
  const rootPath = join(directory, "root");
  const outsidePath = join(directory, "outside");
  await mkdir(rootPath);
  await mkdir(outsidePath);
  await t.after(() => rm(directory, { recursive: true, force: true }));

  const root = secureRoot(rootPath);
  await root.mkdir("nested/deeper");
  await root.writeFile("nested/deeper/source.txt", "anchored content", { mode: 0o600 });
  assert.equal(await root.readText("nested/deeper/source.txt"), "anchored content");
  assert.equal((await root.stat("nested/deeper/source.txt")).size, 16);

  await root.writeFile("nested/exclusive.txt", "first", { exclusive: true });
  await assert.rejects(root.writeFile("nested/exclusive.txt", "second", { exclusive: true }));
  assert.equal(await root.readText("nested/exclusive.txt"), "first");

  await root.writeFile("nested/rename-source.txt", "renamed");
  await root.rename("nested/rename-source.txt", "nested/rename-target.txt");
  assert.equal(await root.readText("nested/rename-target.txt"), "renamed");

  await writeFile(join(outsidePath, "secret.txt"), "outside only");
  const junctionPath = join(rootPath, "escape");
  await symlink(outsidePath, junctionPath, "junction");
  await assert.rejects(root.readText("escape/secret.txt"));
  await assert.rejects(root.stat("escape"));
  await assert.rejects(root.writeFile("escape/created.txt", "must not escape"));
  await assert.rejects(readFile(join(outsidePath, "created.txt")));
  assert.equal((await root.readDirectory(".")).some((entry) => entry.name === "escape"), false);
  assert.equal((await root.walkDirectory(".", { maxDepth: 5 })).some((entry) => entry.path.startsWith("escape/")), false);

  await root.copyFrom(root, "nested/deeper/source.txt", "nested/copy.txt");
  assert.equal(await root.readText("nested/copy.txt"), "anchored content");
  await root.unlink("nested/copy.txt");
  await assert.rejects(root.readText("nested/copy.txt"));

  await root.rm("escape");
  assert.equal(await readFile(join(outsidePath, "secret.txt"), "utf8"), "outside only");
  await root.rm("nested");
  await assert.rejects(root.readText("nested/deeper/source.txt"));
});
