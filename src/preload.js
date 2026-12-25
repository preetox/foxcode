const { contextBridge, ipcRenderer } = require("electron")

contextBridge.exposeInMainWorld("foxcode", {
  getAppInfo: () => ipcRenderer.invoke("app:info"),

  // Project & Filesystem
  openProject: () => ipcRenderer.invoke("fs:open-project"),
  getActiveProject: () => ipcRenderer.invoke("fs:get-active-project"),
  loadProjectPath: (dirPath) => ipcRenderer.invoke("fs:load-project", dirPath),
  readFile: (relPath) => ipcRenderer.invoke("fs:read", relPath),
  writeFile: (relPath, content) => ipcRenderer.invoke("fs:write", relPath, content),
  createFile: (relPath, content) => ipcRenderer.invoke("fs:create", relPath, content),
  deleteFile: (relPath) => ipcRenderer.invoke("fs:delete", relPath),
  searchFiles: (query) => ipcRenderer.invoke("fs:search", query),

  // Terminal
  runCommand: (command) => ipcRenderer.invoke("terminal:run", command),
  killCommand: () => ipcRenderer.invoke("terminal:kill"),
  onTerminalChunk: (cb) => {
    const handler = (_e, chunk) => cb(chunk)
    ipcRenderer.on("terminal:chunk", handler)
    return () => ipcRenderer.removeListener("terminal:chunk", handler)
  },

  // Git
  gitStatus: () => ipcRenderer.invoke("git:status"),
  gitDiff: (relPath) => ipcRenderer.invoke("git:diff", relPath),
  gitBranches: () => ipcRenderer.invoke("git:branches"),
  gitCommit: (message, files) => ipcRenderer.invoke("git:commit", message, files),

  // Providers & AI
  getProviders: () => ipcRenderer.invoke("providers:get"),
  saveProvider: (profile) => ipcRenderer.invoke("providers:save", profile),
  removeProvider: (id) => ipcRenderer.invoke("providers:remove", id),
  testProvider: (id) => ipcRenderer.invoke("providers:test", id),
  detectLocalModels: () => ipcRenderer.invoke("providers:detect-local"),
  sendAiChat: (payload) => ipcRenderer.invoke("ai:chat", payload),

  // Store & Settings
  getState: () => ipcRenderer.invoke("store:get-state"),
  updateSettings: (patch) => ipcRenderer.invoke("settings:update", patch),
  saveSkill: (skill) => ipcRenderer.invoke("skills:save", skill),
  deleteSkill: (id) => ipcRenderer.invoke("skills:delete", id),
  saveMcpServer: (srv) => ipcRenderer.invoke("mcp:save", srv),
  deleteMcpServer: (id) => ipcRenderer.invoke("mcp:delete", id),
  saveMemory: (mem) => ipcRenderer.invoke("memory:save", mem),
  deleteMemory: (id) => ipcRenderer.invoke("memory:delete", id),
  openExternal: (url) => ipcRenderer.invoke("app:open-external", url),
})
