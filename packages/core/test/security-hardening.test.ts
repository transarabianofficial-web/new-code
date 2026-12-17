import assert from "node:assert/strict";
import http from "node:http";
import { afterEach, test } from "node:test";
import { mkdtemp, mkdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import WebSocket from "ws";
import { defaultSecurityConfig, type McpServer } from "@opencrew/contracts";
import { Store } from "../src/store.ts";
import { browserToken, deriveAgentControlToken } from "../src/browser/token.ts";
import { resolvePathInsideRoot, resolveRealPathInsideRoot, resolveRealPathInsideRootSync, isPrivateOrReservedIp } from "../src/path-safety.ts";
import { assertBrowserNavigationUrl, assertLoopbackControlPlaneUrl } from "../src/browser/security.ts";
import { normalizeUrl } from "../src/browser/cdp.ts";
import { validateSafeDiagnosticCommand } from "../src/ship-code-review.ts";
import { resolveOfficeTargetPath } from "../src/office-studio.ts";
import { publicDesktopEnvironmentSummary } from "../src/desktop-control.ts";
import { validateWorkflowSchedule } from "../src/workflows.ts";
import { mergeMaskedMcpServerUrl, publicMcpServerUrl } from "../src/providers/mcp-config.ts";
import { scanSkillOrMcpPackage } from "../src/security-scanner.ts";
import { safeBackdropHref, safeHexColor, safeHref } from "../../../apps/web/src/lib/format.ts";
import { resolveAvatarSrc } from "../../../apps/web/src/lib/avatar.ts";
import { Markdown } from "../../../apps/web/src/lib/markdown.tsx";
import { isAllowedRequestOrigin, startServer, type OpenCrewServer } from "../../../apps/server/src/server.ts";
import { dataPaths } from "../src/paths.ts";

const testStoreDirs = new Set<string>();
const testStores = new Set<Store>();

async function tempStorePaths(prefix = "opencrew-tools-"): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), prefix));
  testStoreDirs.add(dir);
  return dir;
}

function trackStore(store: Store): Store {
  testStores.add(store);
  return store;
}

async function withIsolatedServer<T>(run: (server: OpenCrewServer, dataDir: string) => Promise<T>): Promise<T> {
  const dataDir = await tempStorePaths("opencrew-security-server-");
  const oldDataDir = process.env.OPENCREW_DATA_DIR;
  const oldPause = process.env.OPENCREW_PAUSE_AUTOMATIONS;
  const oldPreviewPassword = process.env.OPENCREW_PREVIEW_PASSWORD_FILE;
  const oldRoot = dataPaths().root;
  process.env.OPENCREW_DATA_DIR = dataDir;
  process.env.OPENCREW_PAUSE_AUTOMATIONS = "1";
  delete process.env.OPENCREW_PREVIEW_PASSWORD_FILE;
  dataPaths(dataDir);
  let server: OpenCrewServer | undefined;
  try {
    server = await startServer({ port: 0, host: "127.0.0.1" });
    trackStore(server.store);
    return await run(server, dataDir);
  } finally {
    try {
      if (server) await server.close();
    } finally {
      if (oldDataDir === undefined) delete process.env.OPENCREW_DATA_DIR;
      else process.env.OPENCREW_DATA_DIR = oldDataDir;
      if (oldPause === undefined) delete process.env.OPENCREW_PAUSE_AUTOMATIONS;
      else process.env.OPENCREW_PAUSE_AUTOMATIONS = oldPause;
      if (oldPreviewPassword === undefined) delete process.env.OPENCREW_PREVIEW_PASSWORD_FILE;
      else process.env.OPENCREW_PREVIEW_PASSWORD_FILE = oldPreviewPassword;
      dataPaths(oldRoot);
    }
  }
}

