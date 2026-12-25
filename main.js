const { app, BrowserWindow, ipcMain, dialog, shell, safeStorage } = require("electron")
const path = require("path")
const fs = require("fs")
const { spawn, execFile } = require("child_process")

let mainWindow = null
let activeCommandProc = null

const IGNORED_DIRS = new Set([
  "node_modules",
  ".git",
  "dist",
  "build",
  "release",
  ".next",
  ".nuxt",
  "target",
  "__pycache__",
  ".venv",
  "venv",
])

function getStatePath() {
  return path.join(app.getPath("userData"), "foxcode-state.json")
}

function getSecretsPath() {
  return path.join(app.getPath("userData"), "foxcode-secrets.json")
}

function defaultState() {
  return {
    activeProjectPath: null,
    recentProjects: [],
    providers: [],
    settings: {
      autonomyMode: "manual",
      theme: "dark",
      onboardingCompleted: false,
      activeProviderId: null,
      activeAgentRole: "Developer Agent",
      permissions: {
        filesystemRead: true,
        filesystemWrite: true,
        filesystemDelete: false,
        terminal: true,
        gitWrite: false,
        network: true,
        deploy: false,
      },
    },
    skills: [
      {
        id: "skill-safe-refactor",
        name: "Safe Refactor",
        description: "Inspect callers, propose minimal diffs, and verify build/tests after edits.",
        scope: "user",
        enabled: true,
        instructions: "Always inspect references before editing shared symbols and run verification.",
      },
      {
        id: "skill-security-review",
        name: "Security Review",
        description: "Check IPC boundaries, secret handling, path validation, and dependency hygiene.",
        scope: "user",
        enabled: true,
        instructions: "Never store plaintext secrets in localStorage or commit credentials.",
      },
    ],
    mcpServers: [],
    memories: [],
  }
}

function loadState() {
  try {
    const raw = fs.readFileSync(getStatePath(), "utf8")
    const parsed = JSON.parse(raw)
    const def = defaultState()
    return {
      ...def,
      ...parsed,
      settings: {
        ...def.settings,
        ...(parsed.settings || {}),
        permissions: {
          ...def.settings.permissions,
          ...((parsed.settings && parsed.settings.permissions) || {}),
        },
      },
    }
  } catch {
    return defaultState()
  }
}

function saveState(state) {
  fs.mkdirSync(path.dirname(getStatePath()), { recursive: true })
  fs.writeFileSync(getStatePath(), JSON.stringify(state, null, 2), "utf8")
}

function loadSecretsMap() {
  try {
    return JSON.parse(fs.readFileSync(getSecretsPath(), "utf8"))
  } catch {
    return {}
  }
}

function saveSecretsMap(map) {
  fs.mkdirSync(path.dirname(getSecretsPath()), { recursive: true })
  fs.writeFileSync(getSecretsPath(), JSON.stringify(map, null, 2), "utf8")
}

function setProviderSecret(providerId, rawKey) {
  const map = loadSecretsMap()
  if (!rawKey) {
    delete map[providerId]
  } else if (safeStorage.isEncryptionAvailable()) {
    map[providerId] = {
      encrypted: true,
      value: safeStorage.encryptString(rawKey).toString("base64"),
    }
  } else {
    map[providerId] = {
      encrypted: false,
      value: Buffer.from(rawKey, "utf8").toString("base64"),
    }
  }
  saveSecretsMap(map)
}

function getProviderSecret(providerId) {
  const map = loadSecretsMap()
  const entry = map[providerId]
  if (!entry || !entry.value) return ""
  const buf = Buffer.from(entry.value, "base64")
  if (entry.encrypted && safeStorage.isEncryptionAvailable()) {
    return safeStorage.decryptString(buf)
  }
  return buf.toString("utf8")
}

function maskKey(key) {
  if (!key) return ""
  if (key.length <= 8) return "••••••••"
  return `${key.slice(0, 4)}••••${key.slice(-4)}`
}

