import { test } from "node:test";
import assert from "node:assert/strict";
import { ElectronBrowserRuntime, type ElectronBrowserHost, type ElectronTabHandle } from "../src/browser/electron";
import { BrowserService, setBrowserRuntimeFactory } from "../src/browser/service";

function fakeHost(): ElectronBrowserHost & { tabs: Map<string, ElectronTabHandle>; inputs: unknown[] } {
  const tabs = new Map<string, ElectronTabHandle>();
  const inputs: unknown[] = [];
  let seq = 0;
  const listeners = new Map<string, (...args: unknown[]) => void>();
  return {
    tabs,
    inputs,
    async createTab({ url }) {
      const id = `etab_${++seq}`;
      let current = url;
      const handle: ElectronTabHandle = {
        id,
        async loadURL(target) { current = target; listeners.get("did-start-loading")?.(); listeners.get("did-stop-loading")?.(); },
        reload() {},
        goBack() {},
        goForward() {},
        close() { listeners.get("destroyed")?.(); },
        focus() {},
        getTitle() { return "Fake title"; },
        getURL() { return current; },
        async capturePage() { return { toJPEG: () => Buffer.from("jpeg"), getSize: () => ({ width: 1280, height: 800 }) }; },
        async executeJavaScript(code: string) {
          if (code.includes("innerText")) return { url: current, title: "Fake title", text: "Hello from electron", html: "<h1>Hi</h1>" };
          if (code.includes("getBoundingClientRect")) return { x: 10, y: 10 };
          return true;
        },
        insertText(text) { inputs.push({ type: "insertText", text }); },
        sendInputEvent(event) { inputs.push(event); },
        setZoomFactor() {},
        on(event, listener) { listeners.set(event, listener); },
      };
      tabs.set(id, handle);
      return handle;
    },
  };
}

test("electron runtime implements the same browser contract", async () => {
  const host = fakeHost();
  const runtime = new ElectronBrowserRuntime(host);
  await runtime.start();
  const tab = await runtime.createTab({ url: "https://example.com" });
  assert.equal(tab.id, "etab_1");
  assert.equal(tab.url, "https://example.com");
  const content = await runtime.getContent(tab.id);
  assert.equal(content.text, "Hello from electron");
  const shot = await runtime.screenshot(tab.id);
  assert.ok(shot.dataUrl.startsWith("data:image/jpeg;base64,"));
  await runtime.click(tab.id, "#go");
  await runtime.clickAt(tab.id, 42, 84);
  await runtime.wheel(tab.id, 42, 84, 0, 120);
  await runtime.pressKey(tab.id, "Enter");
  await runtime.pressKey(tab.id, "x", "x");
  await runtime.type(tab.id, "#q", "hello", { submit: true });
  assert.ok(host.inputs.some((i: any) => i.type === "mouseWheel"));
  assert.ok(host.inputs.some((i: any) => i.type === "keyDown" && i.keyCode === "Enter"));
  const evalResult = await runtime.evaluate(tab.id, "1+1");
  assert.equal(evalResult.ok, true);
  const tabs = await runtime.listTabs();
  assert.equal(tabs.length, 1);
  const status = await runtime.status();
  assert.equal(status.runtime, "electron");
  assert.equal(status.connected, true);
  await runtime.closeTab(tab.id);
  assert.equal((await runtime.listTabs()).length, 0);
  await runtime.stop();
});

test("BrowserService delegates to Electron runtime when registered", async () => {
  const host = fakeHost();
  const runtime = new ElectronBrowserRuntime(host);
  setBrowserRuntimeFactory(() => runtime);
  const service = new BrowserService();
  try {
    assert.equal(service.runtimeKind, "electron");
    const preStatus = await service.status();
    assert.equal(preStatus.runtime, "electron");
    const tab = await service.createTab({ url: "https://example.com", agentId: "agent_1" });
    assert.equal(tab.agentId, "agent_1");
    const status = await service.status();
    assert.equal(status.runtime, "electron");
    assert.equal(status.connected, true);
    assert.equal(status.tabs.length, 1);
  } finally {
    await service.stop();
    setBrowserRuntimeFactory(null);
  }
});