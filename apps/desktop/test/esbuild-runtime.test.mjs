import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { configurePackagedEsbuildBinary, configurePackagedWebDirectory } from "../src/esbuild-runtime.mjs";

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

test("configures the unpacked web bundle for handle-based filesystem access", async (t) => {
  const resourcesPath = await mkdtemp(join(tmpdir(), "opencrew-web-runtime-"));
  t.after(() => rm(resourcesPath, { recursive: true, force: true }));

  const webDirectory = join(resourcesPath, "app.asar.unpacked", "apps", "web", "dist");
  await mkdir(webDirectory, { recursive: true });
  await writeFile(join(webDirectory, "index.html"), "<html></html>");

  const env = {};
  assert.equal(configurePackagedWebDirectory(resourcesPath, { env }), webDirectory);
  assert.equal(env.OPENCREW_WEB_DIR, webDirectory);
});

test("preserves an explicit packaged web directory", () => {
  const env = { OPENCREW_WEB_DIR: "custom-web-directory" };
  assert.equal(configurePackagedWebDirectory("/unused", { env }), undefined);
  assert.equal(env.OPENCREW_WEB_DIR, "custom-web-directory");
});
