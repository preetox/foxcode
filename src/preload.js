// Preload script for FOXCODE
// Bridging between Electron main and React renderer with strict IPC

const { contextBridge, ipcRenderer } = require("electron")

// Expose protected methods that the renderer can call
contextBridge.exposeInMainWorld("foxcode", {
  // Provider management
  getProviders: () => ipcRenderer.invoke("providers:get"),
  addProvider: (provider) => ipcRenderer.invoke("providers:add", provider),
  testProvider: (config) => ipcRenderer.invoke("providers:test", config),
  removeProvider: (id) => ipcRenderer.invoke("providers:remove", id),

  // AI Chat
  sendMessage: (message) => ipcRenderer.invoke("chat:send", message),
  subscribeMessages: (callback) => {
    ipcRenderer.on("chat:message", (e, message) => callback(message))
  },

  // Agent execution
  executeTask: (task) => ipcRenderer.invoke("agent:execute", task),
  cancelTask: () => ipcRenderer.invoke("agent:cancel"),

  // File system operations
  openProject: () => ipcRenderer.invoke("fs:open-project"),
  readFile: (path) => ipcRenderer.invoke("fs:read", path),
  writeFile: (path, content) => ipcRenderer.invoke("fs:write", path, content),

  // Terminal operations
  runTerminalCommand: (command) => ipcRenderer.invoke("terminal:run", command),

  // Git operations
  gitStatus: () => ipcRenderer.invoke("git:status"),
  gitCommit: (message, files) => ipcRenderer.invoke("git:commit", message, files),

  // Browser automation
  browseUrl: (url) => ipcRenderer.invoke("browser:navigate", url),

  // Settings
  getSettings: () => ipcRenderer.invoke("settings:get"),
  updateSettings: (settings) => ipcRenderer.invoke("settings:update", settings),
})

// Also expose on the global window object for direct access in console
window.foxcode = {
  getProviders: () => ipcRenderer.invoke("providers:get"),
  addProvider: (provider) => ipcRenderer.invoke("providers:add", provider),
  testProvider: (config) => ipcRenderer.invoke("providers:test", config),
  removeProvider: (id) => ipcRenderer.invoke("providers:remove", id),
  sendMessage: (message) => ipcRenderer.invoke("chat:send", message),
  executeTask: (task) => ipcRenderer.invoke("agent:execute", task),
  cancelTask: () => ipcRenderer.invoke("agent:cancel"),
  openProject: () => ipcRenderer.invoke("fs:open-project"),
  readFile: (path) => ipcRenderer.invoke("fs:read", path),
  writeFile: (path, content) => ipcRenderer.invoke("fs:write", path, content),
  runTerminalCommand: (command) => ipcRenderer.invoke("terminal:run", command),
  gitStatus: () => ipcRenderer.invoke("git:status"),
  gitCommit: (message, files) => ipcRenderer.invoke("git:commit", message, files),
  browseUrl: (url) => ipcRenderer.invoke("browser:navigate", url),
  getSettings: () => ipcRenderer.invoke("settings:get"),
  updateSettings: (settings) => ipcRenderer.invoke("settings:update", settings),
}