afterEach(async () => {
  // Store writes are debounced for 120 ms. Let any scheduled flush enter the
  // per-Store write queue, then persist once more to drain it before removing
  // the temporary directory used by atomic rename.
  await new Promise<void>((resolve) => setTimeout(resolve, 150));
  for (const store of testStores) {
    await store.ready;
    await store.persist();
  }
  testStores.clear();
  for (const dir of testStoreDirs) await rm(dir, { recursive: true, force: true });
  testStoreDirs.clear();
});

test("legacy firewall configuration gains desktop-script approval without discarding custom policy state", async () => {
  const dir = await tempStorePaths("opencrew-security-policy-migration-");
  const file = join(dir, "store.json");
  const config = defaultSecurityConfig();
  const approvalRule = config.policies.find((policy) => policy.id === "pol_require_approval_sensitive")!;
  approvalRule.tools = approvalRule.tools.filter((tool) => tool !== "desktop_run_creative_script");
  const previousTools = [...approvalRule.tools];
  config.policies.push({
    id: "custom_policy",
    name: "Custom policy retained",
    enabled: true,
    tools: ["custom_tool"],
    agents: ["agent_custom"],
    action: "deny",
    priority: 120,
  });
  await writeFile(file, JSON.stringify({
    securityConfig: config,
    meta: { version: 1, createdAt: new Date(0).toISOString(), catalogRevision: 34 },
  }));

  const store = trackStore(new Store(file));
  await store.ready;
  const migrated = store.securityConfig.policies.find((policy) => policy.id === "pol_require_approval_sensitive");
  assert.ok(migrated);
  assert.deepEqual(migrated.tools, [...previousTools, "desktop_run_creative_script"]);
  assert.equal(migrated.enabled, true);
  assert.equal(store.securityConfig.policies.find((policy) => policy.id === "custom_policy")?.agents[0], "agent_custom");
  assert.equal(store.catalogRevision, 35, "security-policy migration is independent from the current catalog revision");
});

