const { app, BrowserWindow, ipcMain, dialog, shell, safeStorage, Menu } = require("electron")
const path = require("path")
const fs = require("fs")
const { z } = require("zod")

const {
  isSensitiveFile,
  resolveSafeProjectPath,
  classifyCommand,
  isSafeExternalUrl,
  maskKey,
  redactSecrets,
} = require("./electron/security")
const { createStorage } = require("./electron/storage")
const {
  PROVIDER_METADATA,
  detectProviderFromInput,
  validateAndConfigureProvider,
  sendChat,
  detectLocalServers,
} = require("./electron/ai-providers")
const { createTerminalManager, analyzeErrorOutput } = require("./electron/terminal")
const {
  inspectProject,
  searchInWorkspace,
  createProjectFromTemplate,
  listTemplates,
} = require("./electron/project")
const {
  runGit,
  getStatus,
  getDiff,
  getBranches,
  getLog,
  verifyGitHubToken,
  listGitHubRepos,
  cloneRepository,
} = require("./electron/git")
const { checkForUpdates } = require("./electron/updater")

let mainWindow = null
let storage = null
let terminal = null

function getStorage() {
  if (!storage) {
    storage = createStorage({ userDataDir: app.getPath("userData"), safeStorage })
  }
  return storage
}

function getTerminal() {
  if (!terminal) {
    terminal = createTerminalManager({
      getDefaultCwd: () => getStorage().getState().activeProjectPath,
      onChunk: (payload) => mainWindow?.webContents.send("terminal:chunk", payload),
      onServerDetected: (payload) => mainWindow?.webContents.send("preview:detected", payload),
    })
  }
  return terminal
}

const AGENT_TOOLS = [
  {
    name: "list_files",
    description: "List files in the active project workspace.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "read_file",
    description: "Read a UTF-8 file relative to the active project workspace.",
    parameters: {
      type: "object",
      properties: { path: { type: "string", description: "Relative file path" } },
      required: ["path"],
    },
  },
  {
    name: "write_file",
    description: "Create or overwrite a file in the active project workspace (backup is saved automatically).",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string", description: "Relative file path" },
        content: { type: "string", description: "Full file content" },
      },
      required: ["path", "content"],
    },
  },
  {
    name: "search_files",
    description: "Search for text across the active project workspace.",
    parameters: {
      type: "object",
      properties: { query: { type: "string" } },
      required: ["query"],
    },
  },
  {
    name: "run_command",
    description: "Run a shell command inside the active project workspace.",
    parameters: {
      type: "object",
      properties: { command: { type: "string" } },
      required: ["command"],
    },
  },
  {
    name: "git_status",
    description: "Inspect Git repository status in the active workspace.",
    parameters: { type: "object", properties: {} },
  },
]

function sanitizeProvidersForRenderer() {
  const st = getStorage()
  return st.getState().providers.map((p) => {
    const rawKey = st.getSecret(`provider:${p.id}`)
    return {
      ...p,
      hasKey: Boolean(rawKey),
      keyPreview: maskKey(rawKey),
    }
  })
}

const createWindow = () => {
  const iconPath = path.join(__dirname, "assets", "icon.png")

  mainWindow = new BrowserWindow({
    width: 1460,
    height: 920,
    minWidth: 1024,
    minHeight: 680,
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    backgroundColor: "#0c0d12",
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "src", "preload.js"),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      spellcheck: false,
    },
  })

  // Clean minimal menu (removes cluttered default File/Edit/View chrome in production)
  const menu = Menu.buildFromTemplate([
    {
      label: "FOXCODE",
      submenu: [
        { role: "reload" },
        { type: "separator" },
        { role: "quit" },
      ],
    },
    {
      label: "Edit",
      submenu: [{ role: "undo" }, { role: "redo" }, { type: "separator" }, { role: "cut" }, { role: "copy" }, { role: "paste" }, { role: "selectAll" }],
    },
    {
      label: "View",
      submenu: [{ role: "resetZoom" }, { role: "zoomIn" }, { role: "zoomOut" }, { role: "togglefullscreen" }],
    },
  ])
  Menu.setApplicationMenu(menu)
  mainWindow.setMenuBarVisibility(false)

  mainWindow.once("ready-to-show", () => mainWindow.show())

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isSafeExternalUrl(url)) shell.openExternal(url)
    return { action: "deny" }
  })

  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (!url.startsWith("file://")) {
      event.preventDefault()
    }
  })

  mainWindow.loadFile(path.join(__dirname, "dist", "index.html"))
}

