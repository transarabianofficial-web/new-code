import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const stageRoot = join(repositoryRoot, ".artifacts", "windows", "app");
const rootPackage = JSON.parse(await readFile(join(repositoryRoot, "package.json"), "utf8"));
const desktopPackage = JSON.parse(await readFile(join(repositoryRoot, "apps", "desktop", "package.json"), "utf8"));

const copyTree = async (source, destination) => {
  await mkdir(dirname(destination), { recursive: true });
  await cp(join(repositoryRoot, source), destination, { recursive: true });
};
const copyFile = async (source, destination) => {
  await mkdir(dirname(destination), { recursive: true });
  await cp(join(repositoryRoot, source), destination);
};

await rm(stageRoot, { recursive: true, force: true });
await mkdir(stageRoot, { recursive: true });

// Keep the same relative layout expected by the Electron entrypoint, local server,
// package resource URLs, and Browser MCP bridge lookup.
for (const [source, destination] of [
  ["apps/desktop/src", "apps/desktop/src"],
  ["apps/server/src", "apps/server/src"],
  ["apps/web/dist", "apps/web/dist"],
  ["packages/contracts/src", "packages/contracts/src"],
  ["packages/core/src", "packages/core/src"],
  ["packages/core/resources", "packages/core/resources"],
]) {
  await copyTree(source, join(stageRoot, destination));
}
for (const [source, destination] of [
  ["apps/server/package.json", "apps/server/package.json"],
  ["packages/contracts/package.json", "packages/contracts/package.json"],
  ["packages/core/package.json", "packages/core/package.json"],
  ["apps/desktop/package.json", "apps/desktop/package.json"],
  ["apps/desktop/build/icon.ico", "apps/desktop/build/icon.ico"],
]) {
  await copyFile(source, join(stageRoot, destination));
}

const appManifest = {
  name: "opencrew-desktop",
  version: rootPackage.version,
  private: true,
  type: "module",
  main: "apps/desktop/src/bootstrap.mjs",
  description: rootPackage.description,
  license: rootPackage.license,
  dependencies: {
    "@opencrew/contracts": "file:packages/contracts",
    "@opencrew/core": "file:packages/core",
    "@opencrew/server": "file:apps/server",
    tsx: desktopPackage.devDependencies.tsx,
  },
  devDependencies: {
    electron: "45.6.0",
  },
};
await writeFile(join(stageRoot, "package.json"), `${JSON.stringify(appManifest, null, 2)}\n`);
console.log(`Staged Windows app in ${stageRoot}`);