let appState = null
function state() {
  if (!appState) appState = loadState()
  return appState
}

function resolveSafeProjectPath(relPath) {
  const root = state().activeProjectPath
  if (!root) throw new Error("No project folder selected")
  const cleaned = String(relPath || "").replace(/^[/\\]+/, "")
  const resolved = path.resolve(root, cleaned)
  const rel = path.relative(root, resolved)
  if (rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new Error("Access denied: path escapes the active workspace")
  }
  return resolved
}

function scanProjectTree(rootDir, maxDepth = 4, maxEntries = 450) {
  let count = 0
  function walk(dir, depth) {
    if (depth > maxDepth || count >= maxEntries) return []
    let entries = []
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      return []
    }
    entries.sort((a, b) => {
      if (a.isDirectory() !== b.isDirectory()) return a.isDirectory() ? -1 : 1
      return a.name.localeCompare(b.name)
    })
    const nodes = []
    for (const entry of entries) {
      if (count >= maxEntries) break
      if (IGNORED_DIRS.has(entry.name)) continue
      if (entry.name.startsWith(".env")) continue
      const full = path.join(dir, entry.name)
      const rel = path.relative(rootDir, full).replace(/\\/g, "/")
      count++
      if (entry.isDirectory()) {
        nodes.push({
          name: entry.name,
          path: full,
          relativePath: rel,
          type: "dir",
          children: walk(full, depth + 1),
        })
      } else {
        let size = 0
        try {
          size = fs.statSync(full).size
        } catch {}
        nodes.push({
          name: entry.name,
          path: full,
          relativePath: rel,
          type: "file",
          size,
        })
      }
    }
    return nodes
  }
  const tree = walk(rootDir, 0)
  return { tree, count }
}

function inspectProject(rootDir) {
  if (!rootDir || !fs.existsSync(rootDir)) return { project: null, tree: [] }
  const { tree, count } = scanProjectTree(rootDir)
  let framework = "Generic"
  let packageManager = undefined
  let dependencies = []
  let scripts = {}

  const pkgPath = path.join(rootDir, "package.json")
  if (fs.existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"))
      const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) }
      dependencies = Object.keys(deps)
      scripts = pkg.scripts || {}
      if (deps.next) framework = "Next.js"
      else if (deps.electron && deps.react) framework = "Electron + React"
      else if (deps.electron) framework = "Electron"
      else if (deps.react && deps.vite) framework = "React + Vite"
      else if (deps.react) framework = "React"
      else if (deps.vue) framework = "Vue"
      else framework = "Node.js"

      if (fs.existsSync(path.join(rootDir, "pnpm-lock.yaml"))) packageManager = "pnpm"
      else if (fs.existsSync(path.join(rootDir, "yarn.lock"))) packageManager = "yarn"
      else packageManager = "npm"
    } catch {}
  } else if (fs.existsSync(path.join(rootDir, "Cargo.toml"))) {
    framework = "Rust"
  } else if (fs.existsSync(path.join(rootDir, "go.mod"))) {
    framework = "Go"
  } else if (fs.existsSync(path.join(rootDir, "pyproject.toml")) || fs.existsSync(path.join(rootDir, "requirements.txt"))) {
    framework = "Python"
  }

  return {
    project: {
      path: rootDir,
      name: path.basename(rootDir),
      framework,
      fileCount: count,
      hasGit: fs.existsSync(path.join(rootDir, ".git")),
      packageManager,
      dependencies: dependencies.slice(0, 30),
      scripts,
    },
    tree,
  }
}

function createBackup(filePath) {
  if (!fs.existsSync(filePath)) return undefined
  const root = state().activeProjectPath
  const backupDir = path.join(app.getPath("userData"), "backups", path.basename(root || "workspace"))
  fs.mkdirSync(backupDir, { recursive: true })
  const stamp = new Date().toISOString().replace(/[:.]/g, "-")
  const backupPath = path.join(backupDir, `${stamp}_${path.basename(filePath)}`)
  fs.copyFileSync(filePath, backupPath)
  return backupPath
}