// Single-instance lock prevents duplicate database/state writes
const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
  })
}

// ---------------- App Info & Updates ----------------

ipcMain.handle("app:info", async () => ({
  version: app.getVersion(),
  platform: process.platform,
  userDataPath: app.getPath("userData"),
  safeStorageAvailable: getStorage().isVaultEncrypted(),
  isPackaged: app.isPackaged,
}))

ipcMain.handle("app:check-updates", async () => checkForUpdates(app.getVersion()))

ipcMain.handle("app:open-external", async (_e, url) => {
  if (isSafeExternalUrl(url)) {
    await shell.openExternal(url)
    return { ok: true }
  }
  return { ok: false }
})

// ---------------- State & Settings ----------------

ipcMain.handle("store:get-state", async () => {
  const s = getStorage().getState()
  return {
    settings: s.settings,
    skills: s.skills,
    mcpServers: s.mcpServers,
    memories: s.memories,
    openTabs: s.openTabs,
    activeTab: s.activeTab,
    taskHistory: s.taskHistory,
    githubAccount: s.githubAccount,
  }
})

ipcMain.handle("settings:update", async (_e, patch) => {
  const st = getStorage()
  const s = st.getState()
  s.settings = {
    ...s.settings,
    ...(patch && typeof patch === "object" ? patch : {}),
    permissions: {
      ...s.settings.permissions,
      ...(patch && patch.permissions ? patch.permissions : {}),
    },
  }
  st.saveState(s)
  return s.settings
})

ipcMain.handle("workspace:save-tabs", async (_e, openTabs, activeTab) => {
  const st = getStorage()
  const s = st.getState()
  s.openTabs = Array.isArray(openTabs) ? openTabs.slice(0, 20) : []
  s.activeTab = typeof activeTab === "string" ? activeTab : null
  st.saveState(s)
  return { ok: true }
})

ipcMain.handle("settings:export", async () => getStorage().exportRedactedSettings())

ipcMain.handle("settings:import", async (_e, payload) => {
  const next = getStorage().importRedactedSettings(payload)
  return next.settings
})

// ---------------- Project & Filesystem ----------------

ipcMain.handle("project:open-dialog", async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    properties: ["openDirectory"],
    title: "Select Project Folder",
  })
  if (res.canceled || !res.filePaths.length) {
    return { canceled: true, ...inspectProject(getStorage().getState().activeProjectPath) }
  }
  const chosen = res.filePaths[0]
  const st = getStorage()
  const s = st.getState()
  s.activeProjectPath = chosen
  s.recentProjects = [chosen, ...s.recentProjects.filter((p) => p !== chosen)].slice(0, 10)
  s.openTabs = []
  s.activeTab = null
  st.saveState(s)
  getTerminal().setCwd(chosen)
  return { canceled: false, ...inspectProject(chosen) }
})

ipcMain.handle("project:get-active", async () => {
  const s = getStorage().getState()
  return { ...inspectProject(s.activeProjectPath), recentProjects: s.recentProjects }
})

ipcMain.handle("project:load", async (_e, dirPath) => {
  const p = String(dirPath || "")
  if (!p || !fs.existsSync(p)) throw new Error("Project folder no longer exists.")
  const st = getStorage()
  const s = st.getState()
  s.activeProjectPath = p
  s.recentProjects = [p, ...s.recentProjects.filter((x) => x !== p)].slice(0, 10)
  st.saveState(s)
  getTerminal().setCwd(p)
  return inspectProject(p)
})

ipcMain.handle("project:templates", async () => listTemplates())

ipcMain.handle("project:create-from-template", async (_e, { templateId, folderName }) => {
  const pick = await dialog.showOpenDialog(mainWindow, {
    properties: ["openDirectory"],
    title: "Choose Parent Folder for New Project",
  })
  if (pick.canceled || !pick.filePaths.length) return { canceled: true }
  const createdPath = createProjectFromTemplate(pick.filePaths[0], folderName, templateId)
  const st = getStorage()
  const s = st.getState()
  s.activeProjectPath = createdPath
  s.recentProjects = [createdPath, ...s.recentProjects.filter((x) => x !== createdPath)].slice(0, 10)
  st.saveState(s)
  getTerminal().setCwd(createdPath)
  return { canceled: false, ...inspectProject(createdPath) }
})

