// Preload script for FOXCODE
// Narrow, validated IPC bridge between Electron main process and renderer

const { contextBridge, ipcRenderer } = require("electron")

contextBridge.exposeInMainWorld("foxcode", {
  // Provider management
  getProviders: () => ipcRenderer.invoke("providers:get"),
  addProvider: (provider) => ipcRenderer.invoke("providers:add", provider),
  removeProvider: (id) => ipcRenderer.invoke("providers:remove", id),

  // File system operations (scoped to selected project directory)
  openProject: () => ipcRenderer.invoke("fs:open-project"),
  readFile: (filePath) => ipcRenderer.invoke("fs:read", filePath),
  writeFile: (filePath, content) => ipcRenderer.invoke("fs:write", filePath, content),

  // Settings
  getSettings: () => ipcRenderer.invoke("settings:get"),
  updateSettings: (settings) => ipcRenderer.invoke("settings:update", settings),
})
