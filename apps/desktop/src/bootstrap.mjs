import { configurePackagedEsbuildBinary, configurePackagedWebDirectory } from "./esbuild-runtime.mjs";

// Configure resources that the runtime accesses outside Electron's ASAR-aware fs wrappers.
const resourcesPath = process.resourcesPath;
configurePackagedEsbuildBinary(resourcesPath);
configurePackagedWebDirectory(resourcesPath);

// Dynamic import ensures the executable path is set before tsx loads esbuild.
const { register } = await import("tsx/esm/api");

// Electron executes this small ESM entrypoint; register tsx before loading the shared
// TypeScript main process and workspace packages.
register();
await import("./main.ts");