ipcMain.handle("fs:read", async (_e, relPath) => {
  const s = getStorage().getState()
  const { resolvedTarget, relativePath } = resolveSafeProjectPath(s.activeProjectPath, relPath)
  if (isSensitiveFile(relativePath) && !s.settings.permissions.sensitiveFiles) {
    throw new Error(`"${relativePath}" looks like a sensitive file. Enable Sensitive Files permission in Settings to open it.`)
  }
  const stat = await fs.promises.stat(resolvedTarget)
  if (stat.size > 2 * 1024 * 1024) throw new Error("File is larger than the 2 MB editor limit.")
  const content = await fs.promises.readFile(resolvedTarget, "utf8")
  return { path: relativePath, content, size: stat.size }
})

ipcMain.handle("fs:write", async (_e, relPath, content, createBackupFlag = true) => {
  const st = getStorage()
  const s = st.getState()
  if (!s.settings.permissions.filesystemWrite) {
    throw new Error("Filesystem write permission is disabled in Settings.")
  }
  const { resolvedTarget, relativePath } = resolveSafeProjectPath(s.activeProjectPath, relPath)
  if (isSensitiveFile(relativePath) && !s.settings.permissions.sensitiveFiles) {
    throw new Error(`Blocked write to sensitive file "${relativePath}".`)
  }
  const backupPath = createBackupFlag ? st.createBackup(s.activeProjectPath, resolvedTarget, relativePath) : null
  await fs.promises.mkdir(path.dirname(resolvedTarget), { recursive: true })
  await fs.promises.writeFile(resolvedTarget, String(content ?? ""), "utf8")
  return { ok: true, path: relativePath, backupPath, savedAt: new Date().toISOString() }
})

ipcMain.handle("fs:create", async (_e, relPath, content = "") => {
  const s = getStorage().getState()
  if (!s.settings.permissions.filesystemWrite) {
    throw new Error("Filesystem write permission is disabled in Settings.")
  }
  const { resolvedTarget, relativePath } = resolveSafeProjectPath(s.activeProjectPath, relPath)
  if (fs.existsSync(resolvedTarget)) throw new Error("A file with that name already exists.")
  await fs.promises.mkdir(path.dirname(resolvedTarget), { recursive: true })
  await fs.promises.writeFile(resolvedTarget, String(content), "utf8")
  return { ok: true, path: relativePath }
})

ipcMain.handle("fs:delete", async (_e, relPath) => {
  const st = getStorage()
  const s = st.getState()
  if (!s.settings.permissions.filesystemDelete) {
    throw new Error("Filesystem delete permission is disabled in Settings.")
  }
  const { resolvedTarget, relativePath } = resolveSafeProjectPath(s.activeProjectPath, relPath)
  const backupPath = st.createBackup(s.activeProjectPath, resolvedTarget, relativePath)
  await fs.promises.unlink(resolvedTarget)
  return { ok: true, backupPath }
})

ipcMain.handle("fs:search", async (_e, query) => {
  const root = getStorage().getState().activeProjectPath
  return searchInWorkspace(root, query)
})

ipcMain.handle("backups:list", async () => getStorage().listBackups(getStorage().getState().activeProjectPath))

ipcMain.handle("backups:restore", async (_e, backupId, targetRelPath) => {
  const st = getStorage()
  const s = st.getState()
  const content = st.readBackup(s.activeProjectPath, backupId)
  const { resolvedTarget } = resolveSafeProjectPath(s.activeProjectPath, targetRelPath)
  await fs.promises.mkdir(path.dirname(resolvedTarget), { recursive: true })
  await fs.promises.writeFile(resolvedTarget, content, "utf8")
  return { ok: true, content }
})

// ---------------- Multi-Session Terminal ----------------

ipcMain.handle("terminal:list", async () => getTerminal().listSessions())
ipcMain.handle("terminal:create", async (_e, title) => getTerminal().createSession(title))
ipcMain.handle("terminal:close", async (_e, id) => getTerminal().closeSession(id))
ipcMain.handle("terminal:clear", async (_e, id) => getTerminal().clearSession(id))
ipcMain.handle("terminal:kill", async (_e, id) => getTerminal().killSession(id))
ipcMain.handle("terminal:classify", async (_e, command) => classifyCommand(command))
ipcMain.handle("terminal:explain", async (_e, text) => ({ hint: analyzeErrorOutput(text) }))
ipcMain.handle("terminal:run", async (_e, sessionId, command) => {
  if (!getStorage().getState().settings.permissions.terminal) {
    throw new Error("Terminal execution permission is disabled in Settings.")
  }
  return getTerminal().runCommand(sessionId, command)
})

// ---------------- Git & GitHub ----------------

