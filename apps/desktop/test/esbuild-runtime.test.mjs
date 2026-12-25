import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { configurePackagedEsbuildBinary } from "../src/esbuild-runtime.mjs";

test("configures the unpacked Windows esbuild executable before tsx starts", async (t) => {
  const resourcesPath = await mkdtemp(join(tmpdir(), "opencrew-esbuild-runtime-"));
  t.after(() => rm(resourcesPath, { recursive: true, force: true }));

  const binaryPath = join(
    resourcesPath,
    "app.asar.unpacked",
    "node_modules",
    "@esbuild",
    "win32-x64",
    "esbuild.exe",
  );
  await mkdir(dirname(binaryPath), { recursive: true });
  await writeFile(binaryPath, "test binary");

  const env = {};
  assert.equal(
    configurePackagedEsbuildBinary(resourcesPath, { platform: "win32", arch: "x64", env }),
    binaryPath,
  );
  assert.equal(env.ESBUILD_BINARY_PATH, binaryPath);
});

test("preserves an explicit esbuild binary override", () => {
  const env = { ESBUILD_BINARY_PATH: "custom-esbuild.exe" };
  assert.equal(configurePackagedEsbuildBinary("/unused", { platform: "win32", arch: "x64", env }), undefined);
  assert.equal(env.ESBUILD_BINARY_PATH, "custom-esbuild.exe");
});

test("does not set an esbuild path when no unpacked app binary exists", () => {
  const env = {};
  assert.equal(configurePackagedEsbuildBinary("/unused", { platform: "win32", arch: "x64", env }), undefined);
  assert.equal(env.ESBUILD_BINARY_PATH, undefined);
});
