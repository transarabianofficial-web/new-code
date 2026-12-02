#!/usr/bin/env node
/**
 * OpenCrew desktop shell.
 *
 * Starts the normal OpenCrew server and replaces the headless CDP browser with native
 * Electron WebContentsView tabs. The React workspace loads from the same server, so the
 * Browser view and the built-in MCP browser tools operate on these native tabs.
 *
 * Run with Electron:  npx electron apps/desktop/src/main.ts
 * (requires the optional `electron` package; the rest of OpenCrew works without it.)
 */
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { startServer } from "@opencrew/server/server";
import { setBrowserRuntimeFactory, setBrowserService, browserService, BrowserService } from "@opencrew/core";
import { ElectronBrowserRuntime, type ElectronBrowserHost, type ElectronTabHandle } from "@opencrew/core";
import type { ElectronLike, BaseWindowLike, WebContentsViewLike } from "./electron-shim";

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

async function main(): Promise<void> {
  const electron = await loadElectron();
  await electron.app.whenReady();

  const port = Number(process.env.OPENCREW_PORT ?? 4777);
  const window = new electron.BaseWindow({
    width: 1440,
    height: 920,
    title: "OpenCrew",
    backgroundColor: "#0b0d12",
  });

  const host = makeHost(electron, window);
  const runtime = new ElectronBrowserRuntime(host);
  setBrowserRuntimeFactory(() => runtime);
  const service = new BrowserService();
  setBrowserService(service);
  await service.ensureStarted();

  const staticDir = process.env.OPENCREW_WEB_DIR ?? resolve(import.meta.dirname, "../../web/dist");
  const server = await startServer({ port, host: "127.0.0.1", staticDir: existsSync(staticDir) ? staticDir : undefined });
  await window.loadURL(`http://127.0.0.1:${server.port}`);
  window.show();

  electron.app.on("window-all-closed", () => {
    if (process.platform !== "darwin") electron.app.quit();
  });
  electron.app.on("before-quit", () => {
    void server.close();
  });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
