#!/usr/bin/env node
import { resolve } from "node:path";
import { existsSync } from "node:fs";
import { loadLocalEnvironment } from "./env";

await loadLocalEnvironment();
const { startServer } = await import("./server");
const { dataPaths } = await import("@opencrew/core");

const port = Number(process.env.OPENCREW_PORT ?? process.argv.find((a) => a.startsWith("--port="))?.split("=")[1] ?? 0) || undefined;
const host = process.env.OPENCREW_HOST ?? "127.0.0.1";
const staticDir = process.env.OPENCREW_WEB_DIR ?? resolve(import.meta.dirname, "../../web/dist");
const serveStatic = existsSync(staticDir) ? staticDir : undefined;

const server = await startServer({ port, host, staticDir: serveStatic });
const paths = dataPaths();
console.log(`\n  OpenCrew server v0.1.0`);
console.log(`  Local:   http://127.0.0.1:${server.port}`);
console.log(`  Data:    ${paths.root}`);
console.log(`  Web UI:  ${serveStatic ? "serving apps/web/dist" : "not built (run npm run build)"}`);
console.log(`  WS:      ws://127.0.0.1:${server.port}/ws\n`);

const shutdown = async () => {
  console.log("\nShutting down...");
  await server.close();
  process.exit(0);
};
process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());