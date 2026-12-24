const { contextBridge, ipcRenderer } = require("electron");

// Expose only the small, explicitly typed desktop-capture/input surface used by Copilot.
// Do not expose ipcRenderer or arbitrary channel access to the renderer.
contextBridge.exposeInMainWorld("openCrewDesktop", {
  status: () => ipcRenderer.invoke("opencrew:desktop:status"),
  listScreens: () => ipcRenderer.invoke("opencrew:desktop:list-screens"),
  capture: (sourceId) => ipcRenderer.invoke("opencrew:desktop:capture", sourceId),
  performAction: (action, sourceId, frameSize) =>
    ipcRenderer.invoke("opencrew:desktop:perform-action", action, sourceId, frameSize),
  toggleCopilotOverlay: () => ipcRenderer.invoke("opencrew:desktop:toggle-copilot-overlay"),
});