function runGit(args) {
  const root = state().activeProjectPath
  if (!root) return Promise.resolve({ ok: false, stdout: "", stderr: "No project loaded" })
  return new Promise((resolve) => {
    execFile("git", args, { cwd: root, timeout: 15000 }, (err, stdout, stderr) => {
      resolve({
        ok: !err,
        stdout: String(stdout || ""),
        stderr: String(stderr || (err ? err.message : "")),
      })
    })
  })
}

function defaultBaseUrlForKind(kind) {
  switch (kind) {
    case "openai":
      return "https://api.openai.com/v1"
    case "anthropic":
      return "https://api.anthropic.com/v1"
    case "gemini":
      return "https://generativelanguage.googleapis.com/v1beta"
    case "openrouter":
      return "https://openrouter.ai/api/v1"
    case "ollama":
      return "http://localhost:11434"
    case "lmstudio":
      return "http://localhost:1234/v1"
    default:
      return "http://localhost:11434"
  }
}

async function callProviderChat(profile, apiKey, messages) {
  const baseUrl = (profile.baseUrl || defaultBaseUrlForKind(profile.kind)).replace(/\/+$/, "")
  const headers = {
    "Content-Type": "application/json",
    ...(profile.customHeaders || {}),
  }

  if (profile.kind === "anthropic") {
    if (apiKey) headers["x-api-key"] = apiKey
    headers["anthropic-version"] = "2023-06-01"
    const systemMsg = messages.find((m) => m.role === "system")?.content
    const nonSystem = messages.filter((m) => m.role !== "system")
    const res = await fetch(`${baseUrl}/messages`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: profile.modelId || "claude-3-5-sonnet-latest",
        max_tokens: 2048,
        ...(systemMsg ? { system: systemMsg } : {}),
        messages: nonSystem,
      }),
    })
    const data = await res.json()
    if (!res.ok) throw new Error(data.error?.message || `HTTP ${res.status}`)
    const text = (data.content || []).map((c) => c.text || "").join("")
    return { reply: text, model: data.model, usage: data.usage }
  }

  if (profile.kind === "gemini") {
    const endpoint = `${baseUrl}/models/${encodeURIComponent(profile.modelId || "gemini-2.0-flash")}:generateContent?key=${encodeURIComponent(apiKey)}`
    const contents = messages
      .filter((m) => m.role !== "system")
      .map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      }))
    const systemInstruction = messages.find((m) => m.role === "system")?.content
    const res = await fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify({
        ...(systemInstruction ? { systemInstruction: { parts: [{ text: systemInstruction }] } } : {}),
        contents,
      }),
    })
    const data = await res.json()
    if (!res.ok) throw new Error(data.error?.message || `HTTP ${res.status}`)
    const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || ""
    return { reply: text, model: profile.modelId }
  }

  if (profile.kind === "ollama") {
    const res = await fetch(`${baseUrl}/api/chat`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: profile.modelId || "llama3.2",
        messages,
        stream: false,
      }),
    })
    const data = await res.json()
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
    return { reply: data.message?.content || "", model: data.model }
  }

  // OpenAI / OpenRouter / LM Studio / Custom OpenAI-compatible
  if (apiKey && profile.authScheme !== "none") {
    if (profile.authScheme === "x-api-key") headers["x-api-key"] = apiKey
    else headers["Authorization"] = `Bearer ${apiKey}`
  }
  const apiPath = profile.apiPath || "/chat/completions"
  const res = await fetch(`${baseUrl}${apiPath.startsWith("/") ? apiPath : `/${apiPath}`}`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model: profile.modelId || "gpt-4o-mini",
      messages,
      temperature: 0.2,
    }),
  })
  const data = await res.json()
  if (!res.ok) throw new Error(data.error?.message || `HTTP ${res.status}`)
  const text = data.choices?.[0]?.message?.content || ""
  return { reply: text, model: data.model, usage: data.usage }
}

