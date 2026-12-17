import { execFile } from "node:child_process";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { resolveRealPathInsideRoot } from "./path-safety";
import { mcpEnvironmentWithoutControlCredentials } from "./providers/mcp-config";

const execFileAsync = promisify(execFile);
const hostCommandEnvironment = () => mcpEnvironmentWithoutControlCredentials(process.env);

function encodePowerShellUtf16(script: string): string {
  return Buffer.from(script, "utf16le").toString("base64");
}

export interface DesktopAppDescriptor {
  id: string;
  name: string;
  category: "office" | "creative" | "browser" | "utility";
  installed: boolean;
  executablePath?: string;
  automationMode: "native-com-applescript" | "extendscript-jsx-mcp" | "cdp-playwright" | "os-gui";
}

export interface DesktopEnvironmentSummary {
  platform: NodeJS.Platform;
  arch: string;
  hostname: string;
  guiTools: {
    applescript: boolean;
    powershell: boolean;
    xdotool: boolean;
    wmctrl: boolean;
    agentSUrl?: string;
    uiTarsUrl?: string;
  };
  apps: DesktopAppDescriptor[];
}

function commandExistsSync(bin: string): string | undefined {
  const pathEnv = process.env.PATH ?? "";
  const sep = process.platform === "win32" ? ";" : ":";
  const exts = process.platform === "win32" ? [".exe", ".cmd", ".bat", ""] : [""];
  for (const dir of pathEnv.split(sep).filter(Boolean)) {
    for (const ext of exts) {
      const candidate = path.join(dir, `${bin}${ext}`);
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  return undefined;
}

function firstExistingPath(candidates: string[]): string | undefined {
  for (const p of candidates) {
    if (p && fs.existsSync(p)) return p;
  }
  return undefined;
}

export function publicDesktopEnvironmentSummary(env: DesktopEnvironmentSummary = detectDesktopEnvironment()) {
  return {
    platform: env.platform,
    arch: env.arch,
    guiTools: {
      applescript: env.guiTools.applescript,
      powershell: env.guiTools.powershell,
      xdotool: env.guiTools.xdotool,
      wmctrl: env.guiTools.wmctrl,
      agentSConfigured: Boolean(env.guiTools.agentSUrl),
      uiTarsConfigured: Boolean(env.guiTools.uiTarsUrl),
    },
    // Executable paths, hostnames, and bridge URLs may disclose private system
    // details or credentials; public callers only need availability metadata.
    apps: env.apps.map(({ id, name, category, installed, automationMode }) => ({
      id, name, category, installed, automationMode,
    })),
  };
}

export function detectDesktopEnvironment(): DesktopEnvironmentSummary {
  const p = process.platform;
  const programFiles = process.env.ProgramFiles ?? "C:\\Program Files";

  const photoshopPath =
    p === "darwin"
      ? firstExistingPath([
          "/Applications/Adobe Photoshop 2026/Adobe Photoshop 2026.app",
          "/Applications/Adobe Photoshop 2025/Adobe Photoshop 2025.app",
          "/Applications/Adobe Photoshop 2024/Adobe Photoshop 2024.app",
        ])
      : p === "win32"
        ? firstExistingPath([
            path.join(programFiles, "Adobe", "Adobe Photoshop 2026", "Photoshop.exe"),
            path.join(programFiles, "Adobe", "Adobe Photoshop 2025", "Photoshop.exe"),
            path.join(programFiles, "Adobe", "Adobe Photoshop 2024", "Photoshop.exe"),
          ])
        : undefined;

  const premierePath =
    p === "darwin"
      ? firstExistingPath([
          "/Applications/Adobe Premiere Pro 2026/Adobe Premiere Pro 2026.app",
          "/Applications/Adobe Premiere Pro 2025/Adobe Premiere Pro 2025.app",
          "/Applications/Adobe Premiere Pro 2024/Adobe Premiere Pro 2024.app",
        ])
      : p === "win32"
        ? firstExistingPath([
            path.join(programFiles, "Adobe", "Adobe Premiere Pro 2026", "Adobe Premiere Pro.exe"),
            path.join(programFiles, "Adobe", "Adobe Premiere Pro 2025", "Adobe Premiere Pro.exe"),
          ])
        : undefined;

  const illustratorPath =
    p === "darwin"
      ? firstExistingPath([
          "/Applications/Adobe Illustrator 2026/Adobe Illustrator.app",
          "/Applications/Adobe Illustrator 2025/Adobe Illustrator.app",
        ])
      : p === "win32"
        ? firstExistingPath([
            path.join(programFiles, "Adobe", "Adobe Illustrator 2026", "Support Files", "Contents", "Windows", "Illustrator.exe"),
          ])
        : undefined;

  const wordPath =
    p === "darwin"
      ? firstExistingPath(["/Applications/Microsoft Word.app"])
      : p === "win32"
        ? firstExistingPath([path.join(programFiles, "Microsoft Office", "root", "Office16", "WINWORD.EXE")])
        : commandExistsSync("lowriter") ?? commandExistsSync("libreoffice");

  const excelPath =
    p === "darwin"
      ? firstExistingPath(["/Applications/Microsoft Excel.app"])
      : p === "win32"
        ? firstExistingPath([path.join(programFiles, "Microsoft Office", "root", "Office16", "EXCEL.EXE")])
        : commandExistsSync("localc") ?? commandExistsSync("libreoffice");

  const pptxPath =
    p === "darwin"
      ? firstExistingPath(["/Applications/Microsoft PowerPoint.app"])
      : p === "win32"
        ? firstExistingPath([path.join(programFiles, "Microsoft Office", "root", "Office16", "POWERPNT.EXE")])
        : commandExistsSync("loimpress") ?? commandExistsSync("libreoffice");

  const chromePath =
    commandExistsSync("google-chrome") ??
    commandExistsSync("chromium") ??
    commandExistsSync("chromium-browser") ??
    (p === "darwin" ? firstExistingPath(["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"]) : undefined);

  const ffmpegPath = commandExistsSync("ffmpeg");

  const apps: DesktopAppDescriptor[] = [
    {
      id: "photoshop",
      name: "Adobe Photoshop",
      category: "creative",
      installed: Boolean(photoshopPath),
      executablePath: photoshopPath,
      automationMode: "extendscript-jsx-mcp",
    },
    {
      id: "premiere",
      name: "Adobe Premiere Pro",
      category: "creative",
      installed: Boolean(premierePath),
      executablePath: premierePath,
      automationMode: "extendscript-jsx-mcp",
    },
    {
      id: "illustrator",
      name: "Adobe Illustrator",
      category: "creative",
      installed: Boolean(illustratorPath),
      executablePath: illustratorPath,
      automationMode: "extendscript-jsx-mcp",
    },
    {
      id: "word",
      name: "Microsoft Word / LibreOffice Writer",
      category: "office",
      installed: Boolean(wordPath),
      executablePath: wordPath,
      automationMode: "native-com-applescript",
    },
    {
      id: "excel",
      name: "Microsoft Excel / LibreOffice Calc",
      category: "office",
      installed: Boolean(excelPath),
      executablePath: excelPath,
      automationMode: "native-com-applescript",
    },
    {
      id: "powerpoint",
      name: "Microsoft PowerPoint / LibreOffice Impress",
      category: "office",
      installed: Boolean(pptxPath),
      executablePath: pptxPath,
      automationMode: "native-com-applescript",
    },
    {
      id: "browser",
      name: "Chromium / Virtual Browser",
      category: "browser",
      installed: Boolean(chromePath),
      executablePath: chromePath,
      automationMode: "cdp-playwright",
    },
    {
      id: "ffmpeg",
      name: "FFmpeg Media Engine",
      category: "creative",
      installed: Boolean(ffmpegPath),
      executablePath: ffmpegPath,
      automationMode: "os-gui",
    },
  ];

  return {
    platform: p,
    arch: process.arch,
    hostname: os.hostname(),
    guiTools: {
      applescript: p === "darwin" && Boolean(commandExistsSync("osascript")),
      powershell: p === "win32" || Boolean(commandExistsSync("pwsh")),
      xdotool: Boolean(commandExistsSync("xdotool")),
      wmctrl: Boolean(commandExistsSync("wmctrl")),
      agentSUrl: process.env.OPENCREW_AGENT_S_URL || undefined,
      uiTarsUrl: process.env.OPENCREW_UI_TARS_URL || undefined,
    },
    apps,
  };
}

export async function openLocalFileOrApp(input: {
  target: string;
  appName?: string;
  workspacePath?: string;
}): Promise<{ ok: boolean; platform: NodeJS.Platform; detail: string }> {
  let cleanTarget = input.target.trim();
  if (!cleanTarget || /[\x00-\x1f\x7f]/.test(cleanTarget)) {
    throw new Error("Invalid target path or URL");
  }
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(cleanTarget) && !/^[a-zA-Z]:[\\/]/.test(cleanTarget)) {
    if (!/^https?:\/\//i.test(cleanTarget)) {
      throw new Error("Only local files or http(s) URLs may be opened");
    }
  } else if (input.workspacePath) {
    cleanTarget = await resolveRealPathInsideRoot(input.workspacePath, cleanTarget);
  }
  const cleanAppName = input.appName?.trim();
  if (cleanAppName && (/[\x00-\x1f\x7f]/.test(cleanAppName) || !/^[a-zA-Z0-9 ._-]{1,80}$/.test(cleanAppName))) {
    throw new Error("Invalid desktop application name");
  }
  const p = process.platform;

  try {
    if (p === "darwin") {
      const args = cleanAppName ? ["-a", cleanAppName, cleanTarget] : [cleanTarget];
      await execFileAsync("open", args, { timeout: 10_000, env: hostCommandEnvironment() });
    } else if (p === "win32") {
      const psScript = cleanAppName
        ? `Start-Process -FilePath '${cleanAppName.replace(/'/g, "''")}' -ArgumentList '${cleanTarget.replace(/'/g, "''")}'`
        : `Start-Process -FilePath '${cleanTarget.replace(/'/g, "''")}'`;
      await execFileAsync("powershell.exe", ["-NoProfile", "-EncodedCommand", encodePowerShellUtf16(psScript)], {
        timeout: 10_000,
        env: hostCommandEnvironment(),
      });
    } else {
      await execFileAsync("xdg-open", [cleanTarget], { timeout: 10_000, env: hostCommandEnvironment() });
    }
    return {
      ok: true,
      platform: p,
      detail: `Opened "${cleanTarget}"${cleanAppName ? ` in ${cleanAppName}` : ""}.`,
    };
  } catch (err) {
    return {
      ok: false,
      platform: p,
      detail: err instanceof Error ? err.message : String(err),
    };
  }
}

export type CreativeAppTarget = "photoshop" | "premiere" | "illustrator" | "word" | "excel";

/**
 * Generates and runs (or prepares if headless) a native desktop automation script for
 * Photoshop / Premiere Pro (ExtendScript JSX), Word / Excel (AppleScript / PowerShell COM).
 */
export async function runDesktopAppScript(input: {
  app: CreativeAppTarget;
  script: string;
  workspacePath?: string;
  dryRun?: boolean;
}): Promise<{
  ok: boolean;
  executed: boolean;
  app: CreativeAppTarget;
  scriptFile: string;
  stdout?: string;
  stderr?: string;
  note?: string;
}> {
  const wsDir = input.workspacePath ? path.resolve(input.workspacePath) : os.tmpdir();
  const scriptsDir = path.join(wsDir, ".desktop-scripts");
  await fsp.mkdir(scriptsDir, { recursive: true });

  const isAdobe = input.app === "photoshop" || input.app === "premiere" || input.app === "illustrator";
  const ext = isAdobe ? ".jsx" : process.platform === "darwin" ? ".applescript" : ".ps1";
  const scriptFile = path.join(scriptsDir, `${input.app}-${Date.now()}${ext}`);
  await fsp.writeFile(scriptFile, input.script, "utf8");

  if (input.dryRun) {
    return {
      ok: true,
      executed: false,
      app: input.app,
      scriptFile,
      note: "Dry-run mode: automation script staged cleanly in workspace.",
    };
  }

  const envSummary = detectDesktopEnvironment();
  const appMeta = envSummary.apps.find((a) => a.id === input.app);

  if (process.platform === "darwin" && envSummary.guiTools.applescript) {
    try {
      const safeApp = (appMeta?.name ?? input.app).replace(/[\x00-\x1f\x7f"\\]/g, "");
      const safeScriptPath = scriptFile.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
      const appleCmd = isAdobe
        ? `tell application "${safeApp}" to do javascript file "${safeScriptPath}"`
        : "";
      const args = isAdobe ? ["-e", appleCmd] : [scriptFile];
      const { stdout, stderr } = await execFileAsync("osascript", args, { timeout: 25_000, env: hostCommandEnvironment() });
      return { ok: true, executed: true, app: input.app, scriptFile, stdout: stdout.trim(), stderr: stderr.trim() };
    } catch (err) {
      return {
        ok: false,
        executed: false,
        app: input.app,
        scriptFile,
        stderr: err instanceof Error ? err.message : String(err),
      };
    }
  }

  if (process.platform === "win32") {
    try {
      const args = isAdobe
        ? [
            "-NoProfile",
            "-EncodedCommand",
            encodePowerShellUtf16(
              `$app = New-Object -ComObject ${input.app === "photoshop" ? "Photoshop.Application" : input.app === "illustrator" ? "Illustrator.Application" : "PremierePro.Application"}; $app.DoJavaScriptFile('${scriptFile.replace(/'/g, "''")}')`,
            ),
          ]
        : ["-NoProfile", "-File", scriptFile];
      const { stdout, stderr } = await execFileAsync("powershell.exe", args, {
        timeout: 25_000,
        env: hostCommandEnvironment(),
      });
      return { ok: true, executed: true, app: input.app, scriptFile, stdout: stdout.trim(), stderr: stderr.trim() };
    } catch (err) {
      return {
        ok: false,
        executed: false,
        app: input.app,
        scriptFile,
        stderr: err instanceof Error ? err.message : String(err),
      };
    }
  }

  return {
    ok: true,
    executed: false,
    app: input.app,
    scriptFile,
    note:
      `Staged ${input.app} script at ${scriptFile}. Local host is ${process.platform}; execute on a macOS/Windows workstation with ${appMeta?.name ?? input.app} installed, or connect Agent-S / UI-TARS GUI bridge (OPENCREW_AGENT_S_URL / OPENCREW_UI_TARS_URL).`,
  };
}

export interface DesktopGuiActionInput {
  action: "list_windows" | "focus_window" | "screenshot" | "click" | "type" | "hotkey" | "scroll";
  x?: number;
  y?: number;
  text?: string;
  keys?: string[];
  windowTitle?: string;
  deltaY?: number;
  outputPath?: string;
  workspacePath?: string;
}

/** Returns only the bridge origin (never path, userinfo, query or fragment) for firewall egress checks. */
export function desktopGuiBridgeOrigin(): string | undefined {
  const raw = process.env.OPENCREW_AGENT_S_URL || process.env.OPENCREW_UI_TARS_URL;
  if (!raw) return undefined;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.origin : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Executes GUI actions via native OS tools (macOS osascript/screencapture, Windows PowerShell,
 * Linux xdotool/wmctrl) OR forwards to Agent-S (Apache 2.0) / UI-TARS-desktop (Apache 2.0) HTTP bridge.
 */
export async function performDesktopGuiAction(input: DesktopGuiActionInput): Promise<Record<string, unknown>> {
  const env = detectDesktopEnvironment();
  const remoteBridge = env.guiTools.agentSUrl ?? env.guiTools.uiTarsUrl;
  if (remoteBridge) {
    const parsedBridge = new URL(remoteBridge);
    if (parsedBridge.protocol !== "http:" && parsedBridge.protocol !== "https:") {
      throw new Error("GUI bridge URL must use http or https");
    }
    const res = await fetch(`${remoteBridge.replace(/\/+$/, "")}/v1/desktop/action`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
      signal: AbortSignal.timeout(15_000),
    });
    const body = await res.json().catch(() => ({ ok: res.ok }));
    return { ok: res.ok, bridge: remoteBridge, result: body };
  }

  if (process.platform === "linux" && env.guiTools.xdotool && process.env.DISPLAY) {
    if (input.action === "list_windows") {
      const { stdout } = await execFileAsync("xdotool", ["search", "--onlyvisible", "--name", "."], { timeout: 5_000, env: hostCommandEnvironment() }).catch(() => ({ stdout: "" }));
      return { ok: true, windows: stdout.trim().split(/\s+/).filter(Boolean) };
    }
    if (input.action === "click" && Number.isFinite(input.x) && Number.isFinite(input.y)) {
      await execFileAsync("xdotool", ["mousemove", String(Math.round(input.x!)), String(Math.round(input.y!)), "click", "1"], { timeout: 5_000, env: hostCommandEnvironment() });
      return { ok: true, clicked: { x: Math.round(input.x!), y: Math.round(input.y!) } };
    }
    if (input.action === "type" && input.text) {
      await execFileAsync("xdotool", ["type", "--delay", "12", input.text], { timeout: 10_000, env: hostCommandEnvironment() });
      return { ok: true, typedLength: input.text.length };
    }
    if (input.action === "hotkey" && input.keys?.length) {
      const safeKeys = input.keys.map((k) => k.replace(/[^a-zA-Z0-9_+-]/g, "")).filter(Boolean);
      if (safeKeys.length === 0) throw new Error("Invalid hotkey specification");
      await execFileAsync("xdotool", ["key", safeKeys.join("+")], { timeout: 5_000, env: hostCommandEnvironment() });
      return { ok: true, hotkey: safeKeys };
    }
  }

  if (process.platform === "darwin" && env.guiTools.applescript) {
    if (input.action === "screenshot") {
      const baseDir = input.workspacePath ? path.resolve(input.workspacePath) : os.tmpdir();
      const rawOut = input.outputPath?.trim() || `opencrew-screen-${Date.now()}.png`;
      const out = await resolveRealPathInsideRoot(baseDir, rawOut, { allowMissingLeaf: true });
      await execFileAsync("screencapture", ["-x", out], { timeout: 8_000, env: hostCommandEnvironment() });
      return { ok: true, path: out };
    }
    if (input.action === "list_windows") {
      const { stdout } = await execFileAsync(
        "osascript",
        ["-e", 'tell application "System Events" to get name of every process whose visible is true'],
        { timeout: 5_000, env: hostCommandEnvironment() },
      );
      return { ok: true, windows: stdout.trim().split(", ") };
    }
  }

  return {
    ok: false,
    reason: "no-display-or-bridge",
    message:
      "No interactive OS display or Agent-S / UI-TARS GUI bridge active in this container. Configure OPENCREW_AGENT_S_URL or OPENCREW_UI_TARS_URL, or run locally on macOS/Windows/X11 desktop.",
    environment: env,
  };
}
