import { existsSync } from "node:fs";
import { readFile, rm } from "node:fs/promises";
import type {
  ComputerUseFrame,
  ComputerUseWindow,
  RecordedSkillStep,
} from "@opencrew/contracts";
import { desktopGuiBridgeOrigin, detectDesktopEnvironment, performDesktopGuiAction, publicDesktopEnvironmentSummary } from "./desktop-control";
import type { Store } from "./store";
import { id } from "./util";
import type { VmService } from "./vm";

interface AgentDesktopSession {
  cursor: { x: number; y: number };
  activeWindowId: string;
  activeApp: string;
  scrollOffset: number;
  selectedFilePath?: string;
  editorLines: string[];
  terminalInput: string;
  customLogs: string[];
  lastActionSummary: string;
}

const FRAME_W = 1280;
const FRAME_H = 760;

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export class ComputerUseService {
  #sessions = new Map<string, AgentDesktopSession>();

  constructor(
    private readonly store: Store,
    private readonly vm?: VmService,
  ) {}

  #session(agentId: string): AgentDesktopSession {
    let s = this.#sessions.get(agentId);
    if (!s) {
      s = {
        cursor: { x: 420, y: 240 },
        activeWindowId: "win_terminal",
        activeApp: "VM Terminal",
        scrollOffset: 0,
        editorLines: ["# Agent Workspace Ready", "Click any file in Explorer or run a command in Terminal."],
        terminalInput: "",
        customLogs: ["[system] Per-agent isolated desktop & VM ready."],
        lastActionSummary: "Desktop ready",
      };
      this.#sessions.set(agentId, s);
    }
    return s;
  }

  async status(agentId: string) {
    const agent = this.store.agent(agentId);
    if (!agent) throw new Error("Agent not found");
    this.#assertFirewallAllowed(agent, "computer_status", {});
    const env = detectDesktopEnvironment();
    const publicEnv = publicDesktopEnvironmentSummary(env);
    const vmState = this.vm ? await this.vm.getVmState(agentId).catch(() => null) : null;
    const mode = env.guiTools.agentSUrl
      ? "agent-s"
      : env.guiTools.uiTarsUrl
        ? "ui-tars"
        : (process.platform === "darwin" && env.guiTools.applescript) ||
            (process.platform === "linux" && env.guiTools.xdotool && Boolean(process.env.DISPLAY)) ||
            process.platform === "win32"
          ? "native-os"
          : "virtual-desktop";

    return {
      agentId: agent.id,
      agentName: agent.name,
      mode,
      platform: publicEnv.platform,
      vmStatus: vmState?.status ?? "stopped",
      guiTools: publicEnv.guiTools,
      apps: publicEnv.apps,
    };
  }

  async captureFrame(agentId: string): Promise<ComputerUseFrame> {
    const agent = this.store.agent(agentId);
    if (!agent) throw new Error("Agent not found");
    this.#assertFirewallAllowed(agent, "computer_screen", { bridgeOrigin: desktopGuiBridgeOrigin() });
    const sess = this.#session(agentId);
    const env = detectDesktopEnvironment();
    const vmState = this.vm ? await this.vm.getVmState(agentId).catch(() => null) : null;
    const files = this.vm
      ? (await this.vm.listFiles(agentId).catch(() => [])).slice(0, 14)
      : [];

    const mode: ComputerUseFrame["mode"] = env.guiTools.agentSUrl
      ? "agent-s"
      : env.guiTools.uiTarsUrl
        ? "ui-tars"
        : (process.platform === "darwin" && env.guiTools.applescript) ||
            (process.platform === "linux" && env.guiTools.xdotool && Boolean(process.env.DISPLAY))
          ? "native-os"
          : "virtual-desktop";

    const vmLogs = (vmState?.recentLogs ?? []).slice(-6).map((l) => `$ ${l.command} -> ${(l.stdout || l.stderr || `exit ${l.exitCode}`).split(/\r?\n/)[0]?.slice(0, 68) ?? ""}`);
    const recentLogs = [...sess.customLogs.slice(-4), ...vmLogs].slice(-8);

    const windows: ComputerUseWindow[] = [
      {
        id: "win_files",
        title: "Workspace Explorer",
        app: "Files",
        bounds: { x: 24, y: 58, width: 320, height: 616 },
        focused: sess.activeWindowId === "win_files",
        kind: "files",
        lines: files.slice(sess.scrollOffset, sess.scrollOffset + 12).map((f) => `${f.dir ? "📁" : "📄"} ${f.name}`),
      },
      {
        id: "win_terminal",
        title: `${agent.name} · Isolated VM Terminal`,
        app: "VM Terminal",
        bounds: { x: 360, y: 58, width: 520, height: 344 },
        focused: sess.activeWindowId === "win_terminal",
        kind: "terminal",
        lines: recentLogs,
      },
      {
        id: "win_editor",
        title: sess.selectedFilePath ? `Editor — ${sess.selectedFilePath}` : "Workspace Scratchpad / Viewer",
        app: "Editor",
        bounds: { x: 360, y: 416, width: 520, height: 258 },
        focused: sess.activeWindowId === "win_editor",
        kind: "editor",
        lines: sess.editorLines.slice(0, 10),
      },
      {
        id: "win_apps",
        title: "Local Apps & Knowledge Tools",
        app: "Apps Dock",
        bounds: { x: 896, y: 58, width: 360, height: 616 },
        focused: sess.activeWindowId === "win_apps",
        kind: "app",
        lines: env.apps.map((a) => `${a.installed ? "●" : "○"} ${a.name}`),
      },
    ];

    // Try real OS screenshot if native GUI mode is active on macOS/Linux X11
    let nativePngDataUrl: string | null = null;
    if (mode === "native-os" && process.platform === "darwin") {
      try {
        const res = await performDesktopGuiAction({
          action: "screenshot",
          workspacePath: agent.workspacePath,
        });
        const p = typeof res.path === "string" ? res.path : "";
        if (p && existsSync(p)) {
          const buf = await readFile(p);
          nativePngDataUrl = `data:image/png;base64,${buf.toString("base64")}`;
          await rm(p, { force: true }).catch(() => undefined);
        }
      } catch {
        nativePngDataUrl = null;
      }
    }

    const dataUrl =
      nativePngDataUrl ??
      this.#renderVirtualDesktopSvg({
        agentName: agent.name,
        hostname: vmState?.spec.hostname ?? `vm-${agent.id.slice(-6)}`,
        vmStatus: vmState?.status ?? "stopped",
        sess,
        windows,
      });

    return {
      agentId: agent.id,
      agentName: agent.name,
      width: FRAME_W,
      height: FRAME_H,
      mode,
      platform: env.platform,
      vmStatus: vmState?.status ?? "stopped",
      cursor: { ...sess.cursor },
      activeWindowId: sess.activeWindowId,
      activeApp: sess.activeApp,
      windows,
      detectedApps: env.apps.map((a) => ({
        id: a.id,
        name: a.name,
        installed: a.installed,
        category: a.category,
      })),
      recentLogs,
      workspaceFiles: files.map((f) => ({ name: f.name, path: f.path, dir: f.dir, size: f.size })),
      dataUrl,
      capturedAt: new Date().toISOString(),
      lastActionSummary: sess.lastActionSummary,
    };
  }

  #assertFirewallAllowed(agent: NonNullable<ReturnType<Store["agent"]>>, toolName: string, arguments_: unknown): void {
    const decision = this.store.firewall.evaluateToolCall({
      agentId: agent.id,
      toolName,
      serverId: "mcp_desktop_control",
      arguments: arguments_,
      agentEgressAllowlist: agent.egressAllowlist,
    });
    const label = toolName === "desktop_gui_action" ? "Desktop GUI action" : toolName === "computer_status" ? "Desktop status" : "Desktop frame capture";
    if (!decision.allowed) throw new Error(`${label} blocked: ${decision.reason}`);
    if (decision.action === "redact") {
      throw new Error(`${label} requires argument redaction, which cannot be applied safely. Review and revise it before retrying.`);
    }
  }

  #renderVirtualDesktopSvg(input: {
    agentName: string;
    hostname: string;
    vmStatus: string;
    sess: AgentDesktopSession;
    windows: ComputerUseWindow[];
  }): string {
    const winSvg = input.windows
      .map((w) => {
        const stroke = w.focused ? "#8b5cf6" : "#334155";
        const strokeW = w.focused ? 2 : 1;
        const headerFill = w.focused ? "#1e1b4b" : "#111827";
        const lines = (w.lines ?? []).slice(0, 11);
        const linesSvg = lines
          .map((line, idx) => {
            const ly = w.bounds.y + 58 + idx * 21;
            const clipped = line.slice(0, w.kind === "files" ? 30 : 54);
            return `<text x="${w.bounds.x + 14}" y="${ly}" fill="#cbd5e1" font-family="ui-monospace, SFMono-Regular, monospace" font-size="12">${escapeXml(clipped)}</text>`;
          })
          .join("");

        return `
          <g>
            <rect x="${w.bounds.x}" y="${w.bounds.y}" width="${w.bounds.width}" height="${w.bounds.height}" rx="12" fill="#0b1020" stroke="${stroke}" stroke-width="${strokeW}" />
            <rect x="${w.bounds.x}" y="${w.bounds.y}" width="${w.bounds.width}" height="32" rx="12" fill="${headerFill}" />
            <circle cx="${w.bounds.x + 18}" cy="${w.bounds.y + 16}" r="4.5" fill="#fb7185" />
            <circle cx="${w.bounds.x + 34}" cy="${w.bounds.y + 16}" r="4.5" fill="#fbbf24" />
            <circle cx="${w.bounds.x + 50}" cy="${w.bounds.y + 16}" r="4.5" fill="#34d399" />
            <text x="${w.bounds.x + 68}" y="${w.bounds.y + 20}" fill="#e2e8f0" font-family="system-ui, sans-serif" font-size="12" font-weight="600">${escapeXml(w.title)}</text>
            ${linesSvg}
          </g>`;
      })
      .join("");

    const promptBar = input.sess.terminalInput
      ? `<text x="374" y="384" fill="#34d399" font-family="ui-monospace, monospace" font-size="12">&gt; ${escapeXml(input.sess.terminalInput.slice(-46))}_</text>`
      : `<text x="374" y="384" fill="#64748b" font-family="ui-monospace, monospace" font-size="12">&gt; type command or click any window/file…</text>`;

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${FRAME_W}" height="${FRAME_H}" viewBox="0 0 ${FRAME_W} ${FRAME_H}">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#070a14"/>
          <stop offset="100%" stop-color="#0f172a"/>
        </linearGradient>
      </defs>
      <rect width="${FRAME_W}" height="${FRAME_H}" fill="url(#bg)"/>
      <!-- Top Desktop Bar -->
      <rect x="0" y="0" width="${FRAME_W}" height="38" fill="#090d19"/>
      <line x1="0" y1="38" x2="${FRAME_W}" y2="38" stroke="#1e293b" stroke-width="1"/>
      <circle cx="20" cy="19" r="5" fill="${input.vmStatus === "running" ? "#10b981" : "#f59e0b"}"/>
      <text x="34" y="23" fill="#f8fafc" font-family="system-ui, sans-serif" font-size="13" font-weight="600">${escapeXml(input.agentName)} Desktop (${escapeXml(input.hostname)})</text>
      <text x="${FRAME_W - 24}" y="23" text-anchor="end" fill="#94a3b8" font-family="ui-monospace, monospace" font-size="11">${escapeXml(input.sess.lastActionSummary.slice(0, 56))}</text>
      ${winSvg}
      ${promptBar}
      <!-- Bottom Taskbar -->
      <rect x="0" y="${FRAME_H - 42}" width="${FRAME_W}" height="42" fill="#090d19"/>
      <line x1="0" y1="${FRAME_H - 42}" x2="${FRAME_W}" y2="${FRAME_H - 42}" stroke="#1e293b" stroke-width="1"/>
      <rect x="24" y="${FRAME_H - 33}" width="110" height="24" rx="7" fill="#1e293b"/>
      <text x="79" y="${FRAME_H - 17}" text-anchor="middle" fill="#e2e8f0" font-family="system-ui, sans-serif" font-size="11" font-weight="600">Files</text>
      <rect x="144" y="${FRAME_H - 33}" width="120" height="24" rx="7" fill="#312e81"/>
      <text x="204" y="${FRAME_H - 17}" text-anchor="middle" fill="#e2e8f0" font-family="system-ui, sans-serif" font-size="11" font-weight="600">Terminal</text>
      <rect x="274" y="${FRAME_H - 33}" width="110" height="24" rx="7" fill="#1e293b"/>
      <text x="329" y="${FRAME_H - 17}" text-anchor="middle" fill="#e2e8f0" font-family="system-ui, sans-serif" font-size="11" font-weight="600">Editor</text>
      <rect x="394" y="${FRAME_H - 33}" width="120" height="24" rx="7" fill="#1e293b"/>
      <text x="454" y="${FRAME_H - 17}" text-anchor="middle" fill="#e2e8f0" font-family="system-ui, sans-serif" font-size="11" font-weight="600">Local Apps</text>
      <!-- Live Cursor -->
      <g transform="translate(${Math.round(input.sess.cursor.x)}, ${Math.round(input.sess.cursor.y)})">
        <circle cx="0" cy="0" r="11" fill="none" stroke="#f43f5e" stroke-width="1.5" stroke-opacity="0.75"/>
        <path d="M0,0 L0,16 L4,12 L8,19 L11,17 L7,10 L13,10 Z" fill="#ffffff" stroke="#0f172a" stroke-width="1.2"/>
      </g>
    </svg>`;

    return `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`;
  }

  /**
   * Lightweight spatial Visioning inspector: identifies window/control/file under cursor (x, y).
   */
  async inspectPoint(agentId: string, point: { x: number; y: number }): Promise<{
    windowId: string;
    appName: string;
    controlLabel: string;
    kind: RecordedSkillStep["kind"];
    path?: string;
    confidence: number;
  }> {
    const frame = await this.captureFrame(agentId);
    const x = Math.max(0, Math.min(FRAME_W, Math.round(point.x)));
    const y = Math.max(0, Math.min(FRAME_H, Math.round(point.y)));
    const hitWin = frame.windows.find(
      (w) => x >= w.bounds.x && x <= w.bounds.x + w.bounds.width && y >= w.bounds.y && y <= w.bounds.y + w.bounds.height,
    );

    if (hitWin) {
      const rowIdx = Math.floor((y - (hitWin.bounds.y + 42)) / 21);
      if (hitWin.kind === "files" && rowIdx >= 0 && rowIdx < frame.workspaceFiles.length) {
        const f = frame.workspaceFiles[rowIdx]!;
        return {
          windowId: hitWin.id,
          appName: "Files",
          controlLabel: f.name,
          kind: "file",
          path: f.path,
          confidence: 0.94,
        };
      }
      if (hitWin.kind === "app" && rowIdx >= 0 && rowIdx < frame.detectedApps.length) {
        const app = frame.detectedApps[rowIdx]!;
        return {
          windowId: hitWin.id,
          appName: app.name,
          controlLabel: `Open ${app.name}`,
          kind: "window",
          confidence: 0.91,
        };
      }
      return {
        windowId: hitWin.id,
        appName: hitWin.app,
        controlLabel: hitWin.title,
        kind: "click",
        confidence: 0.89,
      };
    }

    return {
      windowId: "desktop",
      appName: "Desktop",
      controlLabel: `Desktop (${x}, ${y})`,
      kind: "click",
      confidence: 0.78,
    };
  }

  async performAction(
    agentId: string,
    input: {
      action:
        | "click"
        | "double_click"
        | "type"
        | "hotkey"
        | "scroll"
        | "focus_window"
        | "open_app"
        | "command"
        | "read_file";
      x?: number;
      y?: number;
      text?: string;
      keys?: string[];
      windowTitle?: string;
      appName?: string;
      deltaY?: number;
      command?: string;
      path?: string;
    },
  ): Promise<{ frame: ComputerUseFrame; recordedStep: RecordedSkillStep; commandResult?: unknown }> {
    const agent = this.store.agent(agentId);
    if (!agent) throw new Error("Agent not found");
    const sess = this.#session(agentId);
    const stamp = new Date().toISOString();
    let commandResult: unknown;
    let recordedStep: RecordedSkillStep;

    // Evaluate every computer-use interaction, not only when a bridge/display
    // environment variable happens to be set. A typed newline may become a VM
    // command, and native bridges can be configured after process startup.
    const desktopInteractions = new Set(["click", "double_click", "type", "hotkey", "scroll", "focus_window", "open_app"]);
    if (desktopInteractions.has(input.action)) {
      this.#assertFirewallAllowed(agent, "desktop_gui_action", {
        ...input,
        bridgeOrigin: desktopGuiBridgeOrigin(),
      });
    }

    // The returned frame can contain workspace listings/logs or an OS screenshot.
    // Authorize capture and the configured bridge destination before side effects.
    this.#assertFirewallAllowed(agent, "computer_screen", { bridgeOrigin: desktopGuiBridgeOrigin() });

    if (
      (input.action === "click" || input.action === "type" || input.action === "hotkey") &&
      (process.env.OPENCREW_AGENT_S_URL || process.env.OPENCREW_UI_TARS_URL || process.env.DISPLAY)
    ) {
      await performDesktopGuiAction({
        action: input.action,
        x: input.x,
        y: input.y,
        text: input.text,
        keys: input.keys,
        workspacePath: agent.workspacePath,
      }).catch(() => undefined);
    }

    if (input.action === "click" || input.action === "double_click") {
      const x = Math.round(input.x ?? sess.cursor.x);
      const y = Math.round(input.y ?? sess.cursor.y);
      sess.cursor = { x, y };
      const hit = await this.inspectPoint(agentId, { x, y });
      sess.activeWindowId = hit.windowId;
      sess.activeApp = hit.appName;

      if (hit.path && this.vm) {
        sess.selectedFilePath = hit.path;
        const fileRes = await this.vm.readFile(agentId, hit.path).catch(() => null);
        if (fileRes && "content" in fileRes && typeof fileRes.content === "string") {
          sess.editorLines = fileRes.content.split(/\r?\n/).slice(0, 14);
          sess.activeWindowId = "win_editor";
        }
      }
      sess.lastActionSummary = `${input.action === "double_click" ? "Double-click" : "Click"} ${hit.controlLabel} (${x},${y})`;
      recordedStep = {
        id: id("cstep"),
        order: 1,
        kind: hit.path ? "file" : input.action === "double_click" ? "double_click" : "click",
        title: `${input.action === "double_click" ? "Double-click" : "Click"} ${hit.controlLabel}`,
        appName: hit.appName,
        selector: hit.controlLabel,
        path: hit.path,
        x,
        y,
        confidence: hit.confidence,
        at: stamp,
      };
    } else if (input.action === "type") {
      const txt = input.text ?? "";
      if (sess.activeWindowId === "win_terminal" || !sess.selectedFilePath) {
        if (txt.endsWith("\n") && txt.trim()) {
          const cmd = `${sess.terminalInput}${txt.trim()}`;
          sess.terminalInput = "";
          if (this.vm) {
            commandResult = await this.vm.exec(agentId, cmd).catch((err) => ({ ok: false, error: String(err) }));
          }
          sess.customLogs.push(`$ ${cmd}`);
          sess.lastActionSummary = `Typed & executed: ${cmd.slice(0, 48)}`;
        } else {
          sess.terminalInput += txt;
          sess.lastActionSummary = `Typed "${txt.slice(0, 32)}" in ${sess.activeApp}`;
        }
      } else {
        sess.editorLines = [...sess.editorLines, txt];
        sess.lastActionSummary = `Typed into ${sess.selectedFilePath}`;
      }
      recordedStep = {
        id: id("cstep"),
        order: 1,
        kind: "type",
        title: `Type "${txt.slice(0, 48)}" in ${sess.activeApp}`,
        text: txt,
        appName: sess.activeApp,
        selector: sess.selectedFilePath ?? sess.activeWindowId,
        at: stamp,
      };
    } else if (input.action === "hotkey") {
      const keys = input.keys?.length ? input.keys : ["Ctrl", "S"];
      const combo = keys.join("+");
      sess.customLogs.push(`[hotkey] ${combo} on ${sess.activeApp}`);
      sess.lastActionSummary = `Hotkey ${combo}`;
      recordedStep = {
        id: id("cstep"),
        order: 1,
        kind: "hotkey",
        title: `Press hotkey ${combo}`,
        text: combo,
        appName: sess.activeApp,
        at: stamp,
      };
    } else if (input.action === "scroll") {
      const delta = Math.round(input.deltaY ?? 120);
      sess.scrollOffset = Math.max(0, sess.scrollOffset + (delta > 0 ? 2 : -2));
      sess.lastActionSummary = `Scrolled ${delta > 0 ? "down" : "up"} in ${sess.activeApp}`;
      recordedStep = {
        id: id("cstep"),
        order: 1,
        kind: "scroll",
        title: `Scroll ${delta > 0 ? "down" : "up"} in ${sess.activeApp}`,
        detail: `deltaY=${delta}`,
        appName: sess.activeApp,
        at: stamp,
      };
    } else if (input.action === "focus_window" || input.action === "open_app") {
      const app = (input.appName || input.windowTitle || "VM Terminal").trim();
      sess.activeApp = app;
      if (/file|explorer/i.test(app)) sess.activeWindowId = "win_files";
      else if (/editor|code|note/i.test(app)) sess.activeWindowId = "win_editor";
      else if (/app|photoshop|word|excel|premiere/i.test(app)) sess.activeWindowId = "win_apps";
      else sess.activeWindowId = "win_terminal";
      sess.customLogs.push(`[window] Focused ${app}`);
      sess.lastActionSummary = `Opened / focused ${app}`;
      recordedStep = {
        id: id("cstep"),
        order: 1,
        kind: "window",
        title: `Open/focus ${app}`,
        appName: app,
        at: stamp,
      };
    } else if (input.action === "read_file" && input.path && this.vm) {
      sess.selectedFilePath = input.path;
      sess.activeWindowId = "win_editor";
      sess.activeApp = "Editor";
      const fileRes = await this.vm.readFile(agentId, input.path).catch(() => null);
      if (fileRes && "content" in fileRes && typeof fileRes.content === "string") {
        sess.editorLines = fileRes.content.split(/\r?\n/).slice(0, 14);
      }
      sess.lastActionSummary = `Opened file ${input.path}`;
      recordedStep = {
        id: id("cstep"),
        order: 1,
        kind: "file",
        title: `Open local file ${input.path}`,
        path: input.path,
        appName: "Editor",
        at: stamp,
      };
    } else {
      const cmd = (input.command || "pwd").trim();
      sess.activeWindowId = "win_terminal";
      sess.activeApp = "VM Terminal";
      if (this.vm) {
        commandResult = await this.vm.exec(agentId, cmd);
      }
      sess.customLogs.push(`$ ${cmd}`);
      sess.lastActionSummary = `Executed: ${cmd.slice(0, 48)}`;
      recordedStep = {
        id: id("cstep"),
        order: 1,
        kind: "command",
        title: `Run command: ${cmd}`,
        text: cmd,
        appName: "VM Terminal",
        at: stamp,
      };
    }

    const frame = await this.captureFrame(agentId);
    return { frame, recordedStep, commandResult };
  }
}
