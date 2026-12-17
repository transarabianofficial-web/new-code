import { test } from "node:test";
import assert from "node:assert/strict";
import { access, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { dataPaths } from "../src/paths";
import { browserToken, deriveAgentControlToken } from "../src/browser/token";
import { dispatch, startServer } from "../../../apps/server/src/server";

test("browser, Craft, and desktop control-plane actions enforce firewall outcomes at the server", async () => {
  const dir = await mkdtemp(join(tmpdir(), "firewall-boundary-"));
  const oldDir = process.env.OPENCREW_DATA_DIR, oldPause = process.env.OPENCREW_PAUSE_AUTOMATIONS, root = dataPaths().root;
  process.env.OPENCREW_DATA_DIR = dir; process.env.OPENCREW_PAUSE_AUTOMATIONS = "1"; dataPaths(dir);
  const server = await startServer({ port: 0, host: "127.0.0.1" });
  try {
    const agent = server.store.agents[0]!; const tok = await browserToken(dir);
    assert.equal(JSON.stringify(server.store.snapshotBase()).includes(tok), false, "master token is not copied into persisted MCP definitions or wire snapshots");
    for (const mcpId of ["mcp_browser", "mcp_local_office", "mcp_vm", "mcp_openjev", "mcp_craft_rea", "mcp_sofa_knowledge", "mcp_security_guard", "mcp_vector_studio", "mcp_desktop_control"]) {
      const localMcp = server.store.mcpServer(mcpId);
      if (localMcp) assert.equal(localMcp.env.OPENCREW_BROWSER_TOKEN, "", `${mcpId} must resolve the master from the local secret store, not its MCP config`);
    }
    const localOfficeMcp = server.store.mcpServer("mcp_local_office")!;
    assert.equal(localOfficeMcp.env.OPENCREW_BROWSER_URL, `http://127.0.0.1:${server.port}`);
    await assert.rejects(
      dispatch({ type: "mcp.upsert", server: { ...localOfficeMcp, env: { ...localOfficeMcp.env, OPENCREW_BROWSER_URL: "https://remote.example" } } }, server as unknown as Parameters<typeof dispatch>[1]),
      /loopback/i,
      "Office MCP control credentials must not be configured toward a remote host",
    );
    const officeAliasEnv = { ...localOfficeMcp.env, OPENCREW_OFFICE_URL: "https://remote.example" };
    delete officeAliasEnv.OPENCREW_BROWSER_URL;
    await assert.rejects(
      dispatch({ type: "mcp.upsert", server: { ...localOfficeMcp, env: officeAliasEnv } }, server as unknown as Parameters<typeof dispatch>[1]),
      /loopback/i,
      "Office MCP fallback URLs must also remain loopback-only",
    );
    const desktopScriptResponse = await fetch(`http://127.0.0.1:${server.port}/api/desktop/run-script`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${tok}`, "x-opencrew-agent-id": agent.id },
      body: JSON.stringify({ app: "word", script: "Application.Documents.Add" }),
    });
    assert.equal(desktopScriptResponse.status, 403, "native desktop scripts require a security policy approval before execution");
    const desktopScriptError = await desktopScriptResponse.json() as { error?: unknown };
    assert.match(String(desktopScriptError.error), /approval|required/i);
    await assert.rejects(access(join(server.runtime.workspaceFor(agent), ".desktop-scripts")), "blocked scripts must not be staged in the agent workspace");

    const calls: string[] = []; let verdict: "deny" | "redact" | "require_approval" | "allow" = "deny"; let opens = 0;
    const original = server.store.firewall.evaluateToolCall.bind(server.store.firewall);
    server.store.firewall.evaluateToolCall = (input) => { calls.push(input.toolName); return { allowed: verdict !== "deny", action: verdict, reason: "test decision", dlpMatches: [], promptInjectionScore: 0, auditId: "test" }; };
    const originalOpen = server.browser.createTabWithChallenge.bind(server.browser);
    server.browser.createTabWithChallenge = async () => { opens++; return { tab: { id: "mock", agentId: agent.id } } as Awaited<ReturnType<typeof originalOpen>>; };
    try {
      const scopedToken = deriveAgentControlToken(tok, agent.id);
      const post = (path: string, body: object, token = tok, claimedAgentId: string | undefined = agent.id) => fetch(`http://127.0.0.1:${server.port}${path}`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${token}`, ...(claimedAgentId ? { "x-opencrew-agent-id": claimedAgentId } : {}) },
        body: JSON.stringify(body),
      });
      for (const [path, body] of [
        ["/api/browser/open", { url: "https://example.com" }],
        ["/api/browser/navigate", { tabId: "tab", url: "https://example.com" }],
        ["/api/browser/evaluate", { tabId: "tab", expression: "1" }],
        ["/api/browser/click", { tabId: "tab", selector: "button" }],
        ["/api/browser/type", { tabId: "tab", selector: "input", text: "unsafe" }],
        ["/api/browser/screenshot", { tabId: "tab" }],
        ["/api/browser/waitFor", { tabId: "tab", selector: "#private" }],
        ["/api/browser/content", { tabId: "tab" }],
        ["/api/browser/console", { tabId: "tab" }],
        ["/api/browser/network", { tabId: "tab" }],
        ["/api/browser/humanControl", { tabId: "tab", humanControlled: true }],
        ["/api/craft/start", { target: "https://example.com", question: "Inspect" }],
        ["/api/desktop/gui-action", { action: "click", x: 10, y: 10 }],
        ["/api/desktop/gui-action", { action: "screenshot" }],
        ["/api/desktop/open-file", { target: "/tmp/not-opened.txt" }],
        ["/api/desktop/run-script", { app: "word", script: "Application.Documents.Add" }],
      ] as const) {
        assert.equal((await post(path, body)).status, 403, path);
      }
      for (const route of ["status", "tabs"]) {
        const response = await fetch(`http://127.0.0.1:${server.port}/api/browser/${route}`, {
          headers: { authorization: `Bearer ${scopedToken}` },
        });
        assert.equal(response.status, 403, `/api/browser/${route}`);
      }
      assert.deepEqual(calls, [
        "browser_open", "browser_navigate", "browser_evaluate", "browser_click", "browser_type",
        "browser_screenshot", "browser_wait_for", "browser_content", "browser_console", "browser_network",
        "browser_human_control", "craft_inspect_target", "desktop_gui_action", "desktop_gui_action",
        "desktop_open_file_in_app", "desktop_run_creative_script", "browser_status", "browser_tabs",
      ]);

      const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
      const { StdioClientTransport } = await import("@modelcontextprotocol/sdk/client/stdio.js");
      const workspace = server.runtime.workspaceFor(agent);
      const blockedOfficeFile = join(workspace, "firewall-blocked-office.pdf");
      const officeClient = new Client({ name: "office-firewall-test", version: "1" });
      const officeTransport = new StdioClientTransport({
        command: process.execPath,
        args: ["--import", "tsx", join(process.cwd(), "apps/server/src/office-mcp.ts")],
        cwd: process.cwd(),
        env: {
          ...process.env,
          OPENCREW_WORKSPACE: workspace,
          OPENCREW_DATA_DIR: dir,
          OPENCREW_BROWSER_URL: `http://127.0.0.1:${server.port}`,
          OPENCREW_AGENT_ID: agent.id,
          OPENCREW_BROWSER_TOKEN: "",
        },
      });
      try {
        await officeClient.connect(officeTransport);
        let blockedOfficeMessage = "";
        try {
          const blockedOfficeCall = await officeClient.callTool({
            name: "office_create_pdf",
            arguments: { filePath: "firewall-blocked-office.pdf", title: "Blocked", pages: [{ body: "must not be written" }] },
          });
          assert.equal(blockedOfficeCall.isError, true, "Office MCP must stop when the server firewall denies the file operation");
          blockedOfficeMessage = (blockedOfficeCall.content as Array<{ text: string }>)[0]!.text;
        } catch (error) {
          blockedOfficeMessage = String(error);
        }
        assert.match(blockedOfficeMessage, /test decision/);
        await assert.rejects(access(blockedOfficeFile), "a denied Office MCP action must not create its output");
        assert.equal(calls.at(-1), "office_create_pdf");

        for (const blockedAction of ["redact", "require_approval"] as const) {
          verdict = blockedAction;
          const blockedPath = join(workspace, `firewall-${blockedAction}-office.pdf`);
          let blockedMessage = "";
          try {
            const result = await officeClient.callTool({
              name: "office_create_pdf",
              arguments: { filePath: `firewall-${blockedAction}-office.pdf`, title: "Blocked", pages: [{ body: "must not be written" }] },
            });
            if (result.isError) blockedMessage = (result.content as Array<{ text: string }>)[0]!.text;
          } catch (error) {
            blockedMessage = String(error);
          }
          assert.match(blockedMessage, /test decision/, `${blockedAction} decisions fail closed`);
          await assert.rejects(access(blockedPath), `${blockedAction} must not create an Office output`);
          assert.equal(calls.at(-1), "office_create_pdf");
        }
      } finally {
        await officeClient.close();
      }
      verdict = "deny";
      assert.equal(opens, 0); assert.equal(server.store.craftProjects.length, 0);
      await assert.rejects(
        dispatch({ type: "browser.open", url: "https://example.com" }, server as unknown as Parameters<typeof dispatch>[1]),
        /Browser action blocked/,
        "direct WebSocket dispatch must not bypass browser firewall enforcement",
      );
      await assert.rejects(
        dispatch({ type: "craft.start", agentId: agent.id, target: "https://example.com", question: "Inspect" }, server as unknown as Parameters<typeof dispatch>[1]),
        /Craft inspection blocked/,
        "direct WebSocket dispatch must not bypass Craft target firewall enforcement",
      );
      assert.deepEqual(calls.slice(-2), ["browser_open", "craft_inspect_target"]);
      assert.equal(opens, 0); assert.equal(server.store.craftProjects.length, 0);
      for (const request of [
        { type: "browser.screenshot", tabId: "tab" },
        { type: "browser.waitFor", tabId: "tab", selector: "#private" },
        { type: "browser.content", tabId: "tab" },
        { type: "browser.console", tabId: "tab" },
        { type: "browser.network", tabId: "tab" },
        { type: "browser.humanControl", tabId: "tab", humanControlled: true },
        { type: "browser.inspectPoint", tabId: "tab", point: { x: 10, y: 10 } },
        { type: "browser.status" },
        { type: "browser.tabs" },
      ] as const) {
        await assert.rejects(
          dispatch(request, server as unknown as Parameters<typeof dispatch>[1]),
          /Browser action blocked/,
          `${request.type} must be evaluated before returning browser data or mutating tab state`,
        );
      }
      await assert.rejects(
        dispatch({ type: "computer.action", agentId: agent.id, action: "click", x: 10, y: 10 }, server as unknown as Parameters<typeof dispatch>[1]),
        /Desktop GUI action blocked/,
        "direct WebSocket computer-use actions must be checked before any GUI interaction",
      );
      assert.equal(calls.at(-1), "desktop_gui_action");
      await assert.rejects(
        dispatch({ type: "computer.screen", agentId: agent.id }, server as unknown as Parameters<typeof dispatch>[1]),
        /Desktop frame capture blocked/,
        "direct WebSocket screenshot capture must be checked before reading the native display or workspace",
      );
      assert.equal(calls.at(-1), "computer_screen");
      await assert.rejects(
        dispatch({ type: "computer.status", agentId: agent.id }, server as unknown as Parameters<typeof dispatch>[1]),
        /Desktop status blocked/,
        "direct WebSocket desktop status must be checked before exposing host environment details",
      );
      assert.equal(calls.at(-1), "computer_status");
      const ownCraft = server.store.upsertCraftProject({
        id: "craft_firewall_test", title: "Firewall test", target: "https://example.com", targetType: "web", mode: "clean-room", stage: "study",
        agentId: agent.id, workspaceDir: dir, question: "Inspect safely", evidence: [], unknowns: [], limitations: [],
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
      } as import("@opencrew/contracts").ReaCraftProject);
      await assert.rejects(
        dispatch({ type: "craft.delete", id: ownCraft.id }, server as unknown as Parameters<typeof dispatch>[1]),
        /Craft project deletion blocked/,
        "direct WebSocket Craft deletion must be evaluated before removing the project",
      );
      assert.ok(server.store.craftProject(ownCraft.id), "blocked Craft deletion must leave the project intact");
      await assert.rejects(
        dispatch({ type: "craft.toggleMode", id: ownCraft.id, mode: "deep" }, server as unknown as Parameters<typeof dispatch>[1]),
        /Craft inspection blocked/,
        "re-inspection after a mode change must use the firewall",
      );
      await assert.rejects(
        dispatch({ type: "craft.checkParity", id: ownCraft.id, previewUrl: "https://example.com" }, server as unknown as Parameters<typeof dispatch>[1]),
        /Craft parity check blocked/,
        "direct parity checks must use the firewall",
      );
      assert.deepEqual(calls.slice(-2), ["craft_inspect_target", "craft_check_parity"]);
      assert.equal(server.store.craftProject(ownCraft.id)?.mode, "clean-room", "blocked mode changes do not mutate the project");
      verdict = "redact";
      const redacted = await post("/api/browser/open", { url: "https://example.com" }); assert.equal(redacted.status, 403); assert.match(await redacted.text(), /redaction/); assert.equal(opens, 0);
      const craft = await post("/api/craft/start", { target: "https://example.com", question: "Inspect" }); assert.equal(craft.status, 403); assert.match(await craft.text(), /redaction/);
      const desktopRedacted = await post("/api/desktop/gui-action", { action: "type", text: "unsafe" });
      assert.equal(desktopRedacted.status, 403); assert.match(await desktopRedacted.text(), /redaction/);
      await assert.rejects(
        dispatch({ type: "browser.open", url: "https://example.com" }, server as unknown as Parameters<typeof dispatch>[1]),
        /redaction/,
        "direct browser dispatch must fail closed when argument transformation is required",
      );
      await assert.rejects(
        dispatch({ type: "craft.start", agentId: agent.id, target: "https://example.com", question: "Inspect" }, server as unknown as Parameters<typeof dispatch>[1]),
        /argument redaction/,
        "direct Craft dispatch must fail closed when argument transformation is required",
      );
      assert.equal(opens, 0); assert.equal(server.store.craftProjects.length, 1, "blocked Craft calls do not create projects");
      await assert.rejects(server.vm.exec(agent.id, "echo test"), /redaction/);
      assert.equal((await post("/api/browser/open", { url: "https://example.com", agentId: "agent_other" }, scopedToken, undefined)).status, 403, "body cannot override scoped browser agent");
      assert.equal((await post("/api/browser/open", { url: "https://example.com" }, scopedToken, "agent_other")).status, 403, "header cannot override scoped browser agent");
      assert.equal((await post("/api/vm/get", { agentId: "agent_other" }, scopedToken)).status, 403, "scoped VM token cannot name another agent");
      assert.equal((await post("/api/desktop/open-file", { target: "/tmp/not-opened.txt", agentId: "agent_other" }, scopedToken, undefined)).status, 403, "scoped desktop token cannot name another agent");
      verdict = "allow";
      const previousAgentSUrl = process.env.OPENCREW_AGENT_S_URL;
      process.env.OPENCREW_AGENT_S_URL = "http://user:secret@127.0.0.1:9000/private-path?token=secret";
      try {
        const desktopEnvironment = await fetch(`http://127.0.0.1:${server.port}/api/desktop/environment`, { headers: { authorization: `Bearer ${scopedToken}` } });
        assert.equal(desktopEnvironment.status, 200, "scoped desktop token can inspect its configured local environment");
        const publicEnvironment = await desktopEnvironment.json() as { guiTools: Record<string, unknown>; apps: Record<string, unknown>[] };
        assert.equal(publicEnvironment.guiTools.agentSConfigured, true);
        assert.equal(JSON.stringify(publicEnvironment).includes("secret"), false, "bridge credentials and URL paths are not exposed to MCP callers");
        assert.equal(publicEnvironment.apps.some((app) => "executablePath" in app), false, "host executable paths are not exposed to MCP callers");
      } finally {
        if (previousAgentSUrl === undefined) delete process.env.OPENCREW_AGENT_S_URL;
        else process.env.OPENCREW_AGENT_S_URL = previousAgentSUrl;
      }
      const desktopMcp = server.store.mcpServer("mcp_desktop_control")!;
      assert.equal(desktopMcp.env.OPENCREW_BROWSER_TOKEN, "");
      assert.equal(desktopMcp.env.OPENCREW_DESKTOP_URL, `http://127.0.0.1:${server.port}`);
      const upsertResult = await dispatch({
        type: "mcp.upsert",
        server: {
          ...desktopMcp,
          headers: { Authorization: `Bearer ${tok}` },
          env: { ...desktopMcp.env, OPENCREW_BROWSER_TOKEN: tok, OPENCREW_CONTROL_TOKEN_SCOPED: scopedToken },
        },
      }, server as unknown as Parameters<typeof dispatch>[1]);
      assert.equal(JSON.stringify(upsertResult).includes(tok), false, "WebSocket MCP upsert output cannot echo the master token");
      assert.equal(server.store.mcpServer("mcp_desktop_control")?.env.OPENCREW_BROWSER_TOKEN, "");
      assert.equal(server.store.mcpServer("mcp_desktop_control")?.env.OPENCREW_CONTROL_TOKEN_SCOPED, undefined);
      assert.deepEqual(server.store.mcpServer("mcp_desktop_control")?.headers, {});
      const ownVm = await fetch(`http://127.0.0.1:${server.port}/api/vm/get`, { headers: { authorization: `Bearer ${scopedToken}` } });
      assert.equal(ownVm.status, 200);
      assert.equal((await ownVm.json() as { spec: { agentId: string } }).spec.agentId, agent.id);
      server.store.upsertCraftProject({
        id: "craft_other", title: "Other", target: "https://example.test", targetType: "web", mode: "clean-room", stage: "study",
        agentId: "agent_other", workspaceDir: "/tmp", question: "Inspect", evidence: [], unknowns: [], limitations: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
      } as import("@opencrew/contracts").ReaCraftProject);
      const scopedProjectsResponse = await post("/api/craft/list", {}, scopedToken, undefined);
      assert.equal(scopedProjectsResponse.status, 200);
      const scopedProjects = await scopedProjectsResponse.json() as { projects: { id: string }[] };
      assert.deepEqual(scopedProjects.projects.map((project) => project.id), [ownCraft.id]);
      assert.equal((await post("/api/craft/checkParity", { id: "craft_other" }, scopedToken)).status, 403);
      assert.equal((await post("/api/approvals/create", { agentId: "agent_other", title: "Cross-scope", payloadPreview: "x" }, scopedToken, undefined)).status, 403);
      const approvalResponse = await post("/api/approvals/create", { title: "Own approval", payloadPreview: "review this" }, scopedToken, undefined);
      assert.equal(approvalResponse.status, 200);
      assert.equal((await approvalResponse.json() as { approval: { agentId: string } }).approval.agentId, agent.id);
      assert.equal((await post("/api/openjev/status", {}, scopedToken, undefined)).status, 200);
      assert.equal((await post("/api/openjev/status", { agentId: "agent_other" }, scopedToken, undefined)).status, 403, "OpenJev body cannot override scoped identity");
      assert.equal((await post("/api/openjev/status", {}, scopedToken, "agent_other")).status, 403, "OpenJev header cannot override scoped identity");
      assert.equal((await post("/api/openjev/config", { enabled: false }, scopedToken, undefined)).status, 403, "agent token cannot change global OpenJev config");
      assert.equal((await post("/api/sofa/status", {}, scopedToken, undefined)).status, 200);
      assert.equal((await post("/api/sofa/status", { agentId: "agent_other" }, scopedToken, undefined)).status, 403, "SOFA body cannot override scoped identity");
      assert.equal((await post("/api/sofa/status", {}, scopedToken, "agent_other")).status, 403, "SOFA header cannot override scoped identity");
      assert.equal((await post("/api/sofa/config", { allowPublicWrites: true }, scopedToken, undefined)).status, 403, "agent token cannot change global SOFA policy");
      const scopedCaptureTitle = "Scoped SOFA assignment must remain local";
      const blockedCapture = await post("/api/sofa/capture-skill", { title: scopedCaptureTitle, solution: "Do not attach globally", assignToSeTeam: "false" }, scopedToken, undefined);
      assert.equal(blockedCapture.status, 403, "truthy model arguments cannot trigger cross-agent Skill Factory assignment");
      assert.equal(server.store.skills.some((skill) => skill.name === scopedCaptureTitle), false);
      const securityStatusResponse = await post("/api/security/status", {}, scopedToken, undefined);
      assert.equal(securityStatusResponse.status, 200);
      const scopedSecurityStatus = await securityStatusResponse.json() as Record<string, unknown>;
      assert.equal("config" in scopedSecurityStatus, false, "agent status must not expose fleet-wide security policy");
      assert.equal("auditCount" in scopedSecurityStatus, false, "agent status must not expose global audit volume");
      assert.equal("pins" in scopedSecurityStatus, false, "agent status must not expose fleet-wide MCP pin inventory");
      assert.equal((await post("/api/security/killswitch", { enabled: true }, scopedToken, undefined)).status, 403, "agent token cannot change fleet-wide emergency controls");
      assert.equal(server.store.securityConfig.emergencyKillSwitch, false);
      verdict = "allow";
      assert.equal((await post("/api/browser/open", { url: "https://example.com" })).status, 200); assert.equal(opens, 1);
      assert.equal((await post("/api/browser/open", { url: "https://example.com" }, scopedToken, undefined)).status, 200, "scoped browser token works without a caller-supplied identity header");
      assert.equal(opens, 2);
    } finally { server.store.firewall.evaluateToolCall = original; server.browser.createTabWithChallenge = originalOpen; }
  } finally {
    await server.close(); if (oldDir === undefined) delete process.env.OPENCREW_DATA_DIR; else process.env.OPENCREW_DATA_DIR = oldDir;
    if (oldPause === undefined) delete process.env.OPENCREW_PAUSE_AUTOMATIONS; else process.env.OPENCREW_PAUSE_AUTOMATIONS = oldPause;
    dataPaths(root); await rm(dir, { recursive: true, force: true });
  }
});
