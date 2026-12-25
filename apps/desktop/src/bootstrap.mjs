import { configurePackagedEsbuildBinary } from "./esbuild-runtime.mjs";

// Set the unpacked esbuild executable before importing tsx; imports are evaluated before the
// current module body and tsx starts its esbuild service while registering the TypeScript loader.
configurePackagedEsbuildBinary(process.resourcesPath);
const { register } = await import("tsx/esm/api");

// Electron executes this small ESM entrypoint; register tsx before loading the shared
// TypeScript main process and workspace packages.
register();
await import("./main.ts");
