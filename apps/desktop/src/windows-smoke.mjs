import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { register } from "tsx/esm/api";

register();
const { raceSafeFilesystemAvailable, secureRoot } = await import("@opencrew/core");
const temporaryDirectory = await mkdtemp(join(tmpdir(), "opencrew-packaged-win32-"));
const rootPath = join(temporaryDirectory, "root");
const outsidePath = join(temporaryDirectory, "outside");

try {
  await mkdir(rootPath);
  await mkdir(outsidePath);
  const root = secureRoot(rootPath);
  assert.equal(raceSafeFilesystemAvailable(rootPath), true);
  await root.mkdir("nested/deeper");
  await root.writeFile("nested/deeper/file.txt", "Windows secure filesystem OK", { exclusive: true });
  assert.equal(await root.readText("nested/deeper/file.txt"), "Windows secure filesystem OK");

  await writeFile(join(outsidePath, "private.txt"), "outside data");
  await symlink(outsidePath, join(rootPath, "escape"), "junction");
  await assert.rejects(root.readText("escape/private.txt"));
  await assert.rejects(root.stat("escape"));
  await assert.rejects(root.writeFile("escape/should-not-exist.txt", "blocked"));
  assert.equal((await root.readDirectory(".")).some((entry) => entry.name === "escape"), false);
  await root.rm("escape");
  assert.equal(await readFile(join(outsidePath, "private.txt"), "utf8"), "outside data");

  await root.rename("nested/deeper/file.txt", "nested/deeper/renamed.txt");
  assert.equal(await root.readText("nested/deeper/renamed.txt"), "Windows secure filesystem OK");
  await root.rm("nested");
  assert.equal((await root.readDirectory(".")).length, 0);
  console.log("Packaged Windows secure filesystem smoke test passed");
} catch (error) {
  console.error("Windows secure filesystem smoke test failed:", error);
  throw error;
} finally {
  await rm(temporaryDirectory, { recursive: true, force: true }).catch((error) => {
    console.error("Windows secure filesystem smoke cleanup failed:", error);
  });
}
