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
  session?: {
    setPermissionRequestHandler?(
      handler: (webContents: unknown, permission: string, callback: (granted: boolean) => void) => void,
    ): void;
  };
  on(event: string, listener: (...args: unknown[]) => void): void;
  setWindowOpenHandler?(handler: (details: { url: string }) => { action: "allow" | "deny" }): void;
}

export interface WebContentsViewLike {
  webContents: WebContentsLike;
  setBounds(bounds: { x: number; y: number; width: number; height: number }): void;
  setVisible(visible: boolean): void;
}

export interface BaseWindowLike {
  contentView: { addChildView(view: WebContentsViewLike): void; removeChildView(view: WebContentsViewLike): void };
  getContentBounds(): { x: number; y: number; width: number; height: number };
  on(event: string, listener: () => void): void;
  loadURL(url: string): Promise<void>;
  show(): void;
  webContents?: WebContentsLike;
}

export interface ElectronLike {
  app: {
    whenReady(): Promise<void>;
    on(event: string, listener: (...args: unknown[]) => void): void;
    quit(): void;
  };
  BaseWindow: new (options: Record<string, unknown>) => BaseWindowLike;
  WebContentsView: new (options: Record<string, unknown>) => WebContentsViewLike;
  session: { defaultSession: { setUserAgent(ua: string): void } };
  shell?: { openExternal(url: string): Promise<void> };
}
