/**
 * Minimal structural types for the Electron APIs the shell uses. This lets the repo
 * typecheck without downloading Electron (browser downloads are blocked in CI).
 */
export interface WebContentsLike {
  loadURL(url: string): Promise<void>;
  reload(): void;
  goBack(): void;
  goForward(): void;
  close(): void;
  focus(): void;
  getTitle(): string;
  getURL(): string;
  capturePage(): Promise<{ toJPEG(quality: number): Buffer; getSize(): { width: number; height: number } }>;
  executeJavaScript(code: string): Promise<unknown>;
  insertText(text: string): void;
  sendInputEvent(event: Record<string, unknown>): void;
  setZoomFactor(factor: number): void;
  openDevTools(): void;
  on(event: string, listener: (...args: unknown[]) => void): void;
  setWindowOpenHandler?(handler: (details: { url: string }) => { action: "deny" | "allow" }): void;
}

export interface WebContentsViewLike {
  webContents: WebContentsLike;
  setBounds(bounds: { x: number; y: number; width: number; height: number }): void;
  setVisible(visible: boolean): void;
}

export interface BaseWindowLike {
  contentView: { addChildView(view: WebContentsViewLike): void; removeChildView(view: WebContentsViewLike): void };
  getContentBounds(): { x: number; y: number; width: number; height: number };
  on(event: string, listener: (...args: unknown[]) => void): void;
  show(): void;
  hide(): void;
  focus(): void;
  isVisible(): boolean;
  close(): void;
  setAlwaysOnTop(flag: boolean): void;
}

export interface BrowserWindowLike extends BaseWindowLike {
  webContents: WebContentsLike;
  loadURL(url: string): Promise<void>;
}

export interface ElectronScreenSourceLike {
  id: string;
  display_id: string;
  name: string;
  thumbnail: {
    toJPEG(quality: number): Buffer;
    getSize(): { width: number; height: number };
  };
}

export interface ElectronLike {
  app: {
    whenReady(): Promise<void>;
    on(event: string, listener: (...args: unknown[]) => void): void;
    quit(): void;
  };
  BrowserWindow: new (options: Record<string, unknown>) => BrowserWindowLike;
  WebContentsView: new (options: Record<string, unknown>) => WebContentsViewLike;
  desktopCapturer: {
    getSources(options: { types: ["screen"]; thumbnailSize: { width: number; height: number }; fetchWindowIcons: false }): Promise<ElectronScreenSourceLike[]>;
  };
  screen: {
    getPrimaryDisplay(): { id: number; bounds: { x: number; y: number; width: number; height: number }; scaleFactor: number };
    getAllDisplays(): Array<{ id: number; bounds: { x: number; y: number; width: number; height: number }; scaleFactor: number }>;
  };
  systemPreferences: { getMediaAccessStatus(mediaType: "screen"): "not-determined" | "granted" | "denied" | "restricted" | "unknown" };
  ipcMain: {
    handle(channel: string, listener: (event: unknown, ...args: unknown[]) => unknown): void;
    removeHandler(channel: string): void;
  };
  globalShortcut: {
    register(accelerator: string, callback: () => void): boolean;
    unregisterAll(): void;
  };
  session: { defaultSession: { setUserAgent(ua: string): void } };
}
