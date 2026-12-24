import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Worker } from "node:worker_threads";
import test from "node:test";
import { raceSafeFilesystemAvailable, secureRoot } from "../src/secure-fs";

const linuxOpenat2Available = process.platform === "linux" && raceSafeFilesystemAvailable(tmpdir());
const windowsSecureBackendAvailable = process.platform === "win32" && process.arch === "x64";

test("SecureRoot fails closed when the platform has no secure filesystem backend", {
  skip: linuxOpenat2Available || windowsSecureBackendAvailable,
}, () => {
  assert.equal(raceSafeFilesystemAvailable(tmpdir()), false);
  assert.throws(() => secureRoot(tmpdir()), /requires Linux openat2 support|requires Windows x64/);
});

test("SecureRoot lists directories through pinned descriptors and rejects symlink swaps", { skip: process.platform !== "linux" }, async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "opencrew-secure-listing-"));
  const rootPath = join(directory, "root");
  const outsidePath = join(directory, "outside");
  await mkdir(rootPath);
  await mkdir(outsidePath);
  await t.after(() => rm(directory, { recursive: true, force: true }));

  const root = (() => {
    try {
      return secureRoot(rootPath);
    } catch {
      return null;
    }
  })();
  if (!root) {
    t.skip("openat2 binding is unavailable on this Linux runner");
    return;
  }

  await root.mkdir("workspace/nested");
  await root.writeFile("workspace/safe.txt", "inside");
  await root.writeFile("workspace/nested/child.txt", "nested");
  await writeFile(join(outsidePath, "outside-only.txt"), "must not appear");
  await symlink(outsidePath, join(rootPath, "workspace", "escape"), "dir");

  const direct = await root.readDirectory("workspace");
  assert.deepEqual(direct.map((entry) => entry.name).sort(), ["nested", "safe.txt"]);
  assert.equal(direct.find((entry) => entry.name === "nested")?.isDirectory, true);
  const tree = await root.walkDirectory("workspace", { maxDepth: 3 });
  assert.deepEqual(tree.map((entry) => entry.path).sort(), ["nested", "nested/child.txt", "safe.txt"]);
  await assert.rejects(root.readDirectory("workspace/escape"));

  const racedDirectory = join(rootPath, "raced");
  const backupDirectory = join(rootPath, "raced-backup");
  await mkdir(racedDirectory);
  await writeFile(join(racedDirectory, "safe-only.txt"), "inside");
  const worker = new Worker(`
    import * as fs from "node:fs";
    import { parentPort, workerData } from "node:worker_threads";
    let running = true;
    parentPort.on("message", () => { running = false; });
    function toggle() {
      if (!running) { parentPort.postMessage("done"); parentPort.close(); return; }
      try { fs.renameSync(workerData.directory, workerData.backup); } catch {}
      try { fs.symlinkSync(workerData.outside, workerData.directory, "dir"); } catch {}
      try { fs.unlinkSync(workerData.directory); } catch {}
      try { fs.renameSync(workerData.backup, workerData.directory); } catch {}
      setImmediate(toggle);
    }
    toggle();
  `, { eval: true, workerData: { directory: racedDirectory, backup: backupDirectory, outside: outsidePath } });
  const workerDone = new Promise<void>((resolve, reject) => {
    worker.once("error", reject);
    worker.once("exit", (code) => code === 0 ? resolve() : reject(new Error(`Directory race worker exited with status ${code}`)));
  });

  try {
    for (let index = 0; index < 250; index += 1) {
      const entries = await root.readDirectory("raced").catch(() => []);
      assert.equal(entries.some((entry) => entry.name === "outside-only.txt"), false);
      if (entries.length > 0) assert.equal(entries.some((entry) => entry.name === "safe-only.txt"), true);
    }
  } finally {
    worker.postMessage("stop");
    await workerDone;
  }
});

test("SecureRoot provides race-safe root-relative reads, writes, copies, and unlink", { skip: process.platform !== "linux" }, async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "opencrew-secure-fs-"));
  const rootPath = join(directory, "root");
  const outsidePath = join(directory, "outside");
  await mkdir(rootPath);
  await mkdir(outsidePath);
  await t.after(() => rm(directory, { recursive: true, force: true }));

  const root = (() => {
    try {
      return secureRoot(rootPath);
    } catch {
      return null;
    }
  })();
  if (!root) {
    t.skip("openat2 binding is unavailable on this Linux runner");
    return;
  }
  assert.equal(root.raceSafe, true);
  try {
    await root.writeFile(".openat2-probe", "", { exclusive: true });
    await root.unlink(".openat2-probe");
  } catch {
    t.skip("the Linux kernel does not provide usable openat2 syscalls");
    return;
  }

  await root.mkdir("nested/deeper");
  await root.writeFile("nested/deeper/source.txt", "anchored content", { mode: 0o600 });
  assert.equal(await root.readText("nested/deeper/source.txt"), "anchored content");
  assert.equal(await root.stat("nested/deeper/source.txt").then((info) => info.size), 16);
  await root.copyFrom(root, "nested/deeper/source.txt", "nested/copy.txt");
  assert.equal(await root.readText("nested/copy.txt"), "anchored content");

  await assert.rejects(root.readText("../../outside/secret.txt"));
  await assert.rejects(root.writeFile("../../outside/escaped.txt", "no"));
  assert.equal(root.relativePath("../../outside/secret.txt"), null);

  await writeFile(join(outsidePath, "secret.txt"), "secret");
  await symlink(outsidePath, join(rootPath, "escape"), "dir");
  await assert.rejects(root.readText("escape/secret.txt"));
  await assert.rejects(root.writeFile("escape/created.txt", "no"));
  await assert.rejects(readFile(join(outsidePath, "created.txt")));

  const swapPath = join(rootPath, "swap");
  await mkdir(swapPath);
  const swapSymlink = (async () => {
    for (let index = 0; index < 100; index += 1) {
      await rm(swapPath, { recursive: true, force: true }).catch(() => undefined);
      await symlink(outsidePath, swapPath, "dir").catch(() => undefined);
      await rm(swapPath, { recursive: true, force: true }).catch(() => undefined);
      await mkdir(swapPath).catch(() => undefined);
    }
  })();
  const racingWrites = Promise.all(Array.from({ length: 4 }, async () => {
    for (let index = 0; index < 100; index += 1) {
      await root.writeFile("swap/escape.txt", "must stay inside").catch(() => undefined);
    }
  }));
  await Promise.all([swapSymlink, racingWrites]);
  await assert.rejects(readFile(join(outsidePath, "escape.txt")));

  await root.writeFile("nested/exclusive.txt", "first", { exclusive: true });
  await assert.rejects(root.writeFile("nested/exclusive.txt", "second", { exclusive: true }));
  assert.equal(await root.readText("nested/exclusive.txt"), "first");

  await root.unlink("nested/copy.txt");
  await assert.rejects(root.readText("nested/copy.txt"));

  await root.writeFile("nested/rename-source.txt", "renamed");
  await root.rename("nested/rename-source.txt", "nested/rename-target.txt");
  assert.equal(await root.readText("nested/rename-target.txt"), "renamed");
  await root.mkdir("cleanup/subdir");
  await root.writeFile("cleanup/subdir/file.txt", "remove me");
  await root.rm("cleanup");
  await assert.rejects(root.readText("cleanup/subdir/file.txt"));
});