const createWindow = () => {
  const iconPath = path.join(__dirname, "assets", "icon.png")

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1024,
    minHeight: 680,
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "src", "preload.js"),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
    backgroundColor: "#0a0a0f",
    show: false,
  })

  mainWindow.setMenuBarVisibility(false)
  mainWindow.once("ready-to-show", () => mainWindow.show())

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://") || url.startsWith("http://")) {
      shell.openExternal(url)
    }
    return { action: "deny" }
  })

  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (!url.startsWith("file://") && !url.startsWith("http://localhost")) {
      event.preventDefault()
    }
  })

  mainWindow.loadFile(path.join(__dirname, "dist", "index.html"))
}

// ---------- IPC Registration ----------

ipcMain.handle("app:info", async () => ({
  version: app.getVersion(),
  platform: process.platform,
  userDataPath: app.getPath("userData"),
  safeStorageAvailable: safeStorage.isEncryptionAvailable(),
}))

ipcMain.handle("fs:open-project", async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    properties: ["openDirectory"],
    title: "Select Project Folder",
  })
  if (res.canceled || !res.filePaths.length) {
    const current = inspectProject(state().activeProjectPath)
    return { canceled: true, ...current }
  }
  const chosen = res.filePaths[0]
  const s = state()
  s.activeProjectPath = chosen
  s.recentProjects = [chosen, ...s.recentProjects.filter((p) => p !== chosen)].slice(0, 8)
  saveState(s)
  return { canceled: false, ...inspectProject(chosen) }
})

ipcMain.handle("fs:get-active-project", async () => {
  const s = state()
  const info = inspectProject(s.activeProjectPath)
  return { ...info, recentProjects: s.recentProjects }
})

ipcMain.handle("fs:load-project", async (_e, dirPath) => {
  if (!dirPath || !fs.existsSync(dirPath)) {
    throw new Error("Project folder no longer exists")
  }
  const s = state()
  s.activeProjectPath = dirPath
  s.recentProjects = [dirPath, ...s.recentProjects.filter((p) => p !== dirPath)].slice(0, 8)
  saveState(s)
  return inspectProject(dirPath)
})

ipcMain.handle("fs:read", async (_e, relPath) => {
  const target = resolveSafeProjectPath(relPath)
  const stat = await fs.promises.stat(target)
  if (stat.size > 1024 * 1024 * 2) {
    throw new Error("File larger than 2 MB limit")
  }
  const content = await fs.promises.readFile(target, "utf8")
  return { content, path: relPath, size: stat.size }
})

ipcMain.handle("fs:write", async (_e, relPath, content) => {
  if (!state().settings.permissions.filesystemWrite) {
    throw new Error("Filesystem write permission is disabled in Settings")
  }
  const target = resolveSafeProjectPath(relPath)
  const backupPath = createBackup(target)
  await fs.promises.mkdir(path.dirname(target), { recursive: true })
  await fs.promises.writeFile(target, String(content ?? ""), "utf8")
  return { ok: true, backupPath }
})

ipcMain.handle("fs:create", async (_e, relPath, content) => {
  if (!state().settings.permissions.filesystemWrite) {
    throw new Error("Filesystem write permission is disabled in Settings")
  }
  const target = resolveSafeProjectPath(relPath)
  if (fs.existsSync(target)) throw new Error("File already exists")
  await fs.promises.mkdir(path.dirname(target), { recursive: true })
  await fs.promises.writeFile(target, String(content ?? ""), "utf8")
  return { ok: true }
})

ipcMain.handle("fs:delete", async (_e, relPath) => {
  if (!state().settings.permissions.filesystemDelete) {
    throw new Error("Filesystem delete permission is disabled in Settings")
  }
  const target = resolveSafeProjectPath(relPath)
  const backupPath = createBackup(target)
  await fs.promises.unlink(target)
  return { ok: true, backupPath }
})