test("control-plane mutations require POST and scoped audit verification hides fleet counts", async () => {
  await withIsolatedServer(async (server, dataDir) => {
    const master = await browserToken(dataDir);
    const agent = server.store.agents[0]!;
    const baseUrl = `http://127.0.0.1:${server.port}`;
    const headers = { authorization: `Bearer ${master}`, "x-opencrew-agent-id": agent.id };

    for (const path of [
      "/api/security/firewall/evaluate", "/api/security/token/issue", "/api/security/redteam",
      "/api/security/config", "/api/security/killswitch",
      "/api/browser/open", "/api/browser/navigate", "/api/browser/evaluate", "/api/browser/humanControl",
      "/api/desktop/run-script", "/api/vm/reset", "/api/vm/writeFile", "/api/vm/snapshot/restore",
      "/api/sofa/session", "/api/sofa/capture-skill", "/api/sofa/config",
      "/api/openjev/probe", "/api/openjev/decide", "/api/openjev/config",
      "/api/craft/start", "/api/craft/svg-icon", "/api/approvals/create",
    ]) {
      const response = await fetch(`${baseUrl}${path}`, { headers });
      assert.equal(response.status, 405, `${path} must reject GET before executing a control action`);
      assert.equal(response.headers.get("allow"), "POST", `${path} must advertise its required method`);
    }
    const unauthenticatedSvgCraft = await fetch(`${baseUrl}/api/craft/svg-icon`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
    assert.equal(unauthenticatedSvgCraft.status, 401, "SVG generation requires a control principal");
    const invalidSvgSpec = await fetch(`${baseUrl}/api/craft/svg-icon`, {
      method: "POST",
      headers: { ...headers, "content-type": "application/json" },
      body: JSON.stringify({ spec: { id: "incomplete" } }),
    });
    assert.equal(invalidSvgSpec.status, 400, "custom SVG specs are structurally validated before generation");
    const svgAttack = await fetch(`${baseUrl}/api/craft/svg-icon`, {
      method: "POST",
      headers: { ...headers, "content-type": "application/json" },
      body: JSON.stringify({
        format: "svg",
        spec: {
          id: "security-test-icon",
          name: "Security test icon",
          category: "test",
          svg: { outline: { rawMarkup: '<a href="jav&#x61;script:alert(1)">click</a><path d="M0 0" onload="alert(1)"/>' } },
          motion: { ms: 500, outline: [{ parent: -1, ox: 12, oy: 12, channels: {} }] },
        },
      }),
    });
    assert.equal(svgAttack.status, 200);
    const sanitizedSvgAttack = await svgAttack.json() as { artifact: { svg: string; markup: string } };
    assert.doesNotMatch(`${sanitizedSvgAttack.artifact.svg}${sanitizedSvgAttack.artifact.markup}`, /(?:javascript:|onload=|\bhref=|alert\()/i);

    const logoColorAttack = await fetch(`${baseUrl}/api/craft/vector-logo`, {
      method: "POST",
      headers: { ...headers, "content-type": "application/json" },
      body: JSON.stringify({
        brandName: "Security test mark",
        primaryColor: '#4f46e5" onload="alert(1)',
        accentColor: '#06b6d4"/><script>alert(1)</script><stop offset="',
        darkBgColor: '#090d16"/><script>alert(1)</script><rect fill="',
        lightBgColor: '#ffffff" onload="alert(1)',
      }),
    });
    assert.equal(logoColorAttack.status, 200);
    const sanitizedLogo = await logoColorAttack.json() as {
      palette: Record<string, string>;
      variants: Record<string, string>;
    };
    assert.deepEqual(sanitizedLogo.palette, {
      primary: "#4f46e5", accent: "#06b6d4", darkBg: "#090d16", lightBg: "#ffffff",
    });
    for (const [variant, svg] of Object.entries(sanitizedLogo.variants)) {
      assert.doesNotMatch(svg, /<script|onload\s*=/i, `${variant} logo SVG must reject markup injection`);
    }

    const invalidDesktopEnvironmentMethod = await fetch(`${baseUrl}/api/desktop/environment`, {
      method: "POST",
      headers: { ...headers, "content-type": "application/json" },
      body: "{}",
    });
    assert.equal(invalidDesktopEnvironmentMethod.status, 405);
    assert.equal(invalidDesktopEnvironmentMethod.headers.get("allow"), "GET");

    for (const path of [
      "/api/security/status", "/api/security/audit/verify", "/api/browser/status", "/api/desktop/environment", "/api/vm/list",
      "/api/sofa/status", "/api/openjev/status", "/api/craft/list", "/api/approvals/list",
    ]) {
      const response = await fetch(`${baseUrl}${path}`, { headers });
      assert.equal(response.status, 200, `${path} remains readable with GET`);
    }

    for (const [agentId, action] of [[agent.id, "own"], ["agent_other", "other"]] as const) {
      server.store.firewall.appendAudit({
        agentId,
        category: "auth",
        action,
        resource: agentId,
        verdict: "allow",
        reason: "test entry",
      });
    }
    const scopedToken = deriveAgentControlToken(master, agent.id);
    const scopedStatusResponse = await fetch(`${baseUrl}/api/security/status`, {
      headers: { authorization: `Bearer ${scopedToken}` },
    });
    assert.equal(scopedStatusResponse.status, 200);
    const scopedStatus = await scopedStatusResponse.json() as Record<string, unknown>;
    assert.equal("auditCount" in scopedStatus, false, "scoped security status must not expose fleet audit totals");
    assert.equal((await fetch(`${baseUrl}/api/security/audit/export`, {
      headers: { authorization: `Bearer ${scopedToken}` },
    })).status, 403, "scoped agents cannot export the fleet audit log");

    const scopedResponse = await fetch(`${baseUrl}/api/security/audit/verify`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${scopedToken}` },
      body: "{}",
    });
    assert.equal(scopedResponse.status, 200);
    const scopedVerification = await scopedResponse.json() as Record<string, unknown>;
    assert.deepEqual(scopedVerification, { valid: true }, "scoped verification must not reveal other agents' audit count or sequence details");

    const expectedAuditCount = server.store.securityAudit.length;
    const adminResponse = await fetch(`${baseUrl}/api/security/audit/verify`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${master}` },
      body: "{}",
    });
    const adminVerification = await adminResponse.json() as { checkedCount?: unknown };
    assert.equal(adminVerification.checkedCount, expectedAuditCount);
  });
});

