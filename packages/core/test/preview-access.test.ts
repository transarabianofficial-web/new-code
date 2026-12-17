import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import WebSocket from "ws";
import { dataPaths } from "../src/paths";
import { browserToken } from "../src/browser/token";
import { startServer } from "../../../apps/server/src/server";

test("preview password guards HTTP and websocket connections", async () => {
  const dir = await mkdtemp(join(tmpdir(), "preview-gate-"));
  const oldDir = process.env.OPENCREW_DATA_DIR, oldPassword = process.env.OPENCREW_PREVIEW_PASSWORD_FILE, oldPause = process.env.OPENCREW_PAUSE_AUTOMATIONS;
  const oldRoot = dataPaths().root; const secret = "a".repeat(64); const file = join(dir, "access");
  await writeFile(file, secret, { mode: 0o600 });
  process.env.OPENCREW_DATA_DIR = dir; dataPaths(dir); process.env.OPENCREW_PREVIEW_PASSWORD_FILE = file; process.env.OPENCREW_PAUSE_AUTOMATIONS = "1";
  const server = await startServer({ port: 0, host: "127.0.0.1" });
  try {
    const url = `http://127.0.0.1:${server.port}/api/health`;
    assert.equal((await fetch(url)).status, 401);
    assert.equal((await fetch(url, { headers: { authorization: `Basic ${Buffer.from("preview:wrong").toString("base64")}` } })).status, 401);
    const auth = `Basic ${Buffer.from(`preview:${secret}`).toString("base64")}`;
    assert.equal((await fetch(url, { headers: { authorization: auth } })).status, 200);
    const token = await browserToken();
    const bearer = `Bearer ${token}`;
    assert.equal((await fetch(`http://127.0.0.1:${server.port}/api/snapshot`, { headers: { authorization: bearer } })).status, 401);
    assert.notEqual((await fetch(`http://127.0.0.1:${server.port}/api/browser/status`, { headers: { authorization: bearer } })).status, 401);
    const bearerWs = await new Promise<number>((resolve, reject) => { const ws = new WebSocket(`ws://127.0.0.1:${server.port}/ws`, { headers: { authorization: bearer } }); ws.on("unexpected-response", (_req, res) => resolve(res.statusCode ?? 0)); ws.on("open", () => reject(new Error("bearer websocket accepted"))); ws.on("error", reject); });
    assert.equal(bearerWs, 401);
    const code = await new Promise<number>((resolve, reject) => { const ws = new WebSocket(`ws://127.0.0.1:${server.port}/ws`); ws.on("unexpected-response", (_req, res) => resolve(res.statusCode ?? 0)); ws.on("open", () => reject(new Error("unauthenticated websocket accepted"))); ws.on("error", reject); });
    assert.equal(code, 401);
    await new Promise<void>((resolve, reject) => { const ws = new WebSocket(`ws://127.0.0.1:${server.port}/ws`, { headers: { authorization: auth, origin: `http://127.0.0.1:${server.port}` } }); ws.on("open", () => { ws.close(); resolve(); }); ws.on("error", reject); });
  } finally {
    await server.close();
    if (oldDir === undefined) delete process.env.OPENCREW_DATA_DIR; else process.env.OPENCREW_DATA_DIR = oldDir;
    if (oldPassword === undefined) delete process.env.OPENCREW_PREVIEW_PASSWORD_FILE; else process.env.OPENCREW_PREVIEW_PASSWORD_FILE = oldPassword;
    if (oldPause === undefined) delete process.env.OPENCREW_PAUSE_AUTOMATIONS; else process.env.OPENCREW_PAUSE_AUTOMATIONS = oldPause;
    dataPaths(oldRoot); await rm(dir, { recursive: true, force: true });
  }
});