ipcMain.handle("fs:search", async (_e, query) => {
  const root = state().activeProjectPath
  const q = String(query || "").trim().toLowerCase()
  if (!root || !q) return []
  const results = []
  function walk(dir, depth) {
    if (depth > 4 || results.length >= 80) return
    let entries = []
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (results.length >= 80) break
      if (IGNORED_DIRS.has(entry.name) || entry.name.startsWith(".env")) continue
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) walk(full, depth + 1)
      else {
        try {
          const stat = fs.statSync(full)
          if (stat.size > 200 * 1024) continue
          const lines = fs.readFileSync(full, "utf8").split(/\r?\n/)
          for (let i = 0; i < lines.length; i++) {
            if (lines[i].toLowerCase().includes(q)) {
              results.push({
                path: path.relative(root, full).replace(/\\/g, "/"),
                line: i + 1,
                text: lines[i].trim().slice(0, 140),
              })
              if (results.length >= 80) break
            }
          }
        } catch {}
      }
    }
  }
  walk(root, 0)
  return results
})

// Terminal
ipcMain.handle("terminal:run", async (_e, command) => {
  if (!state().settings.permissions.terminal) {
    throw new Error("Terminal execution is disabled in Settings")
  }
  const cmd = String(command || "").trim()
  if (!cmd) throw new Error("Empty command")
  const cwd = state().activeProjectPath || app.getPath("home")
  const started = Date.now()
  const id = `cmd_${started}`

  return new Promise((resolve) => {
    const isWin = process.platform === "win32"
    const shellBin = isWin ? "powershell.exe" : "/bin/sh"
    const shellArgs = isWin ? ["-NoProfile", "-NonInteractive", "-Command", cmd] : ["-lc", cmd]

    const proc = spawn(shellBin, shellArgs, { cwd, windowsHide: true })
    activeCommandProc = proc
    let stdout = ""
    let stderr = ""

    proc.stdout.on("data", (chunk) => {
      const text = chunk.toString("utf8")
      stdout += text
      mainWindow?.webContents.send("terminal:chunk", { stream: "stdout", text })
    })
    proc.stderr.on("data", (chunk) => {
      const text = chunk.toString("utf8")
      stderr += text
      mainWindow?.webContents.send("terminal:chunk", { stream: "stderr", text })
    })
    proc.on("close", (code) => {
      if (activeCommandProc === proc) activeCommandProc = null
      resolve({
        id,
        command: cmd,
        cwd,
        stdout,
        stderr,
        exitCode: code,
        durationMs: Date.now() - started,
      })
    })
    proc.on("error", (err) => {
      if (activeCommandProc === proc) activeCommandProc = null
      resolve({
        id,
        command: cmd,
        cwd,
        stdout,
        stderr: err.message,
        exitCode: 1,
        durationMs: Date.now() - started,
      })
    })
  })
})

ipcMain.handle("terminal:kill", async () => {
  if (activeCommandProc) {
    activeCommandProc.kill()
    activeCommandProc = null
  }
  return { ok: true }
})

// Git
ipcMain.handle("git:status", async () => {
  const root = state().activeProjectPath
  if (!root || !fs.existsSync(path.join(root, ".git"))) {
    return { isRepo: false, branch: "", ahead: 0, behind: 0, files: [] }
  }
  const res = await runGit(["status", "--porcelain=v1", "-b"])
  if (!res.ok) {
    return { isRepo: true, branch: "", ahead: 0, behind: 0, files: [], error: res.stderr }
  }
  const lines = res.stdout.split(/\r?\n/).filter(Boolean)
  let branch = "HEAD"
  const files = []
  for (const line of lines) {
    if (line.startsWith("## ")) {
      branch = line.slice(3).split("...")[0].trim()
    } else if (line.length >= 4) {
      files.push({
        indexStatus: line[0],
        workTreeStatus: line[1],
        path: line.slice(3).trim(),
      })
    }
  }
  return { isRepo: true, branch, ahead: 0, behind: 0, files }
})

