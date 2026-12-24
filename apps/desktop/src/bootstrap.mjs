import { register } from "tsx/esm/api";

// Electron executes this small ESM entrypoint; register tsx before loading the shared
// TypeScript main process and workspace packages.
register();
await import("./main.ts");
