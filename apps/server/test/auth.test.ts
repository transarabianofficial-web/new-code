import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import test from "node:test";
import { tmpdir } from "node:os";
import { request as httpRequest } from "node:http";
import { join } from "node:path";
import WebSocket from "ws";
import { issueAuthSession, isValidAuthSession, parseAllowedHostnames, tokenMatches } from "../src/auth";
import { startServer } from "../src/server";

const TOKEN = "opencrew-test-auth-token-".padEnd(64, "x");

function requestWithCustomHost(
  port: number,
  path: string,
  headers: Record<string, string>,
  body = "",
  method = "POST",
): Promise<{ statusCode: number; headers: import("node:http").IncomingHttpHeaders }> {
  return new Promise((resolve, reject) => {
    const request = httpRequest({ hostname: "127.0.0.1", port, path, method, headers }, (response) => {
      response.resume();
      response.once("end", () => resolve({ statusCode: response.statusCode ?? 0, headers: response.headers }));
    });
    request.once("error", reject);
    request.end(body);
  });
}

test("auth sessions are signed, expiring, and compared without accepting tampering", () => {
  const now = 1_800_000_000_000;
  const session = issueAuthSession(TOKEN, now);
  assert.equal(isValidAuthSession(session, TOKEN, now), true);
  assert.equal(isValidAuthSession(session, "a different secret with enough bytes", now), false);
  assert.equal(isValidAuthSession(session, TOKEN, now + 13 * 60 * 60 * 1000), false);
  assert.equal(isValidAuthSession(`${session.slice(0, -1)}x`, TOKEN, now), false);
  assert.equal(tokenMatches(TOKEN, TOKEN), true);
  assert.equal(tokenMatches("short", TOKEN), false);
});