ipcMain.handle("git:status", async () => getStatus(getStorage().getState().activeProjectPath))
ipcMain.handle("git:diff", async (_e, relPath, staged) => getDiff(getStorage().getState().activeProjectPath, relPath, Boolean(staged)))
ipcMain.handle("git:branches", async () => getBranches(getStorage().getState().activeProjectPath))
ipcMain.handle("git:log", async () => getLog(getStorage().getState().activeProjectPath))
ipcMain.handle("git:init", async () => runGit(getStorage().getState().activeProjectPath, ["init"]))
ipcMain.handle("git:checkout", async (_e, branch, createNew) => {
  const args = createNew ? ["checkout", "-b", String(branch)] : ["checkout", String(branch)]
  return runGit(getStorage().getState().activeProjectPath, args)
})
ipcMain.handle("git:commit", async (_e, message, files) => {
  if (!getStorage().getState().settings.permissions.gitWrite) {
    throw new Error("Git write permission is disabled in Settings.")
  }
  const cwd = getStorage().getState().activeProjectPath
  const addRes = await runGit(cwd, Array.isArray(files) && files.length ? ["add", "--", ...files] : ["add", "-A"])
  if (!addRes.ok) return { ok: false, output: addRes.stderr }
  const res = await runGit(cwd, ["commit", "-m", String(message || "").trim()])
  return { ok: res.ok, output: res.stdout || res.stderr }
})
ipcMain.handle("git:pull", async () => runGit(getStorage().getState().activeProjectPath, ["pull"]))
ipcMain.handle("git:push", async () => {
  if (!getStorage().getState().settings.permissions.gitWrite) {
    throw new Error("Git write permission is disabled in Settings.")
  }
  return runGit(getStorage().getState().activeProjectPath, ["push"])
})

ipcMain.handle("github:connect", async (_e, token) => {
  const res = await verifyGitHubToken(token)
  if (!res.ok) return res
  const st = getStorage()
  st.setSecret("github:pat", token)
  const s = st.getState()
  s.githubAccount = res.account
  st.saveState(s)
  return { ok: true, account: res.account }
})

ipcMain.handle("github:disconnect", async () => {
  const st = getStorage()
  st.setSecret("github:pat", "")
  const s = st.getState()
  s.githubAccount = null
  st.saveState(s)
  return { ok: true }
})

ipcMain.handle("github:repos", async () => {
  const token = getStorage().getSecret("github:pat")
  if (!token) return { ok: false, error: "GitHub is not connected yet.", repos: [] }
  return listGitHubRepos(token)
})

ipcMain.handle("github:clone", async (_e, cloneUrl) => {
  const pick = await dialog.showOpenDialog(mainWindow, {
    properties: ["openDirectory"],
    title: "Select Destination Folder to Clone Into",
  })
  if (pick.canceled || !pick.filePaths.length) return { canceled: true }
  const res = await cloneRepository(cloneUrl, pick.filePaths[0])
  if (res.ok && res.path) {
    const st = getStorage()
    const s = st.getState()
    s.activeProjectPath = res.path
    s.recentProjects = [res.path, ...s.recentProjects.filter((p) => p !== res.path)].slice(0, 10)
    st.saveState(s)
    getTerminal().setCwd(res.path)
    return { canceled: false, ok: true, ...inspectProject(res.path) }
  }
  return { canceled: false, ok: false, error: redactSecrets(res.output) }
})

// ---------------- Universal AI Provider Wizard & Chat ----------------

ipcMain.handle("providers:get", async () => sanitizeProvidersForRenderer())
ipcMain.handle("providers:detect-meta", async (_e, baseUrl, apiKey) => detectProviderFromInput(baseUrl, apiKey))
ipcMain.handle("providers:detect-local", async () => detectLocalServers())
ipcMain.handle("providers:metadata", async () => PROVIDER_METADATA)

ipcMain.handle("providers:validate-and-save", async (_e, input) => {
  const schema = z.object({
    baseUrl: z.string().optional().default(""),
    apiKey: z.string().optional().default(""),
    customName: z.string().optional(),
  })
  const parsed = schema.safeParse(input)
  if (!parsed.success) return { ok: false, error: "Invalid provider input." }

  const result = await validateAndConfigureProvider(parsed.data)
  if (!result.ok) return result

  const st = getStorage()
  const s = st.getState()
  const id = `prov_${Date.now()}`
  const saved = {
    id,
    ...result.provider,
    isDefault: true,
    updatedAt: new Date().toISOString(),
  }
  s.providers.forEach((p) => (p.isDefault = false))
  s.providers.unshift(saved)
  s.settings.activeProviderId = id
  s.settings.onboardingCompleted = true
  st.setSecret(`provider:${id}`, parsed.data.apiKey)
  st.saveState(s)

  return {
    ok: true,
    message: result.message,
    provider: { ...saved, hasKey: Boolean(parsed.data.apiKey), keyPreview: maskKey(parsed.data.apiKey) },
  }
})

