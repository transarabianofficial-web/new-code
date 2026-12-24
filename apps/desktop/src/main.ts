#!/usr/bin/env node
/**
 * OpenCrew desktop shell.
 *
 * Starts the normal OpenCrew server and replaces the headless CDP browser with native
 * Electron WebContentsView tabs. The React workspace loads from the same server, so the
 * Browser view and the built-in MCP browser tools operate on these native tabs.
 *
 * Run with Electron:  npm run desktop
 * (requires the optional `electron` runtime; the rest of OpenCrew works without it.)
 */
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { loadLocalEnvironment } from "../../server/src/env";
import { setBrowserRuntimeFactory, setBrowserService, BrowserService } from "@opencrew/core";
import { ElectronBrowserRuntime, type ElectronBrowserHost, type ElectronTabHandle } from "@opencrew/core";
import { NativeDesktopController, type DesktopCaptureHost } from "./native-desktop";
import type { ElectronLike, BrowserWindowLike, BaseWindowLike, WebContentsViewLike } from "./electron-shim";

async function loadElectron(): Promise<ElectronLike> {
  const moduleName = "electron";
  const loaded = (await import(moduleName)) as unknown as ElectronLike & { default?: ElectronLike };
  return loaded.default ?? loaded;
}

function makeHost(electron: ElectronLike, window: BaseWindowLike): ElectronBrowserHost {
  const views = new Map<string, WebContentsViewLike>();
  let sequence = 0;

  const layout = () => {
    const bounds = window.getContentBounds();
    // The shell's Browser view uses the right-hand content area. Native tabs are placed
    // by the shell; the Browser view can hide them when another app view is active.
    for (const [id, view] of views) {
      const visible = visibleTabId === id;
      view.setVisible(visible);
      if (visible) view.setBounds({ x: 0, y: 0, width: bounds.width, height: bounds.height });
    }
  };
  let visibleTabId: string | null = null;

  window.on("resize", layout);

  return {
    async createTab({ url, show, width, height }) {
      const view = new electron.WebContentsView({
        webPreferences: {
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
        },
      });
      const id = `electron_tab_${Date.now().toString(36)}_${++sequence}`;
      views.set(id, view);
      window.contentView.addChildView(view);
      view.setBounds({ x: 0, y: 0, width, height });
      visibleTabId = show ? id : null;
      layout();
      const wc = view.webContents;
      const handle: ElectronTabHandle = {
        id,
        loadURL: (target) => wc.loadURL(target),
        reload: () => wc.reload(),
        goBack: () => wc.goBack(),
        goForward: () => wc.goForward(),
        close: () => {
          window.contentView.removeChildView(view);
          views.delete(id);
          if (visibleTabId === id) visibleTabId = views.keys().next().value ?? null;
          layout();
        },
        setZoomFactor: (factor) => wc.setZoomFactor(factor),
        capturePage: () => wc.capturePage(),
        executeJavaScript: (code) => wc.executeJavaScript(code),
        getURL: () => wc.getURL(),
        getTitle: () => wc.getTitle(),
        openDevTools: () => wc.openDevTools(),
        on: (event, listener) => wc.on(event, listener),
        sendInputEvent: (event) => wc.sendInputEvent(event),
        insertText: (text) => wc.insertText(text),
        focus: () => wc.focus(),
      };
      if (url && url !== "about:blank") await wc.loadURL(url);
      void width;
      void height;
      return handle;
    },
  };
}

function createNativeDesktopController(electron: ElectronLike): NativeDesktopController {
  const captureHost: DesktopCaptureHost = {
    getSources: (options) => electron.desktopCapturer.getSources(options),
    getAllDisplays: () => electron.screen.getAllDisplays(),
    getPrimaryDisplay: () => electron.screen.getPrimaryDisplay(),
    getScreenPermission: () => {
      if (process.platform === "darwin" || process.platform === "win32") {
        return electron.systemPreferences.getMediaAccessStatus("screen");
      }
      return "not-required";
    },
  };
  return new NativeDesktopController(captureHost);
}

