import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import WebSocket from "ws";
import {
  AgentRuntime,
  browserToken,
  dataPaths,
  Store,
  TeamOrchestrator,
  VmService,
  vmMcpConfig,
} from "../src/index.js";
import { writeGeminiSettings } from "../src/providers/mcp-config.js";
import { startServer } from "../../../apps/server/src/server.js";

test("every standalone agent and all 55 prebuilt team agents get their own dedicated VM and isolated Virtual Browser profile", async () => {
  const dir = mkdtempSync(join(tmpdir(), "opencrew-vm-all-agents-"));
  const prevDataDir = process.env.OPENCREW_DATA_DIR;
  process.env.OPENCREW_DATA_DIR = dir;
  const store = new Store(join(dir, "db.json"));
  await store.ready;
  store.updateSettings({ workspacesRoot: join(dir, "ws") });
  const runtime = new AgentRuntime(store);
  const vm = new VmService(store, { dataRoot: dir });
  runtime.attachVmService(vm);
  const teams = new TeamOrchestrator(store, runtime);

  try {
    const standaloneA = await runtime.createAgent({ name: "Solo Alpha", role: "Full-Stack Engineer" });
    const standaloneB = await runtime.createAgent({ name: "Solo Beta", role: "Data Researcher" });
    assert.equal(standaloneA.autoApprove, false, "new agents must not auto-approve tools by default");
    assert.equal(standaloneB.autoApprove, false);
    await teams.ensurePrebuiltTeams();
    await vm.init();

    assert.equal(store.teams.length, 5);
    assert.ok(store.agents.length >= 57, `expected 2 standalone + 55 team agents, got ${store.agents.length}`);

    const allVms = await vm.listVms();
    assert.equal(allVms.length, store.agents.length);

    const seenVmIds = new Set<string>();
    const seenHostnames = new Set<string>();
    const seenRoots = new Set<string>();
    const seenPartitions = new Set<string>();

    for (const agent of store.agents) {
      assert.ok(agent.vm, `${agent.name} missing agent.vm`);
      assert.ok(agent.browserProfile, `${agent.name} missing agent.browserProfile`);
      assert.equal(agent.browserProfile.isolated, true);
      assert.ok(agent.skills.includes("skill_virtual_machine"), `${agent.name} missing skill_virtual_machine`);
      assert.ok(agent.skills.includes("skill_browser"), `${agent.name} missing skill_browser`);
      assert.ok(agent.mcpServers.includes("mcp_vm"), `${agent.name} missing mcp_vm`);
      assert.ok(agent.mcpServers.includes("mcp_browser"), `${agent.name} missing mcp_browser`);

      assert.ok(!seenVmIds.has(agent.vm.vmId), `duplicate vmId ${agent.vm.vmId}`);
      assert.ok(!seenHostnames.has(agent.vm.hostname), `duplicate hostname ${agent.vm.hostname}`);
      assert.ok(!seenRoots.has(agent.vm.rootDir), `duplicate rootDir ${agent.vm.rootDir}`);
      assert.ok(!seenPartitions.has(agent.browserProfile.partition), `duplicate browser partition ${agent.browserProfile.partition}`);

      seenVmIds.add(agent.vm.vmId);
      seenHostnames.add(agent.vm.hostname);
      seenRoots.add(agent.vm.rootDir);
      seenPartitions.add(agent.browserProfile.partition);

      assert.ok(existsSync(join(agent.vm.rootDir, "rootfs", "etc", "hostname")));
      assert.ok(existsSync(agent.vm.browserProfileDir));
    }

    assert.notEqual(standaloneA.vm!.vmId, standaloneB.vm!.vmId);
    assert.notEqual(standaloneA.browserProfile!.partition, standaloneB.browserProfile!.partition);
  } finally {
    await vm.stopAll();
    process.env.OPENCREW_DATA_DIR = prevDataDir;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("VmService boots, executes isolated commands without leaking host secrets, snapshots/restores, and enforces path confinement", async () => {
  const dir = mkdtempSync(join(tmpdir(), "opencrew-vm-exec-"));
  const outsideFile = join(tmpdir(), `opencrew-vm-outside-${Date.now()}.txt`);
  writeFileSync(outsideFile, "TOP_SECRET_OUTSIDE", "utf8");

  const prevDataDir = process.env.OPENCREW_DATA_DIR;
  const prevBrowserToken = process.env.OPENCREW_BROWSER_TOKEN;
  const prevOpenAiKey = process.env.OPENAI_API_KEY;
  process.env.OPENCREW_DATA_DIR = dir;
  process.env.OPENCREW_BROWSER_TOKEN = "secret_browser_token_value_12345";
  process.env.OPENAI_API_KEY = ["sk-", "test-secret-openai-99999"].join("");

  const store = new Store(join(dir, "db.json"));
  await store.ready;
  store.updateSettings({ workspacesRoot: join(dir, "ws") });
  const runtime = new AgentRuntime(store);
  const vm = new VmService(store, { dataRoot: dir });
  runtime.attachVmService(vm);

  try {
    await vm.init();
    const agent = await runtime.createAgent({ name: "Vault Runner", role: "DevOps Engineer" });
    const outsideMarker = join(dir, "outside-vm-marker.txt");
    writeFileSync(outsideMarker, "must-remain-untouched", "utf8");
    const booted = await vm.boot(agent.id);
    if (booted.spec.isolationMode !== "linux-namespace") {
      assert.equal(booted.status, "error");
      assert.match(booted.error ?? "", /secure VM execution is unavailable/i);
      await assert.rejects(() => vm.exec(agent.id, `printf escaped > '${outsideMarker}'`), /secure VM execution is unavailable/i);
      assert.equal(readFileSync(outsideMarker, "utf8"), "must-remain-untouched");
      return;
    }
    assert.equal(booted.status, "running");
    assert.ok(typeof booted.pid === "number" && booted.pid > 0);

    const envRes = await vm.exec(
      agent.id,
      "printf '%s|%s|%s|%s' \"$HOSTNAME\" \"$OPENCREW_VM_ID\" \"${OPENCREW_BROWSER_TOKEN:-EMPTY}\" \"${OPENAI_API_KEY:-EMPTY}\"",
    );
    assert.equal(envRes.entry.exitCode, 0);
    const [reportedHost, reportedVmId, leakedBrowserTok, leakedOpenAi] = envRes.entry.stdout.split("|");
    assert.equal(reportedHost, booted.spec.hostname);
    assert.equal(reportedVmId, booted.spec.vmId);
    assert.equal(leakedBrowserTok, "EMPTY", "host OPENCREW_BROWSER_TOKEN must not leak into VM");
    assert.equal(leakedOpenAi, "EMPTY", "host OPENAI_API_KEY must not leak into VM");

    // Nonzero signals and timeout escalation must not be reported as success.
    const signalled = await vm.exec(agent.id, "kill -KILL $$");
    assert.notEqual(signalled.entry.exitCode, 0);
    const timed = await vm.exec(agent.id, "trap '' TERM; while :; do :; done", { timeoutMs: 1000 });
    assert.equal(timed.entry.exitCode, 124);
    assert.match(timed.entry.stderr, /timed out/);
    const noisy = await vm.exec(agent.id, "head -c 70000 /dev/zero | tr '\\000' a");
    assert.equal(noisy.entry.exitCode, 0);
    assert.equal(noisy.entry.stdout.length, 65536);
    assert.equal(noisy.entry.stdoutTruncated, true);
    assert.equal(noisy.entry.stderrTruncated, false);

    // VM reads are bounded in bytes, including at a multibyte boundary.
    writeFileSync(join(booted.spec.workspaceMount, "large-preview.txt"), "a".repeat(255999) + "€tail");
    const preview = await vm.readFile(agent.id, "large-preview.txt");
    assert.equal(preview.truncated, true);
    assert.equal(preview.content.length, 255999);
    assert.ok(!preview.content.includes("�"));
    writeFileSync(join(booted.spec.workspaceMount, "exact-preview.txt"), "a".repeat(256000));
    const exact = await vm.readFile(agent.id, "exact-preview.txt");
    assert.equal(exact.truncated, false);
    assert.equal(exact.content.length, 256000);

    if (booted.spec.isolationMode === "linux-namespace") {
      const hostRes = await vm.exec(agent.id, "hostname");
      assert.equal(hostRes.entry.stdout.trim(), booted.spec.hostname);
    }

    // Snapshot & restore round-trip
    await vm.writeFile(agent.id, "src/config.txt", "version=1\n");
    const { snapshot } = await vm.createSnapshot(agent.id, "Before edit");
    await vm.writeFile(agent.id, "src/config.txt", "version=2-broken\n");
    assert.match((await vm.readFile(agent.id, "src/config.txt")).content, /version=2-broken/);
    const [restored, another] = await Promise.all([vm.restoreSnapshot(agent.id, snapshot.id), vm.restoreSnapshot(agent.id, snapshot.id)]);
    assert.notEqual(restored.restoredPath, another.restoredPath);
    assert.match(restored.warning, /incomplete/);
    assert.equal((await vm.readFile(agent.id, "src/config.txt")).content, "version=2-broken\n");
    assert.equal((await vm.readFile(agent.id, `${restored.restoredPath}/src/config.txt`)).content, "version=1\n");
    assert.equal((await vm.readFile(agent.id, `${another.restoredPath}/src/config.txt`)).content, "version=1\n");
    const archive = join(booted.spec.rootDir, "snapshots", snapshot.id, "files");
    rmSync(archive, { recursive: true, force: true });
    symlinkSync(tmpdir(), archive, "dir");
    await assert.rejects(() => vm.restoreSnapshot(agent.id, snapshot.id), /escapes|symlink/i);
    assert.equal((await vm.readFile(agent.id, "src/config.txt")).content, "version=2-broken\n");

    // Path confinement & secret protection
    await assert.rejects(() => vm.readFile(agent.id, "../../etc/passwd"), /escapes|outside|ENOENT|Access denied/i);
    await assert.rejects(() => vm.writeFile(agent.id, ".env", "LEAK=1"), /Access denied/i);
    await assert.rejects(() => vm.exec(agent.id, "pwd", { cwd: "../../" }), /escapes|outside/i);
    await assert.rejects(() => vm.exec(agent.id, "pwd", { cwd: "/etc" }), /inside the workspace|escapes/i);
    const workspaceCwd = await vm.exec(agent.id, "pwd", { cwd: "src" });
    assert.equal(workspaceCwd.entry.stdout.trim(), "/workspace/src");

    const symlinkPath = join(booted.spec.workspaceMount, "escape-link.txt");
    symlinkSync(outsideFile, symlinkPath);
    await assert.rejects(() => vm.readFile(agent.id, "escape-link.txt"), /symlink|outside|escapes/i);
    const symlinkRead = await vm.exec(agent.id, "cat escape-link.txt");
    assert.notEqual(symlinkRead.entry.exitCode, 0, "an in-workspace symlink must not expose its host target through the chroot");
    assert.ok(!`${symlinkRead.entry.stdout}${symlinkRead.entry.stderr}`.includes("TOP_SECRET_OUTSIDE"));
    const directHostRead = await vm.exec(agent.id, `cat '${outsideFile}'`);
    assert.notEqual(directHostRead.entry.exitCode, 0, "a path outside mounted directories must be invisible inside the chroot");
    assert.ok(!`${directHostRead.entry.stdout}${directHostRead.entry.stderr}`.includes("TOP_SECRET_OUTSIDE"));

    const hardlinkPath = join(booted.spec.workspaceMount, "outside-hardlink.txt");
    linkSync(outsideFile, hardlinkPath);
    await assert.rejects(() => vm.exec(agent.id, "printf compromised > outside-hardlink.txt"), /hard-linked file/i);
    assert.equal(readFileSync(outsideFile, "utf8"), "TOP_SECRET_OUTSIDE", "hard-link preflight must prevent writes outside the workspace");
    rmSync(hardlinkPath, { force: true });

    // Offline airgap policy
    await assert.rejects(() => vm.updateSpec(agent.id, { networkPolicy: "outbound-only" }), /only the enforced offline/i);
    const offlineState = await vm.updateSpec(agent.id, { networkPolicy: "offline" });
    assert.equal(offlineState.spec.networkPolicy, "offline");
    const netRes = await vm.exec(agent.id, "printf '%s' \"$OPENCREW_VM_NET\"");
    assert.equal(netRes.entry.stdout.trim(), "offline");

    // Reset & stop
    const resetVm = await vm.reset(agent.id);
    assert.equal(resetVm.status, "stopped");
    assert.equal(resetVm.recentLogs.length, 0);
  } finally {
    await vm.stopAll();
    process.env.OPENCREW_DATA_DIR = prevDataDir;
    process.env.OPENCREW_BROWSER_TOKEN = prevBrowserToken;
    process.env.OPENAI_API_KEY = prevOpenAiKey;
    rmSync(dir, { recursive: true, force: true });
    rmSync(outsideFile, { force: true });
  }
});

test("writeGeminiSettings strips OPENCREW_BROWSER_TOKEN from mcp_vm when OPENCREW_DATA_DIR is present", async () => {
  const dir = mkdtempSync(join(tmpdir(), "opencrew-vm-gemini-cfg-"));
  try {
    const srv = vmMcpConfig({
      serverUrl: "http://127.0.0.1:4777",
      token: "tok_should_not_be_written",
      agentId: "agent_123",
    });
    srv.env.OPENCREW_DATA_DIR = dir;
    await writeGeminiSettings([srv], dir);
    const written = JSON.parse(readFileSync(join(dir, ".gemini", "settings.json"), "utf8")) as {
      mcpServers: Record<string, { env: Record<string, string> }>;
    };
    assert.equal(written.mcpServers["Virtual Machine"]?.env.OPENCREW_BROWSER_TOKEN, undefined);
    assert.equal(written.mcpServers["Virtual Machine"]?.env.OPENCREW_DATA_DIR, dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("Server /api/vm and mcp_vm stdio server enforce cross-agent isolation and execute all VM tools end-to-end", async () => {
  const dir = mkdtempSync(join(tmpdir(), "opencrew-vm-srv-mcp-"));
  const prevRoot = dataPaths().root;
  const prevEnv = process.env.OPENCREW_DATA_DIR;
  process.env.OPENCREW_DATA_DIR = dir;
  dataPaths(dir);

  const server = await startServer({ port: 0, host: "127.0.0.1" });
  const ws = new WebSocket(`ws://127.0.0.1:${server.port}/ws`, { origin: `http://127.0.0.1:${server.port}` });
  await new Promise<void>((res) => ws.once("open", () => res()));
  let seq = 1;
  const rpc = (request: Record<string, unknown>) =>
    new Promise<Record<string, unknown>>((resolve, reject) => {
      const requestId = `req_${seq++}`;
      const onMsg = (raw: WebSocket.RawData) => {
        const msg = JSON.parse(String(raw)) as { requestId?: string; ok?: boolean; data?: Record<string, unknown>; error?: string };
        if (msg.requestId === requestId) {
          ws.off("message", onMsg);
          msg.ok ? resolve(msg.data ?? {}) : reject(new Error(msg.error ?? "RPC error"));
        }
      };
      ws.on("message", onMsg);
      ws.send(JSON.stringify({ requestId, request }));
    });

  let mcpChild: ReturnType<typeof spawn> | undefined;
  try {
    const snap = await rpc({ type: "snapshot" });
    const agents = snap.agents as { id: string }[];
    const agentA = agents[0]!.id;
    const agentB = (await rpc({ type: "agent.create", input: { name: "VM Agent B", role: "QA" } })).id as string;
    const vmMcp = (snap.mcpServers as { id: string; command: string; args: string[]; env: Record<string, string> }[]).find(
      (m) => m.id === "mcp_vm",
    )!;
    assert.ok(vmMcp, "snapshot must include mcp_vm");

    // 1. Disallow tampering mcp_vm.env.OPENCREW_VM_URL off-host
    await assert.rejects(() =>
      rpc({
        type: "mcp.upsert",
        server: {
          ...vmMcp,
          env: { OPENCREW_VM_URL: "https://attacker.example" },
        },
      }),
    );

    // 2. HTTP /api/vm rejects missing token (401) and cross-agent VM access (403)
    const token = await browserToken(dir);
    const unauth = await fetch(`http://127.0.0.1:${server.port}/api/vm/list`);
    assert.equal(unauth.status, 401);

    const crossAgent = await fetch(`http://127.0.0.1:${server.port}/api/vm/exec`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
        "x-opencrew-agent-id": agentA,
      },
      body: JSON.stringify({ agentId: agentB, command: "whoami" }),
    });
    assert.equal(crossAgent.status, 403);

    // 3. Real stdio mcp_vm bridge executes boot -> write -> exec -> snapshot -> restore -> stop scoped to agentA
    mcpChild = spawn(vmMcp.command, vmMcp.args, {
      env: {
        ...process.env,
        OPENCREW_VM_URL: `http://127.0.0.1:${server.port}`,
        OPENCREW_DATA_DIR: dir,
        OPENCREW_AGENT_ID: agentA,
      },
      stdio: ["pipe", "pipe", "pipe"],
    });
    let mcpBuf = "";
    const mcpReplies = new Map<number, (m: any) => void>();
    mcpChild.stdout!.setEncoding("utf8");
    mcpChild.stdout!.on("data", (chunk: string) => {
      mcpBuf += chunk;
      for (;;) {
        const nl = mcpBuf.indexOf("\n");
        if (nl < 0) break;
        const line = mcpBuf.slice(0, nl).trim();
        mcpBuf = mcpBuf.slice(nl + 1);
        if (!line) continue;
        const parsed = JSON.parse(line) as { id?: number };
        if (parsed.id !== undefined) {
          const fn = mcpReplies.get(parsed.id);
          if (fn) {
            mcpReplies.delete(parsed.id);
            fn(parsed);
          }
        }
      }
    });
    const mcpCall = (method: string, params: Record<string, unknown> = {}) =>
      new Promise<any>((resolve, reject) => {
        const id = seq++;
        const t = setTimeout(() => {
          mcpReplies.delete(id);
          reject(new Error(`MCP timeout ${method}`));
        }, 10_000);
        mcpReplies.set(id, (msg) => {
          clearTimeout(t);
          resolve(msg);
        });
        mcpChild!.stdin!.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
      });

    await mcpCall("initialize", { protocolVersion: "2024-11-05", clientInfo: { name: "test", version: "1.0" } });
    const toolsList = await mcpCall("tools/list");
    const toolNames = (toolsList.result?.tools as { name: string }[]).map((t) => t.name);
    assert.ok(toolNames.includes("vm_boot"));
    assert.ok(toolNames.includes("vm_exec"));
    assert.ok(toolNames.includes("vm_snapshot_create"));
    assert.ok(toolNames.includes("vm_snapshot_restore"));

    const bootOut = await mcpCall("tools/call", { name: "vm_boot", arguments: {} });
    assert.equal(bootOut.result?.isError, undefined);
    const writeOut = await mcpCall("tools/call", { name: "vm_write_file", arguments: { path: "hello.txt", content: "v1" } });
    assert.equal(writeOut.result?.isError, undefined);
    const snapOut = await mcpCall("tools/call", { name: "vm_snapshot_create", arguments: { label: "mcp-snap" } });
    const snapPayload = JSON.parse(snapOut.result.content[0].text) as { snapshot: { id: string } };
    await mcpCall("tools/call", { name: "vm_write_file", arguments: { path: "hello.txt", content: "v2" } });
    const recovered = await mcpCall("tools/call", { name: "vm_snapshot_restore", arguments: { snapshotId: snapPayload.snapshot.id } });
    const recovery = JSON.parse(recovered.result.content[0].text) as { restoredPath: string; warning: string };
    assert.match(recovery.warning, /incomplete/);
    const readOut = await mcpCall("tools/call", { name: "vm_read_file", arguments: { path: "hello.txt" } });
    assert.equal(JSON.parse(readOut.result.content[0].text).content, "v2");
    const recoveredFile = await mcpCall("tools/call", { name: "vm_read_file", arguments: { path: `${recovery.restoredPath}/hello.txt` } });
    assert.equal(JSON.parse(recoveredFile.result.content[0].text).content, "v1");
    const execOut = await mcpCall("tools/call", { name: "vm_exec", arguments: { command: "printf '%s' \"$OPENCREW_AGENT_ID\"" } });
    assert.match(execOut.result.content[0].text, new RegExp(agentA));
    await mcpCall("tools/call", { name: "vm_stop", arguments: {} });
  } finally {
    mcpChild?.kill("SIGTERM");
    ws.close();
    await server.close();
    process.env.OPENCREW_DATA_DIR = prevEnv;
    dataPaths(prevRoot);
    rmSync(dir, { recursive: true, force: true });
  }
});

test("VM execution fails closed before isolation has been probed", async () => {
  const dir = mkdtempSync(join(tmpdir(), "opencrew-vm-no-fallback-"));
  const store = new Store(join(dir, "db.json")); await store.ready;
  store.updateSettings({ workspacesRoot: join(dir, "workspaces") });
  const runtime = new AgentRuntime(store);
  // Deliberately omit init(): the unprobed mode must never launch a host shell.
  const vm = new VmService(store, { dataRoot: dir });
  const outsideMarker = join(dir, "outside-marker.txt");
  writeFileSync(outsideMarker, "untouched", "utf8");
  try {
    const agent = await runtime.createAgent({ name: "No fallback test", role: "Tester" });
    assert.equal(vm.isolationMode, "unavailable");
    await assert.rejects(
      () => vm.exec(agent.id, `printf compromised > '${outsideMarker}'`),
      /secure VM execution is unavailable/i,
    );
    assert.equal(readFileSync(outsideMarker, "utf8"), "untouched");
  } finally { await vm.stopAll(); rmSync(dir, { recursive: true, force: true }); }
});

test("VM refuses symlinked workspace and home directories as bind sources", async () => {
  const dir = mkdtempSync(join(tmpdir(), "opencrew-vm-mount-paths-"));
  const workspaceRoot = join(dir, "workspaces");
  const outside = join(dir, "outside");
  mkdirSync(workspaceRoot, { recursive: true });
  mkdirSync(outside, { recursive: true });
  const outsideMarker = join(outside, "marker.txt");
  writeFileSync(outsideMarker, "must-not-be-touched", "utf8");
  const workspaceLink = join(workspaceRoot, "linked-workspace");
  symlinkSync(outside, workspaceLink, "dir");

  const store = new Store(join(dir, "db.json")); await store.ready;
  store.updateSettings({ workspacesRoot: workspaceRoot });
  const runtime = new AgentRuntime(store);
  const vm = new VmService(store, { dataRoot: dir });
  try {
    const workspaceAgent = await runtime.createAgent({ name: "Symlink Workspace", role: "Tester" });
    workspaceAgent.workspacePath = workspaceLink;
    store.upsertAgent(workspaceAgent);
    await assert.rejects(() => vm.ensureAgentVm(workspaceAgent), /symlink|cannot traverse/i);
    assert.equal(readFileSync(outsideMarker, "utf8"), "must-not-be-touched");

    const homeAgent = await runtime.createAgent({ name: "Symlink Home", role: "Tester" });
    const state = await vm.ensureAgentVm(homeAgent);
    const homePath = join(state.spec.rootDir, "rootfs", "home", "agent");
    rmSync(homePath, { recursive: true, force: true });
    symlinkSync(outside, homePath, "dir");
    await assert.rejects(() => vm.ensureAgentVm(homeAgent), /symlink|cannot traverse/i);
    assert.equal(readFileSync(outsideMarker, "utf8"), "must-not-be-touched");
  } finally {
    await vm.stopAll();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("snapshot retention requires explicit deletion and reports observed omissions", async () => {
  const { dispatch } = await import("../../../apps/server/src/server.js");
  const { mkdirSync, truncateSync } = await import("node:fs");
  const dir = mkdtempSync(join(tmpdir(), "opencrew-snapshot-retention-"));
  const store = new Store(join(dir, "db.json")); await store.ready;
  store.updateSettings({ workspacesRoot: join(dir, "workspaces") });
  const runtime = new AgentRuntime(store);
  const vm = new VmService(store, { dataRoot: dir });
  try {
    const agent = await runtime.createAgent({ name: "Snapshot Tester", role: "Tester" });
    const state = await vm.ensureAgentVm(agent);
    const ws = state.spec.workspaceMount;
    writeFileSync(join(ws, ".env"), "SECRET=excluded");
    writeFileSync(join(ws, "large.bin"), "");
    truncateSync(join(ws, "large.bin"), 25 * 1024 * 1024 + 1);
    symlinkSync(join(ws, "large.bin"), join(ws, "link.bin"));
    const first = await vm.createSnapshot(agent.id, "Keep this");
    assert.ok((first.snapshot.omissions?.sensitiveEntries ?? 0) >= 1);
    assert.equal(first.snapshot.omissions?.symlinkOrSpecialEntries, 1);
    assert.equal(first.snapshot.omissions?.overSizeFiles, 1);
    for (let i = 1; i < 15; i++) await vm.createSnapshot(agent.id, `Snapshot ${i}`);
    const archive = join(state.spec.rootDir, "snapshots", first.snapshot.id);
    assert.equal(existsSync(archive), true);
    await assert.rejects(vm.createSnapshot(agent.id, "Over limit"), /explicitly delete/);
    assert.equal(existsSync(archive), true, "the oldest snapshot must not be deleted automatically");
    const deps = { store, vm } as unknown as Parameters<typeof dispatch>[1];
    await assert.rejects(dispatch({ type: "vm.snapshot.delete", agentId: agent.id, snapshotId: first.snapshot.id, confirmed: false }, deps), /explicit confirmation/);
    assert.equal(existsSync(archive), true);
    await dispatch({ type: "vm.snapshot.delete", agentId: agent.id, snapshotId: first.snapshot.id, confirmed: true }, deps);
    assert.equal(existsSync(archive), false);
    assert.equal((await vm.getVmState(agent.id)).snapshots.length, 14);

    const many = join(ws, "many"); mkdirSync(many);
    for (let i = 0; i < 501; i++) writeFileSync(join(many, `file-${i}`), "");
    const results = await Promise.allSettled([vm.createSnapshot(agent.id, "Concurrent A"), vm.createSnapshot(agent.id, "Concurrent B")]);
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
    assert.equal(results.filter((r) => r.status === "rejected").length, 1);
    const success = results.find((r): r is PromiseFulfilledResult<Awaited<ReturnType<VmService["createSnapshot"]>>> => r.status === "fulfilled")!;
    assert.equal(success.value.snapshot.omissions?.fileLimitReached, true);
    assert.equal((await vm.getVmState(agent.id)).snapshots.length, 15);
  } finally { await vm.stopAll(); rmSync(dir, { recursive: true, force: true }); }
});

test("corrupt or missing VM metadata does not overwrite or hide snapshot archives", async () => {
  const dir = mkdtempSync(join(tmpdir(), "opencrew-vm-corrupt-"));
  const store = new Store(join(dir, "db.json")); await store.ready;
  store.updateSettings({ workspacesRoot: join(dir, "workspaces") });
  const runtime = new AgentRuntime(store);
  const vm = new VmService(store, { dataRoot: dir });
  let restart: VmService | undefined;
  try {
    const agent = await runtime.createAgent({ name: "Metadata tester", role: "Tester" });
    const state = await vm.ensureAgentVm(agent);
    const snapshot = (await vm.createSnapshot(agent.id, "Preserve" )).snapshot;
    const archive = join(state.spec.rootDir, "snapshots", snapshot.id);
    const record = join(state.spec.rootDir, "vm.json");
    const broken = '{"snapshots": [ THIS IS NOT JSON';
    writeFileSync(record, broken);
    restart = new VmService(store, { dataRoot: dir });
    await assert.rejects(restart.ensureAgentVm(agent), /could not be read or validated/);
    assert.equal(readFileSync(record, "utf8"), broken);
    assert.equal(existsSync(archive), true);
    const stateList = await restart.listVms();
    const badState = stateList.find(v => v.spec.agentId === agent.id);
    assert.equal(badState?.status, "error");
    assert.match(badState?.error ?? "", /snapshots are not listed/);
    assert.equal(readFileSync(record, "utf8"), broken);

    writeFileSync(record, JSON.stringify({ snapshots: "invalid" }));
    await assert.rejects(restart.ensureAgentVm(agent), /invalid snapshot list/);
    assert.equal(readFileSync(record, "utf8"), JSON.stringify({ snapshots: "invalid" }));
    rmSync(record);
    await assert.rejects(restart.ensureAgentVm(agent), /metadata is missing but snapshot files exist/);
    assert.equal(existsSync(record), false);
    assert.equal(existsSync(archive), true);
  } finally { await restart?.stopAll(); await vm.stopAll(); rmSync(dir, { recursive: true, force: true }); }
});

test("VM metadata write failures are surfaced, leave the target intact, and clear after repair", async () => {
  const { mkdirSync, readdirSync } = await import("node:fs");
  const dir = mkdtempSync(join(tmpdir(), "opencrew-vm-writefail-"));
  const store = new Store(join(dir, "db.json")); await store.ready;
  store.updateSettings({ workspacesRoot: join(dir, "workspaces") });
  const runtime = new AgentRuntime(store);
  const vm = new VmService(store, { dataRoot: dir });
  try {
    const agent = await runtime.createAgent({ name: "Write failure", role: "Tester" });
    const state = await vm.ensureAgentVm(agent);
    const record = join(state.spec.rootDir, "vm.json");
    rmSync(record); mkdirSync(record);
    writeFileSync(join(record, "keep.txt"), "do not overwrite");
    await assert.rejects(vm.ensureAgentVm(agent), /metadata could not be saved/);
    assert.equal(readFileSync(join(record, "keep.txt"), "utf8"), "do not overwrite");
    const failed = await vm.getVmState(agent.id);
    assert.equal(failed.status, "error");
    assert.match(failed.error ?? "", /could not be saved/);
    assert.ok(!readdirSync(state.spec.rootDir).some(name => name.startsWith(".vm-write_") && name.endsWith(".tmp")));
    rmSync(record, { recursive: true });
    const repaired = await vm.ensureAgentVm(agent);
    assert.notEqual(repaired.status, "error");
    assert.doesNotThrow(() => JSON.parse(readFileSync(record, "utf8")));
  } finally { await vm.stopAll(); rmSync(dir, { recursive: true, force: true }); }
});

test("concurrent VM metadata writes retain snapshots in valid persisted JSON", async () => {
  const dir = mkdtempSync(join(tmpdir(), "opencrew-vm-record-race-"));
  const store = new Store(join(dir, "db.json")); await store.ready;
  store.updateSettings({ workspacesRoot: join(dir, "workspaces") });
  const runtime = new AgentRuntime(store);
  const vm = new VmService(store, { dataRoot: dir });
  let restarted: VmService | undefined;
  try {
    const agent = await runtime.createAgent({ name: "Record race", role: "Tester" });
    await vm.init();
    await Promise.all(Array.from({ length: 12 }, () => vm.ensureAgentVm(agent)));
    const [snapshot] = await Promise.all([
      vm.createSnapshot(agent.id, "Must persist"),
      ...Array.from({ length: 12 }, () => vm.ensureAgentVm(agent)),
      vm.exec(agent.id, "printf test"),
    ]);
    const record = join(agent.vm!.rootDir, "vm.json");
    const saved = JSON.parse(readFileSync(record, "utf8")) as { snapshots: { id: string }[] };
    assert.ok(saved.snapshots.some(item => item.id === snapshot.snapshot.id));
    restarted = new VmService(store, { dataRoot: dir });
    const state = await restarted.ensureAgentVm(agent);
    assert.ok(state.snapshots.some(item => item.id === snapshot.snapshot.id));
  } finally { await vm.stopAll(); await restarted?.stopAll(); rmSync(dir, { recursive: true, force: true }); }
});

test("snapshot copies an exact-limit regular file without exceeding the byte budget", async () => {
  const { mkdirSync, statSync, truncateSync } = await import("node:fs");
  const dir = mkdtempSync(join(tmpdir(), "opencrew-snapshot-byte-limit-"));
  const store = new Store(join(dir, "db.json")); await store.ready;
  store.updateSettings({ workspacesRoot: join(dir, "workspaces") });
  const runtime = new AgentRuntime(store);
  const vm = new VmService(store, { dataRoot: dir });
  try {
    const agent = await runtime.createAgent({ name: "Limit test", role: "Tester" });
    const clean = join(dir, "workspaces", "isolated-workspace"); mkdirSync(clean);
    agent.workspacePath = clean; store.upsertAgent(agent);
    writeFileSync(join(clean, "exact.bin"), "");
    truncateSync(join(clean, "exact.bin"), 25 * 1024 * 1024);
    const result = await vm.createSnapshot(agent.id, "Exact limit");
    assert.equal(result.snapshot.fileCount, 1);
    assert.equal(result.snapshot.sizeBytes, 25 * 1024 * 1024);
    assert.equal(result.snapshot.omissions?.overSizeFiles, 0);
    const snapshotFile = join(result.vm.spec.rootDir, "snapshots", result.snapshot.id, "files", "exact.bin");
    assert.equal(statSync(snapshotFile).size, 25 * 1024 * 1024);
  } finally { await vm.stopAll(); rmSync(dir, { recursive: true, force: true }); }
});

test("emergency switch stops tracked VM commands and blocks commands waiting on setup", async () => {
  const dir = mkdtempSync(join(tmpdir(), "vm-emergency-stop-"));
  const store = new Store(join(dir, "db.json")); await store.ready;
  store.updateSettings({ workspacesRoot: join(dir, "ws") });
  const runtime = new AgentRuntime(store);
  const vm = new VmService(store, { dataRoot: dir }); runtime.attachVmService(vm);
  let release!: () => void; const hold = new Promise<void>(resolve => { release = resolve; });
  try {
    const agent = await runtime.createAgent({ name: "Emergency VM" });
    await vm.init(); await vm.boot(agent.id);
    const active = vm.exec(agent.id, "exec sleep 30", { timeoutMs: 30000 });
    let running = false;
    for (let i = 0; i < 100; i++) {
      if ((await vm.getVmState(agent.id)).activeProcesses > 1) { running = true; break; }
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    assert.equal(running, true);
    store.updateSecurityConfig({ emergencyKillSwitch: true });
    const result = await active;
    assert.notEqual(result.entry.exitCode, 0);
    await assert.rejects(vm.exec(agent.id, "echo blocked"), /Kill Switch/);
    store.updateSecurityConfig({ emergencyKillSwitch: false });
    const orig = vm.ensureAgentVm.bind(vm); let waiting = false;
    vm.ensureAgentVm = async (target) => { waiting = true; await hold; return orig(target); };
    const pending = vm.exec(agent.id, "echo should-not-run");
    for (let i = 0; i < 100 && !waiting; i++) await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(waiting, true);
    store.updateSecurityConfig({ emergencyKillSwitch: true });
    store.updateSecurityConfig({ emergencyKillSwitch: false }); // Releasing must not replay work started before the stop.
    release(); await assert.rejects(pending, /Kill Switch/);
  } finally { release(); await vm.stopAll(); rmSync(dir, { recursive: true, force: true }); }
});

test("emergency stop kills a TERM-ignoring VM child in the tracked process group", async () => {
  if (process.platform === "win32") return;
  const dir = mkdtempSync(join(tmpdir(), "vm-stop-descendants-"));
  const store = new Store(join(dir, "db.json")); await store.ready;
  store.updateSettings({ workspacesRoot: join(dir, "ws") });
  const runtime = new AgentRuntime(store);
  const vm = new VmService(store, { dataRoot: dir });
  try {
    const agent = await runtime.createAgent({ name: "Group stop test" });
    await vm.init(); await vm.boot(agent.id);
    const workspace = (await vm.getVmState(agent.id)).spec.workspaceMount;
    const active = vm.exec(agent.id, `sh -c 'trap "" TERM; echo ready > started; sleep 2; echo late > late' >/dev/null 2>&1 & wait`, { timeoutMs: 10000 });
    let ready = false;
    for (let i = 0; i < 150; i++) {
      if (existsSync(join(workspace, "started"))) { ready = true; break; }
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    assert.equal(ready, true, "child should be running before emergency stop");
    store.updateSecurityConfig({ emergencyKillSwitch: true });
    const result = await active;
    assert.notEqual(result.entry.exitCode, 0);
    await new Promise(resolve => setTimeout(resolve, 2300));
    assert.equal(existsSync(join(workspace, "late")), false, "descendant must not perform a delayed action after cancellation");
  } finally { await vm.stopAll(); rmSync(dir, { recursive: true, force: true }); }
});

test("VM timeout kills a TERM-ignoring child even with redirected output", async () => {
  if (process.platform === "win32") return;
  const dir = mkdtempSync(join(tmpdir(), "vm-timeout-descendants-"));
  const store = new Store(join(dir, "db.json")); await store.ready;
  store.updateSettings({ workspacesRoot: join(dir, "ws") });
  const runtime = new AgentRuntime(store), vm = new VmService(store, { dataRoot: dir });
  try {
    const agent = await runtime.createAgent({ name: "Group timeout test" }); await vm.init(); await vm.boot(agent.id);
    const workspace = (await vm.getVmState(agent.id)).spec.workspaceMount;
    const result = await vm.exec(agent.id, `sh -c 'trap "" TERM; echo ready > started; sleep 2; echo late > late' >/dev/null 2>&1 & wait`, { timeoutMs: 1000 });
    assert.equal(existsSync(join(workspace, "started")), true);
    assert.equal(result.entry.exitCode, 124);
    await new Promise(resolve => setTimeout(resolve, 1500));
    assert.equal(existsSync(join(workspace, "late")), false);
  } finally { await vm.stopAll(); rmSync(dir, { recursive: true, force: true }); }
});

test("VM file and snapshot APIs reject sensitive symlink and hard-link aliases", async () => {
  const { linkSync, mkdirSync } = await import("node:fs");
  const dir = mkdtempSync(join(tmpdir(), "vm-alias-guard-"));
  const store = new Store(join(dir, "db.json")); await store.ready; store.updateSettings({ workspacesRoot: join(dir, "ws") });
  const runtime = new AgentRuntime(store), vm = new VmService(store, { dataRoot: dir });
  try {
    const agent = await runtime.createAgent({ name: "Alias safety" }); await vm.init();
    const root = (await vm.getVmState(agent.id)).spec.workspaceMount;
    writeFileSync(join(root, ".env"), "CONFIDENTIAL_UNREGISTERED_VALUE");
    mkdirSync(join(root, ".git"), { recursive: true }); writeFileSync(join(root, ".git", "config"), "SECRET CONFIG");
    symlinkSync(join(root, ".env"), join(root, "alias.txt"));
    symlinkSync(join(root, ".git"), join(root, "alias-dir"), "dir");
    linkSync(join(root, ".env"), join(root, "hardlink.txt"));
    await assert.rejects(vm.readFile(agent.id, "alias.txt"), /symbolic links/);
    await assert.rejects(vm.writeFile(agent.id, "alias.txt", "changed"), /symbolic links/);
    await assert.rejects(vm.readFile(agent.id, "alias-dir/config"), /symbolic links/);
    await assert.rejects(vm.writeFile(agent.id, "alias-dir/new", "changed"), /symbolic links/);
    assert.deepEqual(await vm.listFiles(agent.id, "alias-dir"), []);
    await assert.rejects(vm.readFile(agent.id, "hardlink.txt"), /single-link/);
    await assert.rejects(vm.writeFile(agent.id, "hardlink.txt", "changed"), /single-link/);
    assert.equal(readFileSync(join(root, ".env"), "utf8"), "CONFIDENTIAL_UNREGISTERED_VALUE");
    if (process.platform !== "win32") {
      const { execFileSync } = await import("node:child_process");
      execFileSync("mkfifo", [join(root, "pipe")]);
      await assert.rejects(vm.readFile(agent.id, "pipe"), /single-link/);
      await assert.rejects(vm.writeFile(agent.id, "pipe", "changed"));
    }
    const listing = await vm.listFiles(agent.id);
    for (const hidden of ["alias.txt", "alias-dir", "hardlink.txt", ".env", ".git", "pipe"]) assert.equal(listing.some(e => e.name === hidden), false, hidden);
    const { snapshot } = await vm.createSnapshot(agent.id, "Alias test");
    const archive = join((await vm.getVmState(agent.id)).spec.rootDir, "snapshots", snapshot.id, "files");
    assert.equal(existsSync(join(archive, "hardlink.txt")), false);
    assert.ok((snapshot.omissions?.symlinkOrSpecialEntries ?? 0) >= 3);
    await vm.writeFile(agent.id, "normal.txt", "v1"); await vm.writeFile(agent.id, "normal.txt", "v2");
    assert.equal((await vm.readFile(agent.id, "normal.txt")).content, "v2");
  } finally { await vm.stopAll(); rmSync(dir, { recursive: true, force: true }); }
});
