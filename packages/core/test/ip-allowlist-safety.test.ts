import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import WebSocket from "ws";
import { dataPaths } from "../src/paths";
import { isIpAllowedByCidrs } from "../src/security-identity";
import { startServer } from "../../../apps/server/src/server";

test("CIDR matcher rejects malformed ranges and checks IPv6 bits, not text prefixes", () => {
  for (const ranges of [[], [""], ["0.0.0.0/-1"], ["0.0.0.0/0.5"], ["0.0.0.0/33"], ["::/129"], ["::/-1"]]) assert.equal(isIpAllowedByCidrs("203.0.113.9", ranges), false, String(ranges));
  assert.equal(isIpAllowedByCidrs("", ["0.0.0.0/0"]), false);
  assert.equal(isIpAllowedByCidrs("2001:db8:1234:5678::1", ["2001:db8:1234:5678::/64"]), true);
  assert.equal(isIpAllowedByCidrs("2001:db8:1234:5679::1", ["2001:db8:1234:5678::/64"]), false);
  assert.equal(isIpAllowedByCidrs("2001:db8:1::2", ["2001:db8::/32"]), true);
  assert.equal(isIpAllowedByCidrs("2001:db80::1", ["2001:db8::/32"]), false);
  assert.equal(isIpAllowedByCidrs("2001:0db8:0:0::1", ["2001:db8::1/128"]), true);
  assert.equal(isIpAllowedByCidrs("::ffff:127.0.0.1", ["127.0.0.0/8"]), true);
  assert.equal(isIpAllowedByCidrs("127.0.0.1", ["0.0.0.0/0"]), true);
  assert.equal(isIpAllowedByCidrs("::1", ["::/0"]), true);
});

test("forged forwarded addresses cannot bypass direct-peer allowlist for HTTP or WebSocket", async () => {
  const dir = await mkdtemp(join(tmpdir(), "allowlist-peer-"));
  const prev = process.env.OPENCREW_DATA_DIR, prevPause = process.env.OPENCREW_PAUSE_AUTOMATIONS, prevRoot = dataPaths().root;
  process.env.OPENCREW_DATA_DIR = dir; process.env.OPENCREW_PAUSE_AUTOMATIONS = "1"; dataPaths(dir);
  const server = await startServer({ port: 0, host: "127.0.0.1" });
  try {
    server.store.updateSecurityConfig({ ipAllowlist: { enabled: true, cidrs: ["203.0.113.7/32"] } });
    const base = `http://127.0.0.1:${server.port}`;
    assert.equal((await fetch(`${base}/api/health`, { headers: { "x-forwarded-for": "203.0.113.7" } })).status, 403);
    const status = await new Promise<number>((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${server.port}/ws`, { headers: { "x-forwarded-for": "203.0.113.7" } });
      ws.once("unexpected-response", (_req, res) => resolve(res.statusCode ?? 0)); ws.once("open", () => { ws.close(); reject(new Error("forged address was accepted")); }); ws.once("error", reject);
    });
    assert.equal(status, 403);
    server.store.updateSecurityConfig({ ipAllowlist: { enabled: true, cidrs: ["127.0.0.0/8"] } });
    assert.equal((await fetch(`${base}/api/health`, { headers: { "x-forwarded-for": "203.0.113.7" } })).status, 200);
    server.store.updateSecurityConfig({ ipAllowlist: { enabled: true, cidrs: [] } });
    assert.equal((await fetch(`${base}/api/health`)).status, 403);
  } finally {
    await server.close();
    if (prev === undefined) delete process.env.OPENCREW_DATA_DIR; else process.env.OPENCREW_DATA_DIR = prev;
    if (prevPause === undefined) delete process.env.OPENCREW_PAUSE_AUTOMATIONS; else process.env.OPENCREW_PAUSE_AUTOMATIONS = prevPause;
    dataPaths(prevRoot); await rm(dir, { recursive: true, force: true });
  }
});