ipcMain.handle("git:diff", async (_e, relPath) => {
  const args = relPath ? ["diff", "--", relPath] : ["diff"]
  const res = await runGit(args)
  return { diff: res.stdout || res.stderr || "No unstaged changes." }
})

ipcMain.handle("git:branches", async () => {
  const res = await runGit(["branch", "--list"])
  const lines = res.stdout.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  let current = ""
  const branches = lines.map((l) => {
    if (l.startsWith("* ")) {
      current = l.slice(2).trim()
      return current
    }
    return l
  })
  return { current, branches }
})

ipcMain.handle("git:commit", async (_e, message, files) => {
  if (!state().settings.permissions.gitWrite) {
    throw new Error("Git write permission is disabled in Settings")
  }
  const msg = String(message || "").trim()
  if (!msg) throw new Error("Commit message is required")
  const addArgs = Array.isArray(files) && files.length ? ["add", "--", ...files] : ["add", "-A"]
  const addRes = await runGit(addArgs)
  if (!addRes.ok) return { ok: false, output: addRes.stderr }
  const commitRes = await runGit(["commit", "-m", msg])
  return { ok: commitRes.ok, output: commitRes.stdout || commitRes.stderr }
})

// Providers & AI
ipcMain.handle("providers:get", async () => {
  return state().providers.map((p) => {
    const key = getProviderSecret(p.id)
    return { ...p, hasKey: Boolean(key), keyPreview: maskKey(key) }
  })
})

ipcMain.handle("providers:save", async (_e, input) => {
  const s = state()
  const id = input.id || `prov_${Date.now()}`
  const existingIdx = s.providers.findIndex((p) => p.id === id)
  const profile = {
    id,
    name: String(input.name || "Provider").trim(),
    kind: input.kind || "openai",
    baseUrl: String(input.baseUrl || defaultBaseUrlForKind(input.kind)).trim(),
    apiPath: input.apiPath || undefined,
    modelId: String(input.modelId || "").trim(),
    authScheme: input.authScheme || "bearer",
    customHeaders: input.customHeaders || undefined,
    isDefault: Boolean(input.isDefault),
    status: "unknown",
  }

  if (profile.isDefault) {
    s.providers.forEach((p) => (p.isDefault = false))
    s.settings.activeProviderId = id
  }
  if (existingIdx >= 0) s.providers[existingIdx] = profile
  else s.providers.push(profile)

  if (!s.settings.activeProviderId) s.settings.activeProviderId = id
  if (typeof input.apiKey === "string" && input.apiKey.trim()) {
    setProviderSecret(id, input.apiKey.trim())
  }
  saveState(s)
  const storedKey = getProviderSecret(id)
  return { ...profile, hasKey: Boolean(storedKey), keyPreview: maskKey(storedKey) }
})

ipcMain.handle("providers:remove", async (_e, id) => {
  const s = state()
  s.providers = s.providers.filter((p) => p.id !== id)
  if (s.settings.activeProviderId === id) {
    s.settings.activeProviderId = s.providers[0]?.id || null
  }
  setProviderSecret(id, "")
  saveState(s)
  return { ok: true }
})

ipcMain.handle("providers:detect-local", async () => {
  const out = {
    ollama: { running: false, models: [] },
    lmstudio: { running: false, models: [] },
  }
  try {
    const r = await fetch("http://localhost:11434/api/tags", { signal: AbortSignal.timeout(1800) })
    if (r.ok) {
      const data = await r.json()
      out.ollama.running = true
      out.ollama.models = (data.models || []).map((m) => m.name).filter(Boolean)
    }
  } catch {}
  try {
    const r = await fetch("http://localhost:1234/v1/models", { signal: AbortSignal.timeout(1800) })
    if (r.ok) {
      const data = await r.json()
      out.lmstudio.running = true
      out.lmstudio.models = (data.data || []).map((m) => m.id).filter(Boolean)
    }
  } catch {}
  return out
})