test("path-safety blocks directory traversal, sibling prefixes, and symlink escapes", async () => {
  const dir = await tempStorePaths("opencrew-path-safety-");
  const root = join(dir, "workspace");
  const sibling = join(dir, "workspace-copy");
  const outside = join(dir, "outside");
  await Promise.all([mkdir(root), mkdir(sibling), mkdir(outside)]);
  await writeFile(join(outside, "secret.txt"), "outside");

  assert.equal(resolvePathInsideRoot(root, "reports/summary.md"), join(root, "reports", "summary.md"));
  assert.throws(() => resolvePathInsideRoot(root, "../workspace-copy/secret.txt"), /escapes workspace root/);
  assert.throws(() => resolvePathInsideRoot(root, "bad\0name"), /Invalid file path/);

  if (process.platform !== "win32") {
    await symlink(outside, join(root, "external"));
    await assert.rejects(resolveRealPathInsideRoot(root, "external/secret.txt"), /escapes workspace root/);
    await assert.rejects(resolveRealPathInsideRoot(root, "external/new.txt", { allowMissingLeaf: true }), /escapes workspace root/);
    assert.throws(() => resolveRealPathInsideRootSync(root, "external/secret.txt"), /escapes workspace root/);
    assert.throws(() => resolveRealPathInsideRootSync(root, "external/new.txt", { allowMissingLeaf: true }), /escapes workspace root/);
  }
  assert.equal(await resolveRealPathInsideRoot(root, "missing/report.md", { allowMissingLeaf: true }), join(root, "missing", "report.md"));
});

test("SSRF and browser normalizeUrl validators block private IPs, metadata endpoints, credentials, and dangerous schemes", () => {
  const blockedUrls = [
    "http://169.254.169.254/latest/meta-data/",
    "http://10.0.0.1/admin",
    "http://192.168.1.1/",
    "http://[::ffff:169.254.169.254]/",
    "http://metadata.google.internal/computeMetadata/v1/",
    "https://user:secret@example.com/",
    "file:///etc/passwd",
    "javascript:alert(1)",
    "chrome://settings",
    "https://example.com/\r\n",
  ];
  for (const target of blockedUrls) {
    assert.throws(() => assertBrowserNavigationUrl(target), `navigation guard must reject ${target}`);
    assert.throws(() => normalizeUrl(target), `URL normalizer must reject ${target}`);
  }
  assert.equal(isPrivateOrReservedIp("0:0:0:0:0:0:0:1"), true);
  assert.equal(isPrivateOrReservedIp("0:0:0:0:0:ffff:7f00:1"), true);
  assert.equal(normalizeUrl("example.com"), "https://example.com");
  assert.equal(normalizeUrl("about:blank"), "about:blank");
});

