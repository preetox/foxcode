const { contextBridge, ipcRenderer } = require("electron")

contextBridge.exposeInMainWorld("foxcode", {
  // App & Updates
  getAppInfo: () => ipcRenderer.invoke("app:info"),
  checkForUpdates: () => ipcRenderer.invoke("app:check-updates"),
  openExternal: (url) => ipcRenderer.invoke("app:open-external", url),

  // State, Settings, Export/Import
  getState: () => ipcRenderer.invoke("store:get-state"),
  updateSettings: (patch) => ipcRenderer.invoke("settings:update", patch),
  saveTabs: (openTabs, activeTab) => ipcRenderer.invoke("workspace:save-tabs", openTabs, activeTab),
  exportSettings: () => ipcRenderer.invoke("settings:export"),
  importSettings: (payload) => ipcRenderer.invoke("settings:import", payload),

  // Project & Filesystem
  openProject: () => ipcRenderer.invoke("project:open-dialog"),
  getActiveProject: () => ipcRenderer.invoke("project:get-active"),
  loadProjectPath: (dirPath) => ipcRenderer.invoke("project:load", dirPath),
  listTemplates: () => ipcRenderer.invoke("project:templates"),
  createFromTemplate: (payload) => ipcRenderer.invoke("project:create-from-template", payload),
  readFile: (relPath) => ipcRenderer.invoke("fs:read", relPath),
  writeFile: (relPath, content, createBackup) => ipcRenderer.invoke("fs:write", relPath, content, createBackup),
  createFile: (relPath, content) => ipcRenderer.invoke("fs:create", relPath, content),
  deleteFile: (relPath) => ipcRenderer.invoke("fs:delete", relPath),
  searchFiles: (query) => ipcRenderer.invoke("fs:search", query),
  listBackups: () => ipcRenderer.invoke("backups:list"),
  restoreBackup: (backupId, targetRelPath) => ipcRenderer.invoke("backups:restore", backupId, targetRelPath),

  // Multi-Session Terminal
  listTerminals: () => ipcRenderer.invoke("terminal:list"),
  createTerminal: (title) => ipcRenderer.invoke("terminal:create", title),
  closeTerminal: (id) => ipcRenderer.invoke("terminal:close", id),
  clearTerminal: (id) => ipcRenderer.invoke("terminal:clear", id),
  killTerminal: (id) => ipcRenderer.invoke("terminal:kill", id),
  classifyCommand: (command) => ipcRenderer.invoke("terminal:classify", command),
  explainError: (text) => ipcRenderer.invoke("terminal:explain", text),
  runCommand: (sessionId, command) => ipcRenderer.invoke("terminal:run", sessionId, command),
  onTerminalChunk: (cb) => {
    const h = (_e, chunk) => cb(chunk)
    ipcRenderer.on("terminal:chunk", h)
    return () => ipcRenderer.removeListener("terminal:chunk", h)
  },
  onServerDetected: (cb) => {
    const h = (_e, payload) => cb(payload)
    ipcRenderer.on("preview:detected", h)
    return () => ipcRenderer.removeListener("preview:detected", h)
  },

  // Git & GitHub
  gitStatus: () => ipcRenderer.invoke("git:status"),
  gitDiff: (relPath, staged) => ipcRenderer.invoke("git:diff", relPath, staged),
  gitBranches: () => ipcRenderer.invoke("git:branches"),
  gitLog: () => ipcRenderer.invoke("git:log"),
  gitInit: () => ipcRenderer.invoke("git:init"),
  gitCheckout: (branch, createNew) => ipcRenderer.invoke("git:checkout", branch, createNew),
  gitCommit: (message, files) => ipcRenderer.invoke("git:commit", message, files),
  gitPull: () => ipcRenderer.invoke("git:pull"),
  gitPush: () => ipcRenderer.invoke("git:push"),
  connectGitHub: (token) => ipcRenderer.invoke("github:connect", token),
  disconnectGitHub: () => ipcRenderer.invoke("github:disconnect"),
  listGitHubRepos: () => ipcRenderer.invoke("github:repos"),
  cloneGitHubRepo: (cloneUrl) => ipcRenderer.invoke("github:clone", cloneUrl),

  // Universal AI Providers & Chat
  getProviders: () => ipcRenderer.invoke("providers:get"),
  detectProviderMeta: (baseUrl, apiKey) => ipcRenderer.invoke("providers:detect-meta", baseUrl, apiKey),
  detectLocalModels: () => ipcRenderer.invoke("providers:detect-local"),
  validateAndSaveProvider: (input) => ipcRenderer.invoke("providers:validate-and-save", input),
  removeProvider: (id) => ipcRenderer.invoke("providers:remove", id),
  testProvider: (id) => ipcRenderer.invoke("providers:test", id),
  sendAiChat: (payload) => ipcRenderer.invoke("ai:chat", payload),

  // Skills, MCP, Memory
  saveSkill: (skill) => ipcRenderer.invoke("skills:save", skill),
  deleteSkill: (id) => ipcRenderer.invoke("skills:delete", id),
  saveMcpServer: (srv) => ipcRenderer.invoke("mcp:save", srv),
  deleteMcpServer: (id) => ipcRenderer.invoke("mcp:delete", id),
  saveMemory: (mem) => ipcRenderer.invoke("memory:save", mem),
  deleteMemory: (id) => ipcRenderer.invoke("memory:delete", id),
})