ipcMain.handle("providers:remove", async (_e, id) => {
  const st = getStorage()
  const s = st.getState()
  s.providers = s.providers.filter((p) => p.id !== id)
  if (s.settings.activeProviderId === id) s.settings.activeProviderId = s.providers[0]?.id || null
  st.setSecret(`provider:${id}`, "")
  st.saveState(s)
  return sanitizeProvidersForRenderer()
})

ipcMain.handle("providers:test", async (_e, id) => {
  const st = getStorage()
  const s = st.getState()
  const profile = s.providers.find((p) => p.id === id)
  if (!profile) return { ok: false, message: "Provider not found." }
  const key = st.getSecret(`provider:${id}`)
  const res = await sendChat({
    profile,
    apiKey: key,
    messages: [{ role: "user", content: "Reply with OK." }],
    maxTokens: 16,
    timeoutMs: 12000,
  })
  profile.status = res.ok ? "healthy" : "error"
  profile.lastError = res.ok ? undefined : res.error
  st.saveState(s)
  return res.ok
    ? { ok: true, message: `Connected (${res.model})` }
    : { ok: false, message: res.error }
})

ipcMain.handle("ai:chat", async (_e, payload) => {
  const st = getStorage()
  const s = st.getState()
  const profile = s.providers.find((p) => p.id === payload.providerId) || s.providers[0]
  if (!profile) return { ok: false, reply: "", error: "No AI provider connected yet." }
  const apiKey = st.getSecret(`provider:${profile.id}`)
  const res = await sendChat({
    profile,
    apiKey,
    messages: payload.messages || [],
    tools: payload.enableTools ? AGENT_TOOLS : undefined,
    maxTokens: 2048,
    timeoutMs: 60000,
  })
  if (res.ok) {
    s.taskHistory.unshift({
      id: `task_${Date.now()}`,
      prompt: redactSecrets(String(payload.messages?.slice(-1)[0]?.content || "").slice(0, 140)),
      model: res.model || profile.modelId,
      createdAt: new Date().toISOString(),
    })
    s.taskHistory = s.taskHistory.slice(0, 60)
    st.saveState(s)
  }
  return res
})

// ---------------- Skills, MCP, Memory ----------------

ipcMain.handle("skills:save", async (_e, skill) => {
  const st = getStorage()
  const s = st.getState()
  const idx = s.skills.findIndex((x) => x.id === skill.id)
  if (idx >= 0) s.skills[idx] = skill
  else s.skills.push(skill)
  st.saveState(s)
  return s.skills
})

ipcMain.handle("skills:delete", async (_e, id) => {
  const st = getStorage()
  const s = st.getState()
  s.skills = s.skills.filter((x) => x.id !== id)
  st.saveState(s)
  return s.skills
})

ipcMain.handle("mcp:save", async (_e, srv) => {
  const st = getStorage()
  const s = st.getState()
  const idx = s.mcpServers.findIndex((x) => x.id === srv.id)
  if (idx >= 0) s.mcpServers[idx] = srv
  else s.mcpServers.push(srv)
  st.saveState(s)
  return s.mcpServers
})

ipcMain.handle("mcp:delete", async (_e, id) => {
  const st = getStorage()
  const s = st.getState()
  s.mcpServers = s.mcpServers.filter((x) => x.id !== id)
  st.saveState(s)
  return s.mcpServers
})

ipcMain.handle("memory:save", async (_e, mem) => {
  const st = getStorage()
  const s = st.getState()
  const clean = { ...mem, content: redactSecrets(mem.content) }
  const idx = s.memories.findIndex((x) => x.id === clean.id)
  if (idx >= 0) s.memories[idx] = clean
  else s.memories.unshift(clean)
  st.saveState(s)
  return s.memories
})

ipcMain.handle("memory:delete", async (_e, id) => {
  const st = getStorage()
  const s = st.getState()
  s.memories = s.memories.filter((x) => x.id !== id)
  st.saveState(s)
  return s.memories
})

app.whenReady().then(createWindow)

app.on("window-all-closed", () => {
  terminal?.killAll()
  if (process.platform !== "darwin") app.quit()
})

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow()
})