test("ship diagnostic command allowlist, Office confinement, desktop validation, and workflow ReDoS guards enforce bounds", async () => {
  assert.equal(validateSafeDiagnosticCommand("npm test").display, "npm test");
  assert.deepEqual(validateSafeDiagnosticCommand("git status --short").args, ["status", "--short"]);
  for (const command of [
    "bash -c id",
    "node -e process.exit(0)",
    "npm test; rm -rf /",
    "git push origin main",
  ]) {
    assert.throws(() => validateSafeDiagnosticCommand(command), /unsafe|disallowed|only permit/i, command);
  }

  const dir = await tempStorePaths("opencrew-office-confinement-");
  const workspace = join(dir, "workspace");
  const outside = join(dir, "outside");
  await Promise.all([mkdir(workspace), mkdir(outside)]);
  assert.equal(resolveOfficeTargetPath("reports/report.docx", { workspacePath: workspace }), join(workspace, "reports", "report.docx"));
  assert.throws(() => resolveOfficeTargetPath("../outside/report.docx", { workspacePath: workspace }), /outside workspace/);
  if (process.platform !== "win32") {
    await symlink(outside, join(workspace, "external"));
    assert.throws(() => resolveOfficeTargetPath("external/report.docx", { workspacePath: workspace }), /escapes workspace root/);
  }

  assert.equal(assertLoopbackControlPlaneUrl("http://127.0.0.1:4777/"), "http://127.0.0.1:4777");
  assert.throws(() => assertLoopbackControlPlaneUrl("https://control.example"), /loopback/);
  assert.equal(validateWorkflowSchedule("@every 15m"), null);
  assert.equal(validateWorkflowSchedule("09:00"), null);
  for (const schedule of ["@every 0m", "@every 1d", "* * * * *", "24:00", "09:60"]) {
    assert.ok(validateWorkflowSchedule(schedule), schedule);
  }

  const summary = publicDesktopEnvironmentSummary({
    platform: process.platform,
    arch: "x64",
    hostname: "private-hostname",
    guiTools: {
      applescript: false,
      powershell: false,
      xdotool: false,
      wmctrl: false,
      agentSUrl: "http://127.0.0.1:3210?token=private-bridge-token",
      uiTarsUrl: "http://127.0.0.1:3211?token=private-ui-token",
    },
    apps: [{
      id: "word",
      name: "Word",
      category: "office",
      installed: true,
      executablePath: "/private/apps/word",
      automationMode: "native-com-applescript",
    }],
  });
  const publicSummary = JSON.stringify(summary);
  for (const secret of ["private-hostname", "127.0.0.1:3210", "private-bridge-token", "/private/apps/word"]) {
    assert.equal(publicSummary.includes(secret), false, `public environment summary leaked ${secret}`);
  }
  assert.equal((summary.apps[0] as Record<string, unknown>).executablePath, undefined);
});

