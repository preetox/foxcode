const { contextBridge, ipcRenderer } = require("electron")

contextBridge.exposeInMainWorld("foxcode", {
  getAppInfo: () => ipcRenderer.invoke("app:info"),
  checkForUpdates: () => ipcRenderer.invoke("app:check-updates"),
  openExternal: (url) => ipcRenderer.invoke("app:open-external", url),

  getState: () => ipcRenderer.invoke("store:get-state"),
  updateSettings: (patch) => ipcRenderer.invoke("settings:update", patch),
  saveTabs: (openTabs, activeTab) => ipcRenderer.invoke("workspace:save-tabs", openTabs, activeTab),
  exportSettings: () => ipcRenderer.invoke("settings:export"),
  importSettings: (payload) => ipcRenderer.invoke("settings:import", payload),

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

  // Project Brain
  brainIndex: () => ipcRenderer.invoke("brain:index"),
  brainStats: () => ipcRenderer.invoke("brain:stats"),
  brainSearch: (query) => ipcRenderer.invoke("brain:search", query),
  brainSymbols: (query) => ipcRenderer.invoke("brain:symbols", query),
  brainSummary: () => ipcRenderer.invoke("brain:summary"),

  // Checkpoints & Diff Review
  listCheckpoints: () => ipcRenderer.invoke("checkpoints:list"),
  rewindCheckpoint: (checkpointId) => ipcRenderer.invoke("checkpoints:rewind", checkpointId),
  reviewCheckpointChange: (checkpointId, relPath, decision) =>
    ipcRenderer.invoke("checkpoints:review", checkpointId, relPath, decision),

  // Agent Engine & Multi-Agent Orchestrator
  listAgentTasks: () => ipcRenderer.invoke("agent:list"),
  startAgentTask: (payload) => ipcRenderer.invoke("agent:start", payload),
  resumeAgentTask: (taskId) => ipcRenderer.invoke("agent:resume", taskId),
  cancelAgentTask: (taskId) => ipcRenderer.invoke("agent:cancel", taskId),
  resolveAgentApproval: (approvalId, approved) => ipcRenderer.invoke("agent:approve", approvalId, approved),
  onAgentEvent: (cb) => {
    const h = (_e, ev) => cb(ev)
    ipcRenderer.on("agent:event", h)
    return () => ipcRenderer.removeListener("agent:event", h)
  },

  orchestratorStatus: () => ipcRenderer.invoke("orchestrator:status"),
  dispatchParallelAgents: (jobs) => ipcRenderer.invoke("orchestrator:parallel", jobs),
  onOrchestratorEvent: (cb) => {
    const h = (_e, ev) => cb(ev)
    ipcRenderer.on("orchestrator:event", h)
    return () => ipcRenderer.removeListener("orchestrator:event", h)
  },

  // Slash Commands
  listCommands: () => ipcRenderer.invoke("commands:list"),
  runSlashCommand: (command, args) => ipcRenderer.invoke("commands:run", command, args),

  // Terminal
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

  // Browser Automation
  browserStatus: () => ipcRenderer.invoke("browser:status"),
  browserNavigate: (url) => ipcRenderer.invoke("browser:navigate", url),
  browserClick: (selector) => ipcRenderer.invoke("browser:click", selector),
  browserType: (selector, text) => ipcRenderer.invoke("browser:type", selector, text),
  browserSnapshot: () => ipcRenderer.invoke("browser:snapshot"),
  browserClose: () => ipcRenderer.invoke("browser:close"),

  // Git & GitHub
  gitStatus: () => ipcRenderer.invoke("git:status"),
  gitDiff: (relPath, staged) => ipcRenderer.invoke("git:diff", relPath, staged),
  gitBranches: () => ipcRenderer.invoke("git:branches"),
  gitLog: () => ipcRenderer.invoke("git:log"),
  gitConflicts: () => ipcRenderer.invoke("git:conflicts"),
  gitInit: () => ipcRenderer.invoke("git:init"),
  gitCheckout: (branch, createNew) => ipcRenderer.invoke("git:checkout", branch, createNew),
  gitCommit: (message, files) => ipcRenderer.invoke("git:commit", message, files),
  gitPull: () => ipcRenderer.invoke("git:pull"),
  gitPush: () => ipcRenderer.invoke("git:push"),
  connectGitHub: (token) => ipcRenderer.invoke("github:connect", token),
  disconnectGitHub: () => ipcRenderer.invoke("github:disconnect"),
  listGitHubRepos: () => ipcRenderer.invoke("github:repos"),
  cloneGitHubRepo: (cloneUrl) => ipcRenderer.invoke("github:clone", cloneUrl),

  // Providers & Chat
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
  connectMcpServer: (id) => ipcRenderer.invoke("mcp:connect", id),
  disconnectMcpServer: (id) => ipcRenderer.invoke("mcp:disconnect", id),
  mcpStatus: () => ipcRenderer.invoke("mcp:status"),
  onMcpLog: (cb) => {
    const h = (_e, payload) => cb(payload)
    ipcRenderer.on("mcp:log", h)
    return () => ipcRenderer.removeListener("mcp:log", h)
  },
  saveMemory: (mem) => ipcRenderer.invoke("memory:save", mem),
  deleteMemory: (id) => ipcRenderer.invoke("memory:delete", id),
})