ipcMain.handle("providers:test", async (_e, id) => {
  const s = state()
  const profile = s.providers.find((p) => p.id === id)
  if (!profile) return { ok: false, message: "Provider not found" }
  const apiKey = getProviderSecret(id)
  try {
    const result = await callProviderChat(profile, apiKey, [
      { role: "user", content: "Reply with exactly: OK" },
    ])
    profile.status = "healthy"
    delete profile.lastError
    saveState(s)
    return { ok: true, message: `Connected (${result.model || profile.modelId}): ${result.reply.slice(0, 60)}` }
  } catch (err) {
    profile.status = "error"
    profile.lastError = err.message
    saveState(s)
    return { ok: false, message: err.message }
  }
})

ipcMain.handle("ai:chat", async (_e, payload) => {
  const profile = state().providers.find((p) => p.id === payload.providerId)
  if (!profile) {
    return { ok: false, reply: "", error: "No active AI provider configured" }
  }
  const apiKey = getProviderSecret(profile.id)
  try {
    const res = await callProviderChat(profile, apiKey, payload.messages || [])
    return { ok: true, ...res }
  } catch (err) {
    return { ok: false, reply: "", error: err.message }
  }
})

// Settings, Skills, MCP, Memory
ipcMain.handle("store:get-state", async () => {
  const s = state()
  return {
    settings: s.settings,
    skills: s.skills,
    mcpServers: s.mcpServers,
    memories: s.memories,
  }
})

ipcMain.handle("settings:update", async (_e, patch) => {
  const s = state()
  s.settings = {
    ...s.settings,
    ...patch,
    permissions: {
      ...s.settings.permissions,
      ...(patch.permissions || {}),
    },
  }
  saveState(s)
  return s.settings
})

ipcMain.handle("skills:save", async (_e, skill) => {
  const s = state()
  const idx = s.skills.findIndex((x) => x.id === skill.id)
  if (idx >= 0) s.skills[idx] = skill
  else s.skills.push(skill)
  saveState(s)
  return s.skills
})

ipcMain.handle("skills:delete", async (_e, id) => {
  const s = state()
  s.skills = s.skills.filter((x) => x.id !== id)
  saveState(s)
  return s.skills
})

ipcMain.handle("mcp:save", async (_e, srv) => {
  const s = state()
  const idx = s.mcpServers.findIndex((x) => x.id === srv.id)
  if (idx >= 0) s.mcpServers[idx] = srv
  else s.mcpServers.push(srv)
  saveState(s)
  return s.mcpServers
})

ipcMain.handle("mcp:delete", async (_e, id) => {
  const s = state()
  s.mcpServers = s.mcpServers.filter((x) => x.id !== id)
  saveState(s)
  return s.mcpServers
})

ipcMain.handle("memory:save", async (_e, mem) => {
  const s = state()
  const idx = s.memories.findIndex((x) => x.id === mem.id)
  if (idx >= 0) s.memories[idx] = mem
  else s.memories.unshift(mem)
  saveState(s)
  return s.memories
})

ipcMain.handle("memory:delete", async (_e, id) => {
  const s = state()
  s.memories = s.memories.filter((x) => x.id !== id)
  saveState(s)
  return s.memories
})

ipcMain.handle("app:open-external", async (_e, url) => {
  if (typeof url === "string" && (url.startsWith("https://") || url.startsWith("http://"))) {
    await shell.openExternal(url)
    return { ok: true }
  }
  return { ok: false }
})

app.whenReady().then(createWindow)

app.on("window-all-closed", () => {
  if (activeCommandProc) activeCommandProc.kill()
  if (process.platform !== "darwin") app.quit()
})

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow()
})