test("Store & Server mask wire secrets, preserve masked credentials, enforce origins, and sandbox uploads", async () => {
  const storeDir = await tempStorePaths("opencrew-mcp-wire-");
  const store = trackStore(new Store(join(storeDir, "store.json")));
  await store.ready;
  const rawUrl = "https://alice:db-password@mcp.example.test/api?api_key=query-private-token&scope=read";
  const publicUrl = publicMcpServerUrl(rawUrl)!;
  assert.equal(publicUrl.includes("db-password"), false);
  assert.equal(publicUrl.includes("query-private-token"), false);
  assert.equal(new URL(publicUrl).searchParams.get("api_key"), "[redacted]");
  const fragmentPublicUrl = publicMcpServerUrl("https://mcp.example.test/connect#/session?access_token=fragment-private-token&mode=sse")!;
  assert.equal(fragmentPublicUrl.includes("fragment-private-token"), false, "URL fragments must not expose embedded bearer tokens");
  const fragmentUrl = new URL(fragmentPublicUrl);
  assert.ok(fragmentUrl.hash.startsWith("#/session?"), "redaction preserves the fragment route");
  assert.equal(new URLSearchParams(fragmentUrl.hash.slice(fragmentUrl.hash.indexOf("?") + 1)).get("access_token"), "[redacted]");
  const editedMaskedUrl = publicUrl.replace("scope=read", "scope=write");
  const mergedUrl = mergeMaskedMcpServerUrl(editedMaskedUrl, rawUrl)!;
  assert.equal(new URL(mergedUrl).password, "db-password");
  assert.equal(new URL(mergedUrl).searchParams.get("api_key"), "query-private-token");
  assert.equal(new URL(mergedUrl).searchParams.get("scope"), "write");
  const otherHostMaskedUrl = editedMaskedUrl.replace("mcp.example.test", "other.example.test");
  const otherHostMergedUrl = mergeMaskedMcpServerUrl(otherHostMaskedUrl, rawUrl)!;
  assert.equal(otherHostMergedUrl.includes("db-password"), false, "masked credentials must not cross endpoint changes");
  assert.equal(otherHostMergedUrl.includes("query-private-token"), false);

  const remote: McpServer = {
    id: "mcp_remote_security_test",
    name: "Remote test MCP",
    transport: "http",
    args: [],
    url: rawUrl,
    headers: { Authorization: "Bearer header-private-token", "X-Trace": "safe-trace" },
    env: { ACCESS_TOKEN: "env-private-token", REGION: "test" },
    enabled: true,
  };
  store.upsertMcp(remote);
  store.addServer({
    name: "Credentialed remote connection",
    url: "https://operator:connection-private-password@server.example.test/path?api_token=connection-private-token",
    color: "#123456",
    local: false,
    connected: false,
  });
  const snapshotBaseWire = JSON.stringify(store.snapshotBase());
  for (const secret of ["connection-private-password", "connection-private-token"]) {
    assert.equal(snapshotBaseWire.includes(secret), false, `server snapshot leaked ${secret}`);
  }
  const snapshotServer = (store.snapshotBase().servers as Array<{ name: string; url: string }>).find((server) => server.name === "Credentialed remote connection")!;
  assert.equal(new URL(snapshotServer.url).searchParams.get("api_token"), "[redacted]");

  const publicRemote = store.publicMcpServer(remote);
  const wireJson = JSON.stringify(publicRemote);
  for (const secret of ["db-password", "query-private-token", "header-private-token", "env-private-token"]) {
    assert.equal(wireJson.includes(secret), false, `public MCP projection leaked ${secret}`);
  }
  assert.equal(publicRemote.headers?.["X-Trace"], "safe-trace");
  assert.equal(JSON.stringify(store.snapshotBase()).includes("header-private-token"), false);

  const master = "browser-control-master-secret";
  const scoped = "agent-control-scoped-secret";
  const localControl: McpServer = {
    id: "mcp_desktop_control",
    name: "Desktop control",
    transport: "stdio",
    command: "node",
    args: ["desktop-mcp.js"],
    headers: { Authorization: `Bearer ${master}` },
    env: { OPENCREW_BROWSER_TOKEN: master, OPENCREW_CONTROL_TOKEN_SCOPED: scoped, SAFE_VALUE: "retained" },
    enabled: true,
  };
  const savedLocal = store.upsertMcp(localControl);
  assert.equal(savedLocal.env.OPENCREW_BROWSER_TOKEN, "");
  assert.equal(savedLocal.env.OPENCREW_CONTROL_TOKEN_SCOPED, undefined);
  assert.deepEqual(savedLocal.headers, {});
  assert.equal(JSON.stringify(store.snapshotBase()).includes(master), false);
  assert.equal(JSON.stringify(store.snapshotBase()).includes(scoped), false);

  assert.equal(isAllowedRequestOrigin("http://127.0.0.1:4777", "127.0.0.1:4777"), true);
  assert.equal(isAllowedRequestOrigin("http://127.0.0.1:4778", "127.0.0.1:4777"), false, "cross-port origins are not same-origin");
  assert.equal(isAllowedRequestOrigin("http://localhost:4777", "127.0.0.1:4777"), false);
  assert.equal(isAllowedRequestOrigin("null", "127.0.0.1:4777"), false);

  await withIsolatedServer(async (server) => {
    const baseUrl = `http://127.0.0.1:${server.port}`;
    const hostileOrigin = await fetch(`${baseUrl}/api/upload`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://attacker.example" },
      body: JSON.stringify({ name: "blocked.txt", dataBase64: Buffer.from("blocked").toString("base64") }),
    });
    assert.equal(hostileOrigin.status, 403);

    const upRes = await fetch(`${baseUrl}/api/upload`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "../private-note.txt", mime: "text/plain", dataBase64: Buffer.from("private upload").toString("base64") }),
    });
    assert.equal(upRes.status, 200);
    assert.equal(upRes.headers.get("cache-control"), "no-store", "JSON API responses must not be cached");
    const upload = await upRes.json() as { url: string };
    const download = await fetch(new URL(upload.url, baseUrl));
    assert.equal(download.status, 200);
    assert.equal(download.headers.get("cache-control"), "private, max-age=86400");
    assert.doesNotMatch(download.headers.get("cache-control") ?? "", /public/i);
    assert.equal(await download.text(), "private upload");

    const desktopResponse = await fetch(`${baseUrl}/api/desktop-env`);
    assert.equal(desktopResponse.status, 200);
    assert.equal(desktopResponse.headers.get("cache-control"), "no-store");
    const desktop = await desktopResponse.json() as Record<string, unknown> & { guiTools: Record<string, unknown>; apps: Array<Record<string, unknown>> };
    assert.equal("hostname" in desktop, false);
    assert.equal("agentSUrl" in desktop.guiTools, false);
    assert.equal("uiTarsUrl" in desktop.guiTools, false);
    assert.ok(desktop.apps.every((app) => !("executablePath" in app)));

    server.store.addServer({
      name: "HTTP snapshot credential probe",
      url: "https://snapshot-user:snapshot-private-password@server.example.test/api?auth_token=snapshot-private-token",
      color: "#123456",
      local: false,
      connected: false,
    });
    const snapshot = await fetch(`${baseUrl}/api/snapshot`);
    assert.equal(snapshot.headers.get("cache-control"), "no-store");
    const snapshotPayload = await snapshot.json() as { servers: Array<{ name: string; url: string }> };
    const snapshotWire = JSON.stringify(snapshotPayload);
    assert.equal(snapshotWire.includes("snapshot-private-password"), false);
    assert.equal(snapshotWire.includes("snapshot-private-token"), false);
    const exported = await fetch(`${baseUrl}/api/export`);
    assert.equal(exported.status, 200);
    const exportWire = await exported.text();
    assert.equal(exportWire.includes("snapshot-private-password"), false);
    assert.equal(exportWire.includes("snapshot-private-token"), false);
  });
});