function registerDesktopCopilotHandlers(
  electron: ElectronLike,
  desktop: NativeDesktopController,
  allowedOrigin: string,
  toggleCopilotOverlay: () => void,
): void {
  const assertTrustedSender = (event: unknown) => {
    const frameUrl = event && typeof event === "object"
      ? (event as { senderFrame?: { url?: string } }).senderFrame?.url
      : undefined;
    if (!frameUrl || new URL(frameUrl).origin !== allowedOrigin) {
      throw new Error("Desktop access is restricted to the local OpenCrew window");
    }
  };
  electron.ipcMain.handle("opencrew:desktop:status", (event) => {
    assertTrustedSender(event);
    return desktop.status();
  });
  electron.ipcMain.handle("opencrew:desktop:list-screens", (event) => {
    assertTrustedSender(event);
    return desktop.listScreens();
  });
  electron.ipcMain.handle("opencrew:desktop:capture", (event, sourceId) => {
    assertTrustedSender(event);
    return desktop.capture(typeof sourceId === "string" ? sourceId : undefined);
  });
  electron.ipcMain.handle("opencrew:desktop:perform-action", (event, action, sourceId, frameSize) => {
    assertTrustedSender(event);
    if (typeof sourceId !== "string" || !frameSize || typeof frameSize !== "object") {
      throw new Error("A screen source and captured frame size are required");
    }
    const size = frameSize as { width?: unknown; height?: unknown };
    return desktop.performAction(action, sourceId, {
      width: Number(size.width),
      height: Number(size.height),
    });
  });
  electron.ipcMain.handle("opencrew:desktop:toggle-copilot-overlay", (event) => {
    assertTrustedSender(event);
    toggleCopilotOverlay();
  });
}

async function main(): Promise<void> {
  await loadLocalEnvironment();
  const { startServer } = await import("@opencrew/server/server");
  const electron = await loadElectron();
  await electron.app.whenReady();

  const port = Number(process.env.OPENCREW_PORT ?? 4777);
  const preloadPath = resolve(import.meta.dirname, "preload.cjs");
  const window: BrowserWindowLike = new electron.BrowserWindow({
    width: 1440,
    height: 920,
    title: "OpenCrew",
    backgroundColor: "#0b0d12",
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  const nativeDesktop = createNativeDesktopController(electron);
  const host = makeHost(electron, window);
  const runtime = new ElectronBrowserRuntime(host);
  setBrowserRuntimeFactory(() => runtime);
  const service = new BrowserService();
  setBrowserService(service);
  await service.ensureStarted();

  const staticDir = process.env.OPENCREW_WEB_DIR ?? resolve(import.meta.dirname, "../../web/dist");
  const server = await startServer({ port, host: "127.0.0.1", staticDir: existsSync(staticDir) ? staticDir : undefined });
  const appUrl = `http://127.0.0.1:${server.port}`;
  const allowedOrigin = new URL(appUrl).origin;
  let copilotOverlay: BrowserWindowLike | null = null;
  let mainWindowClosed = false;
  let isQuitting = false;
  const toggleCopilotOverlay = () => {
    if (!copilotOverlay) return;
    if (copilotOverlay.isVisible()) {
      copilotOverlay.hide();
      if (mainWindowClosed) electron.app.quit();
    } else {
      copilotOverlay.show();
      copilotOverlay.focus();
    }
  };
  registerDesktopCopilotHandlers(electron, nativeDesktop, allowedOrigin, toggleCopilotOverlay);
  const restrictNavigation = (targetWindow: BrowserWindowLike) => {
    targetWindow.webContents.on("will-navigate", (...args: unknown[]) => {
      const event = args[0] as { preventDefault?: () => void } | undefined;
      const target = String(args[1] ?? "");
      try {
        if (new URL(target).origin !== allowedOrigin) event?.preventDefault?.();
      } catch {
        event?.preventDefault?.();
      }
    });
    targetWindow.webContents.setWindowOpenHandler?.(() => ({ action: "deny" }));
  };
  restrictNavigation(window);

  copilotOverlay = new electron.BrowserWindow({
    width: 480,
    height: 760,
    minWidth: 380,
    minHeight: 560,
    show: false,
    alwaysOnTop: true,
    autoHideMenuBar: true,
    title: "OpenCrew Floating Copilot",
    backgroundColor: "#0b0d12",
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  restrictNavigation(copilotOverlay);
  const overlayWindow = copilotOverlay;
  overlayWindow.on("close", (...args: unknown[]) => {
    if (isQuitting || mainWindowClosed) return;
    const event = args[0] as { preventDefault?: () => void } | undefined;
    event?.preventDefault?.();
    overlayWindow.hide();
  });
  overlayWindow.on("closed", () => {
    if (copilotOverlay === overlayWindow) copilotOverlay = null;
    if (mainWindowClosed && !isQuitting) electron.app.quit();
  });
  window.on("closed", () => {
    mainWindowClosed = true;
    if (!copilotOverlay?.isVisible()) electron.app.quit();
  });
  void overlayWindow.loadURL(`${appUrl}?opencrewCopilotOverlay=1`);
  const hotkeyRegistered = electron.globalShortcut.register("CommandOrControl+Shift+Space", toggleCopilotOverlay);
  if (!hotkeyRegistered) console.warn("Could not register the Copilot hotkey CommandOrControl+Shift+Space");

  await window.loadURL(appUrl);
  window.show();

  electron.app.on("window-all-closed", () => {
    if (process.platform !== "darwin") electron.app.quit();
  });
  electron.app.on("before-quit", () => {
    isQuitting = true;
    electron.globalShortcut.unregisterAll();
    copilotOverlay?.close();
    void server.close();
  });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