test("external server requires an access token and authenticates HTTP and WebSocket sessions", async () => {
  const directory = await mkdtemp(join(tmpdir(), "opencrew-auth-server-"));
  const environment = {
    dataDir: process.env.OPENCREW_DATA_DIR,
    token: process.env.OPENCREW_AUTH_TOKEN,
    allowedHosts: process.env.OPENCREW_ALLOWED_HOSTS,
    trustProxy: process.env.OPENCREW_AUTH_TRUST_PROXY,
    allowHttp: process.env.OPENCREW_AUTH_ALLOW_HTTP_LOOPBACK,
  };
  process.env.OPENCREW_DATA_DIR = directory;
  process.env.OPENCREW_AUTH_TOKEN = TOKEN;
  process.env.OPENCREW_ALLOWED_HOSTS = "127.0.0.1,localhost,crew.example.test";
  process.env.OPENCREW_AUTH_TRUST_PROXY = "true";
  process.env.OPENCREW_AUTH_ALLOW_HTTP_LOOPBACK = "false";

  let server: Awaited<ReturnType<typeof startServer>> | undefined;
  let authenticatedSocket: WebSocket | undefined;
  let authenticatedCopilotSocket: WebSocket | undefined;
  try {
    server = await startServer({ host: "0.0.0.0", port: 0 });
    const base = `http://127.0.0.1:${server.port}`;
    const localAuthority = `127.0.0.1:${server.port}`;
    const localHeaders = {
      host: localAuthority,
      origin: base,
      "sec-fetch-site": "same-origin",
    };

    const status = await fetch(`${base}/api/auth/status`, { headers: localHeaders });
    assert.equal(status.status, 200);
    assert.deepEqual(await status.json(), { required: true, authenticated: false, sessionTtlSeconds: 43_200 });

    const protectedResponse = await fetch(`${base}/api/health`, { headers: localHeaders });
    assert.equal(protectedResponse.status, 401);
    assert.equal(protectedResponse.headers.get("x-frame-options"), "SAMEORIGIN");
    assert.match(protectedResponse.headers.get("content-security-policy") ?? "", /frame-ancestors 'self'/);

    const previewAuthority = `5173-sandbox.e2b.app:${server.port}`;
    const previewHeaders = {
      host: previewAuthority,
      origin: `https://${previewAuthority}`,
      "sec-fetch-site": "same-origin",
    };
    const previewStatus = await requestWithCustomHost(server.port, "/api/auth/status", previewHeaders, "", "GET");
    assert.equal(previewStatus.statusCode, 200);
    assert.equal(previewStatus.headers["x-frame-options"], undefined);
    assert.match(String(previewStatus.headers["content-security-policy"] ?? ""), /https:\/\/arena\.ai/);
    assert.match(String(previewStatus.headers["content-security-policy"] ?? ""), /https:\/\/\*\.arena\.ai/);

    const remoteAuthority = `crew.example.test:${server.port}`;
    const insecureRemoteLogin = await requestWithCustomHost(server.port, "/api/auth/login", {
      host: remoteAuthority,
      origin: `http://${remoteAuthority}`,
      "content-type": "application/json",
      "sec-fetch-site": "same-origin",
    }, JSON.stringify({ token: TOKEN }));
    assert.equal(insecureRemoteLogin.statusCode, 400, "remote token login is refused without HTTPS");

    const remoteOrigin = `https://${remoteAuthority}`;
    const secureRemoteLogin = await requestWithCustomHost(server.port, "/api/auth/login", {
      host: remoteAuthority,
      origin: remoteOrigin,
      "x-forwarded-proto": "https",
      "content-type": "application/json",
      "sec-fetch-site": "same-origin",
    }, JSON.stringify({ token: TOKEN }));
    assert.equal(secureRemoteLogin.statusCode, 200);
    const remoteSetCookie = String(secureRemoteLogin.headers["set-cookie"] ?? "");
    assert.match(remoteSetCookie, /; SameSite=None/i);
    assert.match(remoteSetCookie, /; Secure/i);
    assert.match(remoteSetCookie, /; Partitioned/i);
    const remoteSessionCookie = remoteSetCookie.split(";", 1)[0]!;
    const remoteAuthorizedResponse = await requestWithCustomHost(server.port, "/api/health", {
      host: remoteAuthority,
      origin: remoteOrigin,
      "x-forwarded-proto": "https",
      cookie: remoteSessionCookie,
    }, "", "GET");
    assert.equal(remoteAuthorizedResponse.statusCode, 200);

    const invalidLogin = await fetch(`${base}/api/auth/login`, {
      method: "POST",
      headers: { ...localHeaders, "content-type": "application/json" },
      body: JSON.stringify({ token: "wrong" }),
    });
    assert.equal(invalidLogin.status, 401);

    const login = await fetch(`${base}/api/auth/login`, {
      method: "POST",
      headers: { ...localHeaders, "content-type": "application/json" },
      body: JSON.stringify({ token: TOKEN }),
    });
    assert.equal(login.status, 200);
    const setCookie = login.headers.get("set-cookie") ?? "";
    assert.match(setCookie, /HttpOnly/i);
    assert.match(setCookie, /SameSite=Strict/i);
    const sessionCookie = setCookie.split(";", 1)[0]!;
    assert.match(sessionCookie, /^opencrew_session=/);

    const authorizedResponse = await fetch(`${base}/api/health`, {
      headers: { ...localHeaders, cookie: sessionCookie },
    });
    assert.equal(authorizedResponse.status, 200);

    const wsUrl = `ws://127.0.0.1:${server.port}/ws`;
    const unauthorizedStatus = await new Promise<number>((resolve, reject) => {
      const socket = new WebSocket(wsUrl, { headers: { origin: base } });
      const timer = setTimeout(() => {
        socket.terminate();
        reject(new Error("unauthenticated WebSocket upgrade did not finish"));
      }, 3_000);
      socket.once("unexpected-response", (_request, response) => {
        clearTimeout(timer);
        resolve(response.statusCode ?? 0);
        socket.terminate();
      });
      socket.once("open", () => {
        clearTimeout(timer);
        socket.close();
        reject(new Error("unauthenticated WebSocket upgrade unexpectedly succeeded"));
      });
      socket.once("error", (error) => {
        clearTimeout(timer);
        reject(error);
      });
    });
    assert.equal(unauthorizedStatus, 401);

    authenticatedSocket = new WebSocket(wsUrl, {
      headers: { origin: base, cookie: sessionCookie },
    });
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("authenticated WebSocket did not connect")), 3_000);
      authenticatedSocket!.once("open", () => {
        clearTimeout(timer);
        resolve();
      });
      authenticatedSocket!.once("error", (error) => {
        clearTimeout(timer);
        reject(error);
      });
    });
    assert.equal(authenticatedSocket.readyState, WebSocket.OPEN);

    const copilotUrl = `ws://127.0.0.1:${server.port}/api/copilot/live`;
    const unauthorizedCopilotStatus = await new Promise<number>((resolve, reject) => {
      const socket = new WebSocket(copilotUrl, {
        headers: { origin: base, "sec-fetch-site": "same-origin" },
      });
      const timer = setTimeout(() => {
        socket.terminate();
        reject(new Error("unauthenticated Copilot WebSocket upgrade did not finish"));
      }, 3_000);
      socket.once("unexpected-response", (_request, response) => {
        clearTimeout(timer);
        resolve(response.statusCode ?? 0);
        socket.terminate();
      });
      socket.once("open", () => {
        clearTimeout(timer);
        socket.close();
        reject(new Error("unauthenticated Copilot WebSocket upgrade unexpectedly succeeded"));
      });
      socket.once("error", (error) => {
        clearTimeout(timer);
        reject(error);
      });
    });
    assert.equal(unauthorizedCopilotStatus, 401);

    authenticatedCopilotSocket = new WebSocket(copilotUrl, {
      // Embedded browser WebSocket clients can omit Sec-Fetch-Site; exact Origin/Host
      // validation remains mandatory and authenticated sessions are still required.
      headers: { origin: base, cookie: sessionCookie },
    });
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("authenticated Copilot WebSocket did not connect")), 3_000);
      authenticatedCopilotSocket!.once("open", () => {
        clearTimeout(timer);
        resolve();
      });
      authenticatedCopilotSocket!.once("error", (error) => {
        clearTimeout(timer);
        reject(error);
      });
    });
    assert.equal(authenticatedCopilotSocket.readyState, WebSocket.OPEN);

    const logout = await fetch(`${base}/api/auth/logout`, {
      method: "POST",
      headers: { ...localHeaders, cookie: sessionCookie },
    });
    assert.equal(logout.status, 200);
    assert.match(logout.headers.get("set-cookie") ?? "", /Max-Age=0/i);
    const loggedOutStatus = await fetch(`${base}/api/auth/status`, { headers: localHeaders });
    assert.deepEqual(await loggedOutStatus.json(), { required: true, authenticated: false, sessionTtlSeconds: 43_200 });
    const loggedOutAccess = await fetch(`${base}/api/health`, { headers: localHeaders });
    assert.equal(loggedOutAccess.status, 401);
  } finally {
    authenticatedSocket?.close();
    authenticatedCopilotSocket?.close();
    await server?.close();
    if (environment.dataDir === undefined) delete process.env.OPENCREW_DATA_DIR;
    else process.env.OPENCREW_DATA_DIR = environment.dataDir;
    if (environment.token === undefined) delete process.env.OPENCREW_AUTH_TOKEN;
    else process.env.OPENCREW_AUTH_TOKEN = environment.token;
    if (environment.allowedHosts === undefined) delete process.env.OPENCREW_ALLOWED_HOSTS;
    else process.env.OPENCREW_ALLOWED_HOSTS = environment.allowedHosts;
    if (environment.trustProxy === undefined) delete process.env.OPENCREW_AUTH_TRUST_PROXY;
    else process.env.OPENCREW_AUTH_TRUST_PROXY = environment.trustProxy;
    if (environment.allowHttp === undefined) delete process.env.OPENCREW_AUTH_ALLOW_HTTP_LOOPBACK;
    else process.env.OPENCREW_AUTH_ALLOW_HTTP_LOOPBACK = environment.allowHttp;
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 150));
    await rm(directory, { recursive: true, force: true });
  }
});

test("external host allowlist rejects wildcard entries", () => {
  assert.throws(() => parseAllowedHostnames("*.example.test"), /Invalid OPENCREW_ALLOWED_HOSTS/);
  assert.deepEqual([...parseAllowedHostnames("crew.example.test, 192.0.2.7")], ["crew.example.test", "192.0.2.7"]);
});
