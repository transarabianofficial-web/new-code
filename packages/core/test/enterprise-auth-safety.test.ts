import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defaultSecurityConfig } from "@opencrew/contracts";
import { dataPaths } from "../src/paths";
import { signEnterpriseToken, verifyEnterpriseToken } from "../src/security-identity";
import { startServer, dispatch } from "../../../apps/server/src/server";

const key = "test-only-signing-key-with-sufficient-length";
function token(payload: unknown, header: unknown = { alg: "HS256", typ: "JWT" }): string {
  const h = Buffer.from(JSON.stringify(header)).toString("base64url"), p = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${h}.${p}.${createHmac("sha256", key).update(`${h}.${p}`).digest("base64url")}`;
}
test("enterprise token validates header, expiry, subject, issuer and audience", () => {
  const config = defaultSecurityConfig().enterpriseAuth; config.oidcIssuerUrl = "https://issuer.example"; config.oidcAudience = "api";
  const good = { sub: "alice", role: "auditor", iss: config.oidcIssuerUrl, aud: config.oidcAudience, exp: Math.floor(Date.now()/1000)+3600 };
  assert.equal(verifyEnterpriseToken(token(good), config, key).valid, true);
  assert.equal(verifyEnterpriseToken(token({ ...good, aud: ["other", "api"] }), config, key).valid, true);
  for (const bad of [ { ...good, iss: undefined }, { ...good, aud: undefined }, { ...good, aud: { expected: "api" } }, { ...good, exp: undefined }, { ...good, exp: "9999999999" }, { ...good, exp: 0 }, { ...good, sub: "" }, { ...good, nbf: "later" }, null, [] ]) {
    assert.equal(verifyEnterpriseToken(token(bad), config, key).valid, false, JSON.stringify(bad));
  }
  assert.equal(verifyEnterpriseToken(token(good, { alg: "none" }), config, key).valid, false);
  assert.equal(verifyEnterpriseToken(token(good), config, "").valid, false);
  assert.equal(verifyEnterpriseToken(token(good).replace(/\.$/, "" ) + "=", config, key).valid, false);
});

test("signing secrets do not leak via security status, snapshot, update responses or events", async () => {
  const dir = await mkdtemp(join(tmpdir(), "security-auth-safety-"));
  const oldDir = process.env.OPENCREW_DATA_DIR, oldPause = process.env.OPENCREW_PAUSE_AUTOMATIONS, root = dataPaths().root;
  process.env.OPENCREW_DATA_DIR = dir; process.env.OPENCREW_PAUSE_AUTOMATIONS = "1"; dataPaths(dir);
  const server = await startServer({ port: 0, host: "127.0.0.1" });
  try {
    const cfg = { ...server.store.securityConfig.enterpriseAuth, enabled: true, jwtSecret: key, oidcIssuerUrl: "https://issuer.example", oidcAudience: "api" };
    let lastEvent: unknown; const unsubscribe = server.store.bus.subscribe(event => { if (event.type === "security.updated") lastEvent = event; });
    server.store.updateSecurityConfig({ enterpriseAuth: cfg });
    assert.equal(JSON.stringify(lastEvent).includes(key), false);
    assert.equal(JSON.stringify(server.store.snapshotBase()).includes(key), false);
    const auditor = signEnterpriseToken({ sub: "audit", role: "auditor", iss: cfg.oidcIssuerUrl, aud: cfg.oidcAudience }, key);
    const response = await fetch(`http://127.0.0.1:${server.port}/api/security/status`, { headers: { authorization: `Bearer ${auditor}` } });
    assert.equal(response.status, 200); assert.equal((await response.text()).includes(key), false);
    const deps = { store: server.store, runtime: server.runtime, workflows: server.workflows, teams: server.teams, accounts: server.accounts, rea: server.rea, browser: server.browser, vm: server.vm, startedAt: new Date().toISOString() };
    assert.equal(JSON.stringify(await dispatch({ type: "security.status" }, deps)).includes(key), false);
    const publicAuth = server.store.publicSecurityConfig().enterpriseAuth;
    assert.equal(publicAuth.jwtSecret, undefined);
    const update = await dispatch({ type: "security.updateConfig", patch: { enterpriseAuth: { ...publicAuth, providerName: "Updated" } } }, deps);
    assert.equal(JSON.stringify(update).includes(key), false); assert.equal(server.store.securityConfig.enterpriseAuth.jwtSecret, key);
    const kill = await dispatch({ type: "security.toggleKillSwitch", enabled: true }, deps);
    assert.equal(JSON.stringify(kill).includes(key), false);
    unsubscribe();
  } finally {
    await server.close(); if (oldDir === undefined) delete process.env.OPENCREW_DATA_DIR; else process.env.OPENCREW_DATA_DIR = oldDir;
    if (oldPause === undefined) delete process.env.OPENCREW_PAUSE_AUTOMATIONS; else process.env.OPENCREW_PAUSE_AUTOMATIONS = oldPause;
    dataPaths(root); await rm(dir, { recursive: true, force: true });
  }
});
