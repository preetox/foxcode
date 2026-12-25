const path = require("path")
const fs = require("fs")
const { redactSecrets } = require("./security")

function defaultState() {
  return {
    activeProjectPath: null,
    recentProjects: [],
    openTabs: [],
    activeTab: null,
    providers: [],
    taskHistory: [],
    settings: {
      autonomyMode: "controlled",
      theme: "dark",
      onboardingCompleted: false,
      activeProviderId: null,
      activeAgentRole: "Developer Agent",
      autosaveEnabled: true,
      autosaveDelayMs: 700,
      fontSize: 13,
      permissions: {
        filesystemRead: true,
        filesystemWrite: true,
        filesystemDelete: false,
        terminal: true,
        gitWrite: false,
        network: true,
        deploy: false,
        sensitiveFiles: false,
      },
    },
    skills: [
      {
        id: "skill-safe-refactor",
        name: "Safe Refactor",
        description: "Inspect callers, keep diffs minimal, and verify builds/tests after edits.",
        scope: "user",
        enabled: true,
        instructions: "Inspect callers before modifying shared interfaces and verify with build/typecheck after changes.",
      },
      {
        id: "skill-security-review",
        name: "Security Review",
        description: "Audit IPC boundaries, secret hygiene, path validation, and TLS rules.",
        scope: "user",
        enabled: true,
        instructions: "Never disable TLS verification, never log secrets, and validate all workspace paths.",
      },
    ],
    mcpServers: [],
    memories: [],
    githubAccount: null,
  }
}

function deepMergeState(raw) {
  const def = defaultState()
  if (!raw || typeof raw !== "object") return def
  return {
    ...def,
    activeProjectPath: typeof raw.activeProjectPath === "string" ? raw.activeProjectPath : null,
    recentProjects: Array.isArray(raw.recentProjects) ? raw.recentProjects.slice(0, 12) : [],
    openTabs: Array.isArray(raw.openTabs) ? raw.openTabs.slice(0, 20) : [],
    activeTab: typeof raw.activeTab === "string" ? raw.activeTab : null,
    providers: Array.isArray(raw.providers) ? raw.providers : [],
    taskHistory: Array.isArray(raw.taskHistory) ? raw.taskHistory.slice(0, 80) : [],
    skills: Array.isArray(raw.skills) ? raw.skills : def.skills,
    mcpServers: Array.isArray(raw.mcpServers) ? raw.mcpServers : [],
    memories: Array.isArray(raw.memories) ? raw.memories : [],
    githubAccount: raw.githubAccount && typeof raw.githubAccount === "object" ? raw.githubAccount : null,
    settings: {
      ...def.settings,
      ...(raw.settings && typeof raw.settings === "object" ? raw.settings : {}),
      permissions: {
        ...def.settings.permissions,
        ...(raw.settings && raw.settings.permissions && typeof raw.settings.permissions === "object"
          ? raw.settings.permissions
          : {}),
      },
    },
  }
}

function atomicWriteJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  const tmpPath = `${filePath}.${process.pid}.tmp`
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), "utf8")
  fs.renameSync(tmpPath, filePath)
}