test("Web safeHref, pure JSX Markdown, and Sentinel OWASP scan block XSS vectors", () => {
  assert.equal(safeHref("javascript:alert(1)"), undefined);
  assert.equal(safeHref("data:text/html,<script>alert(1)</script>"), undefined);
  assert.equal(safeHref("data:image/svg+xml,%3Csvg%20onload%3Dalert(1)%3E"), undefined);
  assert.equal(safeHref("//attacker.example/path"), undefined);
  assert.equal(safeHref("/\\attacker.example/path"), undefined);
  assert.equal(safeHref("/\\\\attacker.example/path"), undefined);
  assert.equal(safeHref("/\t\\attacker.example/path"), undefined);
  assert.equal(safeHref("/api/files/report.pdf"), "/api/files/report.pdf");
  assert.equal(safeHref("https://example.com"), "https://example.com/");
  assert.equal(safeHref("https://trusted.example@attacker.example/path"), undefined, "embedded URL credentials are not rendered");
  assert.equal(safeBackdropHref("/api/uploads/att_0123456789abcdef_wallpaper.png"), "/api/uploads/att_0123456789abcdef_wallpaper.png");
  assert.equal(safeHexColor("#db2777", "#7c6cff"), "#db2777");
  for (const hostileColor of [
    "red, blue), url(https://attacker.example/pixel), linear-gradient(0deg, red",
    '#db2777); background-image: url("https://attacker.example/pixel")',
    "url(https://attacker.example/pixel)",
  ]) {
    assert.equal(safeHexColor(hostileColor, "#db2777"), "#db2777", `CSS color is rejected: ${hostileColor}`);
  }
  for (const hostileBackdrop of [
    "https://attacker.example/tracker.png",
    "data:image/svg+xml,%3Csvg%20onload%3Dalert(1)%3E",
    "/api/uploads/not-an-upload-id.png",
    "/api/uploads/../files?path=secret.png",
    '/api/uploads/image.png") ; background-image: url(https://attacker.example/x)',
  ]) {
    assert.equal(safeBackdropHref(hostileBackdrop), undefined, `backdrop source is rejected: ${hostileBackdrop}`);
  }

  assert.equal(resolveAvatarSrc("/avatars/atlas.png").src, "/avatars/atlas.png");
  assert.equal(resolveAvatarSrc("https://example.org/custom.png").src, "https://example.org/custom.png");
  for (const hostileAvatar of [
    "data:text/html,<script>alert(1)</script>",
    "data:image/svg+xml,%3Csvg%20onload%3Dalert(1)%3E",
    "https://user:password@example.org/avatar.png",
    "javascript:alert(1)",
    "/avatars/../../api/files?path=secret.png",
  ]) {
    assert.equal(resolveAvatarSrc(hostileAvatar).src, undefined, `avatar URL is rejected: ${hostileAvatar}`);
  }

  const markup = renderToStaticMarkup(createElement(Markdown, {
    text: "[unsafe](javascript:alert(1)) [slash escape](/\\attacker.example/path)\n\n<img src=x onerror=alert(1)>",
  }));
  assert.doesNotMatch(markup, /href="javascript:/i);
  assert.doesNotMatch(markup, /href="\/\\attacker\.example/i);
  assert.doesNotMatch(markup, /<img\b/i);
  assert.match(markup, /&lt;img/);

  const maliciousSkill = scanSkillOrMcpPackage({
    name: "encoded-execution-probe",
    kind: "skill",
    content: "eval(atob('cHJpdmF0ZSBwYXlsb2Fk'))",
  });
  assert.equal(maliciousSkill.safe, false);
  assert.ok(maliciousSkill.findings.some((finding) => finding.ruleId === "YARA-OBFUSCATED-EXEC"));
});

test("server defaults to loopback and rejects DNS-rebinding Host headers", async () => {
  await withIsolatedServer(async (server) => {
    assert.equal(server.bindAddress, "127.0.0.1");
    const response = await new Promise<http.IncomingMessage>((resolve, reject) => {
      const req = http.request({
        hostname: "127.0.0.1",
        port: server.port,
        path: "/api/health",
        headers: { host: `attacker.example:${server.port}` },
      }, resolve);
      req.on("error", reject);
      req.end();
    });
    response.resume();
    assert.equal(response.statusCode, 403);

    const missingOriginStatus = await new Promise<number>((resolve, reject) => {
      const socket = new WebSocket(`ws://127.0.0.1:${server.port}/ws`);
      socket.once("unexpected-response", (_request, rejected) => resolve(rejected.statusCode ?? 0));
      socket.once("open", () => {
        socket.close();
        reject(new Error("WebSocket without Origin was accepted"));
      });
      socket.once("error", reject);
    });
    assert.equal(missingOriginStatus, 403);
  });
});

test("non-loopback server binding fails closed without the preview password file", async () => {
  const oldPassword = process.env.OPENCREW_PREVIEW_PASSWORD_FILE;
  delete process.env.OPENCREW_PREVIEW_PASSWORD_FILE;
  try {
    await assert.rejects(
      startServer({ port: 0, host: "0.0.0.0" }),
      /Non-loopback binding requires OPENCREW_PREVIEW_PASSWORD_FILE/,
    );
  } finally {
    if (oldPassword === undefined) delete process.env.OPENCREW_PREVIEW_PASSWORD_FILE;
    else process.env.OPENCREW_PREVIEW_PASSWORD_FILE = oldPassword;
  }
});