function createStorage({ userDataDir, safeStorage }) {
  const statePath = path.join(userDataDir, "foxcode-state.json")
  const secretsPath = path.join(userDataDir, "foxcode-secrets.json")
  const backupsRoot = path.join(userDataDir, "backups")

  let cache = null

  function getState() {
    if (cache) return cache
    try {
      const raw = fs.readFileSync(statePath, "utf8")
      cache = deepMergeState(JSON.parse(raw))
    } catch {
      cache = defaultState()
    }
    return cache
  }

  function saveState(nextState) {
    cache = deepMergeState(nextState || getState())
    atomicWriteJson(statePath, cache)
    return cache
  }

  function loadSecretsMap() {
    try {
      return JSON.parse(fs.readFileSync(secretsPath, "utf8"))
    } catch {
      return {}
    }
  }

  function isVaultEncrypted() {
    return Boolean(safeStorage && typeof safeStorage.isEncryptionAvailable === "function" && safeStorage.isEncryptionAvailable())
  }

  function setSecret(keyId, rawValue) {
    const map = loadSecretsMap()
    const clean = String(rawValue || "").trim()
    if (!clean) {
      delete map[keyId]
    } else if (isVaultEncrypted()) {
      map[keyId] = {
        encrypted: true,
        value: safeStorage.encryptString(clean).toString("base64"),
      }
    } else {
      // Explicit fallback flag — never pretends to be OS-encrypted
      map[keyId] = {
        encrypted: false,
        value: Buffer.from(clean, "utf8").toString("base64"),
      }
    }
    atomicWriteJson(secretsPath, map)
    return { encrypted: isVaultEncrypted() }
  }

  function getSecret(keyId) {
    const map = loadSecretsMap()
    const entry = map[keyId]
    if (!entry || !entry.value) return ""
    const buf = Buffer.from(entry.value, "base64")
    if (entry.encrypted && isVaultEncrypted()) {
      try {
        return safeStorage.decryptString(buf)
      } catch {
        return ""
      }
    }
    if (entry.encrypted) return ""
    return buf.toString("utf8")
  }

  function createBackup(projectRoot, absFilePath, relativePath) {
    if (!fs.existsSync(absFilePath)) return null
    const projSlug = path.basename(projectRoot || "workspace").replace(/[^a-zA-Z0-9_-]/g, "_")
    const dir = path.join(backupsRoot, projSlug)
    fs.mkdirSync(dir, { recursive: true })
    const stamp = new Date().toISOString().replace(/[:.]/g, "-")
    const safeRel = String(relativePath || path.basename(absFilePath)).replace(/[\\/]/g, "__")
    const backupName = `${stamp}__${safeRel}`
    const backupPath = path.join(dir, backupName)
    fs.copyFileSync(absFilePath, backupPath)

    // Keep last 40 backups per project
    const files = fs
      .readdirSync(dir)
      .sort()
      .reverse()
    for (const stale of files.slice(40)) {
      try {
        fs.unlinkSync(path.join(dir, stale))
      } catch {}
    }
    return backupPath
  }

  function listBackups(projectRoot) {
    const projSlug = path.basename(projectRoot || "workspace").replace(/[^a-zA-Z0-9_-]/g, "_")
    const dir = path.join(backupsRoot, projSlug)
    if (!fs.existsSync(dir)) return []
    return fs
      .readdirSync(dir)
      .sort()
      .reverse()
      .slice(0, 30)
      .map((name) => {
        const full = path.join(dir, name)
        const stat = fs.statSync(full)
        const [timestampPart, ...rest] = name.split("__")
        return {
          id: name,
          file: rest.join("/"),
          createdAt: timestampPart,
          size: stat.size,
          path: full,
        }
      })
  }

  function readBackup(projectRoot, backupId) {
    const projSlug = path.basename(projectRoot || "workspace").replace(/[^a-zA-Z0-9_-]/g, "_")
    const safeName = path.basename(String(backupId || ""))
    const full = path.join(backupsRoot, projSlug, safeName)
    if (!fs.existsSync(full)) throw new Error("Backup not found.")
    return fs.readFileSync(full, "utf8")
  }

  function exportRedactedSettings() {
    const s = getState()
    return {
      exportedAt: new Date().toISOString(),
      appVersion: "2.0.0",
      settings: s.settings,
      skills: s.skills,
      memories: s.memories.map((m) => ({ ...m, content: redactSecrets(m.content) })),
      providers: s.providers.map((p) => ({
        id: p.id,
        name: p.name,
        kind: p.kind,
        baseUrl: p.baseUrl,
        modelId: p.modelId,
        authScheme: p.authScheme,
        // Never export secrets!
      })),
    }
  }

  function importRedactedSettings(payload) {
    if (!payload || typeof payload !== "object") {
      throw new Error("Invalid settings JSON.")
    }
    const s = getState()
    const def = defaultState()
    if (payload.settings && typeof payload.settings === "object") {
      s.settings = {
        ...def.settings,
        ...s.settings,
        theme: payload.settings.theme === "light" ? "light" : "dark",
        autonomyMode: ["manual", "controlled", "high"].includes(payload.settings.autonomyMode)
          ? payload.settings.autonomyMode
          : s.settings.autonomyMode,
        autosaveEnabled:
          typeof payload.settings.autosaveEnabled === "boolean"
            ? payload.settings.autosaveEnabled
            : s.settings.autosaveEnabled,
        fontSize:
          typeof payload.settings.fontSize === "number"
            ? Math.min(22, Math.max(11, payload.settings.fontSize))
            : s.settings.fontSize,
        permissions: {
          ...def.settings.permissions,
          ...s.settings.permissions,
          ...(payload.settings.permissions && typeof payload.settings.permissions === "object"
            ? {
                filesystemRead: Boolean(payload.settings.permissions.filesystemRead ?? s.settings.permissions.filesystemRead),
                filesystemWrite: Boolean(payload.settings.permissions.filesystemWrite ?? s.settings.permissions.filesystemWrite),
                filesystemDelete: Boolean(payload.settings.permissions.filesystemDelete ?? s.settings.permissions.filesystemDelete),
                terminal: Boolean(payload.settings.permissions.terminal ?? s.settings.permissions.terminal),
                gitWrite: Boolean(payload.settings.permissions.gitWrite ?? s.settings.permissions.gitWrite),
                network: Boolean(payload.settings.permissions.network ?? s.settings.permissions.network),
                deploy: Boolean(payload.settings.permissions.deploy ?? s.settings.permissions.deploy),
                sensitiveFiles: Boolean(payload.settings.permissions.sensitiveFiles ?? s.settings.permissions.sensitiveFiles),
              }
            : {}),
        },
      }
    }
    if (Array.isArray(payload.skills)) {
      s.skills = payload.skills.filter((sk) => sk && typeof sk.name === "string").slice(0, 50)
    }
    if (Array.isArray(payload.memories)) {
      s.memories = payload.memories.filter((m) => m && typeof m.title === "string").slice(0, 100)
    }
    return saveState(s)
  }

  return {
    statePath,
    secretsPath,
    backupsRoot,
    getState,
    saveState,
    isVaultEncrypted,
    setSecret,
    getSecret,
    createBackup,
    listBackups,
    readBackup,
    exportRedactedSettings,
    importRedactedSettings,
  }
}

module.exports = { createStorage, defaultState, atomicWriteJson }
