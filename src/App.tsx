import React, { useCallback, useEffect, useMemo, useRef, useState } from "react"
import FoxCodeLogo from "./FoxCodeLogo"
import { CommandPalette, type CommandAction } from "./components/CommandPalette"
import { FileTree } from "./components/FileTree"
import {
  IconBlocks,
  IconBot,
  IconCheck,
  IconClose,
  IconCpu,
  IconFile,
  IconFolder,
  IconGit,
  IconPlay,
  IconPlus,
  IconSearch,
  IconSend,
  IconSettings,
  IconShield,
  IconTerminal,
  IconTrash,
  IconWorkspace,
} from "./components/Icons"
import type {
  AutonomyMode,
  BottomTab,
  ChatMessage,
  FileTreeNode,
  FoxCodeSettings,
  GitStatusResult,
  McpServerItem,
  MemoryItem,
  ProjectSummary,
  ProviderKind,
  ProviderProfile,
  SidebarSection,
  SkillItem,
} from "./types"

const DEFAULT_SETTINGS: FoxCodeSettings = {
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
}

const PROVIDER_DEFAULTS: Record<
  ProviderKind,
  { label: string; baseUrl: string; modelId: string; authScheme: ProviderProfile["authScheme"]; needsKey: boolean }
> = {
  openai: { label: "OpenAI", baseUrl: "https://api.openai.com/v1", modelId: "gpt-4o-mini", authScheme: "bearer", needsKey: true },
  anthropic: { label: "Anthropic", baseUrl: "https://api.anthropic.com/v1", modelId: "claude-3-5-sonnet-latest", authScheme: "x-api-key", needsKey: true },
  gemini: { label: "Google Gemini", baseUrl: "https://generativelanguage.googleapis.com/v1beta", modelId: "gemini-2.0-flash", authScheme: "query-key", needsKey: true },
  openrouter: { label: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1", modelId: "openai/gpt-4o-mini", authScheme: "bearer", needsKey: true },
  ollama: { label: "Ollama (Local)", baseUrl: "http://localhost:11434", modelId: "llama3.2", authScheme: "none", needsKey: false },
  lmstudio: { label: "LM Studio (Local)", baseUrl: "http://localhost:1234/v1", modelId: "local-model", authScheme: "none", needsKey: false },
  custom: { label: "Custom OpenAI-Compatible", baseUrl: "http://localhost:8080/v1", modelId: "custom-model", authScheme: "bearer", needsKey: false },
}

const AGENT_ROLES = [
  { name: "Architect Agent", desc: "Plans module structure, IPC contracts, and clean boundaries." },
  { name: "Developer Agent", desc: "Implements features, writes TypeScript/React/Node code, and edits files." },
  { name: "Debugger Agent", desc: "Inspects stack traces, terminal logs, and isolates root causes." },
  { name: "Tester Agent", desc: "Runs builds, typechecks, and automated test suites honestly." },
  { name: "Security Reviewer", desc: "Audits permissions, path safety, secret handling, and IPC." },
  { name: "DevOps Agent", desc: "Prepares Git commits, GitHub Actions, Cloudflare, or Vercel configs." },
]

export default function App() {
  const api = window.foxcode
  const isElectron = Boolean(api)

  const [section, setSection] = useState<SidebarSection>("workspace")
  const [bottomTab, setBottomTab] = useState<BottomTab>("terminal")
  const [bottomCollapsed, setBottomCollapsed] = useState(false)
  const [showInspector, setShowInspector] = useState(true)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [toast, setToast] = useState<string | null>(null)

  const [settings, setSettings] = useState<FoxCodeSettings>(DEFAULT_SETTINGS)
  const [appInfo, setAppInfo] = useState<{ version: string; platform: string; userDataPath: string; safeStorageAvailable: boolean } | null>(null)

  // Project & Files
  const [project, setProject] = useState<ProjectSummary | null>(null)
  const [tree, setTree] = useState<FileTreeNode[]>([])
  const [recentProjects, setRecentProjects] = useState<string[]>([])
  const [activeFile, setActiveFile] = useState<string | null>(null)
  const [editorText, setEditorText] = useState<string>("")
  const [savedText, setSavedText] = useState<string>("")
  const [modifiedFiles, setModifiedFiles] = useState<string[]>([])
  const [fileSearchQuery, setFileSearchQuery] = useState("")
  const [fileSearchResults, setFileSearchResults] = useState<Array<{ path: string; line: number; text: string }>>([])
  const [newFileName, setNewFileName] = useState("")

  // Terminal
  const [termInput, setTermInput] = useState("")
  const [termOutput, setTermOutput] = useState<string>("FOXCODE Terminal ready. Select a project folder and enter any shell command.\n")
  const [termRunning, setTermRunning] = useState(false)
  const [logs, setLogs] = useState<string[]>([])
  const termEndRef = useRef<HTMLDivElement>(null)

  // Preview
  const [previewUrl, setPreviewUrl] = useState("http://localhost:5173")
  const [loadedPreviewUrl, setLoadedPreviewUrl] = useState("")

  // Git
  const [gitStatus, setGitStatus] = useState<GitStatusResult | null>(null)
  const [gitDiffText, setGitDiffText] = useState("")
  const [commitMessage, setCommitMessage] = useState("")

  // Providers & AI Chat
  const [providers, setProviders] = useState<ProviderProfile[]>([])
  const [localModelsInfo, setLocalModelsInfo] = useState<{
    ollama: { running: boolean; models: string[] }
    lmstudio: { running: boolean; models: string[] }
  } | null>(null)
  const [chatInput, setChatInput] = useState("")
  const [chatBusy, setChatBusy] = useState(false)
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      timestamp: new Date().toLocaleTimeString(),
      content:
        "Welcome to FOXCODE. Open a project folder on the left or configure a local/API AI provider in Providers to start coding. Every file write or shell command respects your selected Autonomy Mode.",
    },
  ])

  // Provider form
  const [provKind, setProvKind] = useState<ProviderKind>("openai")
  const [provName, setProvName] = useState("OpenAI")
  const [provBaseUrl, setProvBaseUrl] = useState(PROVIDER_DEFAULTS.openai.baseUrl)
  const [provModel, setProvModel] = useState(PROVIDER_DEFAULTS.openai.modelId)
  const [provKey, setProvKey] = useState("")
  const [provAuth, setProvAuth] = useState<ProviderProfile["authScheme"]>("bearer")

  // Skills, MCP, Memory
  const [skills, setSkills] = useState<SkillItem[]>([])
  const [newSkillName, setNewSkillName] = useState("")
  const [newSkillDesc, setNewSkillDesc] = useState("")
  const [newSkillPrompt, setNewSkillPrompt] = useState("")
  const [mcpServers, setMcpServers] = useState<McpServerItem[]>([])
  const [newMcpName, setNewMcpName] = useState("")
  const [newMcpCmd, setNewMcpCmd] = useState("")
  const [memories, setMemories] = useState<MemoryItem[]>([])
  const [newMemTitle, setNewMemTitle] = useState("")
  const [newMemBody, setNewMemBody] = useState("")

  // Pending approval action (used in Manual / Controlled mode)
  const [pendingApproval, setPendingApproval] = useState<{
    title: string
    detail: string
    onApprove: () => Promise<void>
  } | null>(null)

  const notify = useCallback((msg: string) => {
    setToast(msg)
    setLogs((prev) => [`[${new Date().toLocaleTimeString()}] ${msg}`, ...prev].slice(0, 120))
  }, [])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 3500)
    return () => clearTimeout(t)
  }, [toast])

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", settings.theme)
  }, [settings.theme])

  // Initial load from Electron main process
  useEffect(() => {
    if (!api) return
    ;(async () => {
      try {
        const [info, st, projState, provList] = await Promise.all([
          api.getAppInfo(),
          api.getState(),
          api.getActiveProject(),
          api.getProviders(),
        ])
        setAppInfo(info)
        setSettings(st.settings)
        setSkills(st.skills)
        setMcpServers(st.mcpServers)
        setMemories(st.memories)
        setProject(projState.project)
        setTree(projState.tree)
        setRecentProjects(projState.recentProjects || [])
        setProviders(provList)
        if (projState.project?.hasGit) {
          const gs = await api.gitStatus()
          setGitStatus(gs)
        }
      } catch (err) {
        notify(`Init warning: ${(err as Error).message}`)
      }
    })()

    const unsub = api.onTerminalChunk((chunk) => {
      setTermOutput((prev) => prev + chunk.text)
    })
    return unsub
  }, [api, notify])

  useEffect(() => {
    termEndRef.current?.scrollIntoView({ behavior: "smooth" })
  }, [termOutput])

  const isDirty = activeFile !== null && editorText !== savedText

  const handleOpenProject = useCallback(async () => {
    if (!api) {
      notify("Desktop Electron bridge unavailable in browser preview mode.")
      return
    }
    const res = await api.openProject()
    if (!res.canceled && res.project) {
      setProject(res.project)
      setTree(res.tree)
      setActiveFile(null)
      setEditorText("")
      setSavedText("")
      const projInfo = await api.getActiveProject()
      setRecentProjects(projInfo.recentProjects)
      if (res.project.hasGit) {
        setGitStatus(await api.gitStatus())
      } else {
        setGitStatus(null)
      }
      notify(`Opened project: ${res.project.name} (${res.project.framework})`)
    }
  }, [api, notify])

  const handleLoadRecent = useCallback(
    async (dirPath: string) => {
      if (!api) return
      try {
        const res = await api.loadProjectPath(dirPath)
        setProject(res.project)
        setTree(res.tree)
        setActiveFile(null)
        setEditorText("")
        setSavedText("")
        if (res.project?.hasGit) setGitStatus(await api.gitStatus())
        notify(`Loaded ${res.project?.name}`)
        setSection("workspace")
      } catch (err) {
        notify((err as Error).message)
      }
    },
    [api, notify]
  )

  const handleSelectFile = useCallback(
    async (relPath: string) => {
      if (!api) return
      try {
        const res = await api.readFile(relPath)
        setActiveFile(relPath)
        setEditorText(res.content)
        setSavedText(res.content)
      } catch (err) {
        notify(`Could not open ${relPath}: ${(err as Error).message}`)
      }
    },
    [api, notify]
  )

  const performSaveFile = useCallback(async () => {
    if (!api || !activeFile) return
    const res = await api.writeFile(activeFile, editorText)
    if (res.ok) {
      setSavedText(editorText)
      setModifiedFiles((prev) => (prev.includes(activeFile) ? prev : [...prev, activeFile]))
      notify(`Saved ${activeFile}${res.backupPath ? " (backup created)" : ""}`)
      if (project?.hasGit) setGitStatus(await api.gitStatus())
    }
  }, [api, activeFile, editorText, notify, project?.hasGit])

  const handleSaveFile = useCallback(() => {
    if (!activeFile) return
    if (settings.autonomyMode === "manual") {
      setPendingApproval({
        title: `Write File: ${activeFile}`,
        detail: "Manual mode requires confirmation before modifying files on disk. A backup snapshot will be created automatically.",
        onApprove: performSaveFile,
      })
      return
    }
    void performSaveFile()
  }, [activeFile, performSaveFile, settings.autonomyMode])

  const handleCreateFile = async () => {
    if (!api || !newFileName.trim()) return
    try {
      await api.createFile(newFileName.trim(), "")
      const proj = await api.getActiveProject()
      setTree(proj.tree)
      await handleSelectFile(newFileName.trim())
      setNewFileName("")
      notify(`Created ${newFileName.trim()}`)
    } catch (err) {
      notify((err as Error).message)
    }
  }

  const handleSearchFiles = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!api || !fileSearchQuery.trim()) return
    const hits = await api.searchFiles(fileSearchQuery)
    setFileSearchResults(hits)
  }

  const performRunCommand = useCallback(
    async (cmd: string) => {
      if (!api || !cmd.trim()) return
      setBottomCollapsed(false)
      setBottomTab("terminal")
      setTermRunning(true)
      setTermOutput((prev) => `${prev}\n$ ${cmd}\n`)
      const res = await api.runCommand(cmd)
      setTermRunning(false)
      setTermOutput((prev) => `${prev}[exit ${res.exitCode ?? "?"} in ${res.durationMs}ms]\n`)
      if (project?.hasGit) {
        setGitStatus(await api.gitStatus())
      }
    },
    [api, project?.hasGit]
  )

  const handleRunTerminal = (e: React.FormEvent) => {
    e.preventDefault()
    const cmd = termInput.trim()
    if (!cmd) return
    setTermInput("")
    if (settings.autonomyMode === "manual") {
      setPendingApproval({
        title: "Run Terminal Command",
        detail: `Shell command: ${cmd}`,
        onApprove: () => performRunCommand(cmd),
      })
      return
    }
    void performRunCommand(cmd)
  }

  const handleChangeAutonomy = async (mode: AutonomyMode) => {
    setSettings((prev) => ({ ...prev, autonomyMode: mode }))
    if (api) {
      const updated = await api.updateSettings({ autonomyMode: mode })
      setSettings(updated)
    }
    notify(`Autonomy mode switched to ${mode.toUpperCase()}`)
  }

  const handleToggleTheme = async () => {
    const next = settings.theme === "dark" ? "light" : "dark"
    setSettings((prev) => ({ ...prev, theme: next }))
    if (api) await api.updateSettings({ theme: next })
  }

  const handleTogglePermission = async (key: keyof FoxCodeSettings["permissions"]) => {
    const nextPerms = { ...settings.permissions, [key]: !settings.permissions[key] }
    setSettings((prev) => ({ ...prev, permissions: nextPerms }))
    if (api) await api.updateSettings({ permissions: nextPerms })
  }

  const activeProvider = useMemo(
    () => providers.find((p) => p.id === settings.activeProviderId) || providers[0] || null,
    [providers, settings.activeProviderId]
  )

  const handleSaveProvider = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!api) return
    const saved = await api.saveProvider({
      name: provName,
      kind: provKind,
      baseUrl: provBaseUrl,
      modelId: provModel,
      authScheme: provAuth,
      apiKey: provKey,
      isDefault: providers.length === 0,
    })
    const list = await api.getProviders()
    setProviders(list)
    setSettings((prev) => ({ ...prev, activeProviderId: prev.activeProviderId || saved.id }))
    setProvKey("")
    notify(`Saved provider "${saved.name}" (key encrypted via OS vault)`)
  }

  const handleDetectLocal = async () => {
    if (!api) return
    const found = await api.detectLocalModels()
    setLocalModelsInfo(found)
    if (found.ollama.running && found.ollama.models.length > 0) {
      await api.saveProvider({
        name: `Ollama (${found.ollama.models[0]})`,
        kind: "ollama",
        baseUrl: "http://localhost:11434",
        modelId: found.ollama.models[0],
        authScheme: "none",
        isDefault: providers.length === 0,
      })
      setProviders(await api.getProviders())
      notify(`Detected Ollama with ${found.ollama.models.length} model(s)`)
    } else if (found.lmstudio.running && found.lmstudio.models.length > 0) {
      await api.saveProvider({
        name: `LM Studio (${found.lmstudio.models[0]})`,
        kind: "lmstudio",
        baseUrl: "http://localhost:1234/v1",
        modelId: found.lmstudio.models[0],
        authScheme: "none",
        isDefault: providers.length === 0,
      })
      setProviders(await api.getProviders())
      notify(`Detected LM Studio with ${found.lmstudio.models.length} model(s)`)
    } else {
      notify("No local Ollama (11434) or LM Studio (1234) server detected")
    }
  }

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault()
    const text = chatInput.trim()
    if (!text || chatBusy) return

    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: "user",
      content: text,
      timestamp: new Date().toLocaleTimeString(),
    }
    setMessages((prev) => [...prev, userMsg])
    setChatInput("")

    if (!api || !activeProvider) {
      setMessages((prev) => [
        ...prev,
        {
          id: `sys_${Date.now()}`,
          role: "assistant",
          timestamp: new Date().toLocaleTimeString(),
          content:
            "No AI provider is configured yet. Open the Providers tab to connect OpenAI, Anthropic, Gemini, OpenRouter, or detect a local Ollama / LM Studio model.",
        },
      ])
      return
    }

    setChatBusy(true)
    const enabledSkills = skills.filter((s) => s.enabled).map((s) => `- ${s.name}: ${s.instructions}`).join("\n")
    const projectCtx = project
      ? `Active project: ${project.name} (${project.framework}) at ${project.path}. Active file: ${activeFile || "none"}.`
      : "No project folder opened yet."
    const systemPrompt = [
      `You are FOXCODE (${settings.activeAgentRole}), a local-first autonomous AI coding assistant.`,
      projectCtx,
      enabledSkills ? `Enabled skills:\n${enabledSkills}` : "",
      "Be concise, honest, and never claim to have run commands or modified files unless actually executed.",
    ]
      .filter(Boolean)
      .join("\n\n")

    const history = messages
      .filter((m) => m.role === "user" || m.role === "assistant")
      .slice(-10)
      .map((m) => ({ role: m.role as "user" | "assistant", content: m.content }))

    const res = await api.sendAiChat({
      providerId: activeProvider.id,
      messages: [
        { role: "system", content: systemPrompt },
        ...history,
        { role: "user", content: text },
      ],
    })
    setChatBusy(false)

    setMessages((prev) => [
      ...prev,
      {
        id: `a_${Date.now()}`,
        role: "assistant",
        timestamp: new Date().toLocaleTimeString(),
        content: res.ok ? res.reply : `Provider error: ${res.error || "Request failed"}`,
      },
    ])
  }

  const refreshGit = async () => {
    if (!api) return
    const [gs, gd] = await Promise.all([api.gitStatus(), api.gitDiff()])
    setGitStatus(gs)
    setGitDiffText(gd.diff)
  }

  const handleGitCommit = async () => {
    if (!api || !commitMessage.trim()) return
    const run = async () => {
      const res = await api.gitCommit(commitMessage.trim())
      notify(res.ok ? `Committed: ${commitMessage.trim()}` : `Git error: ${res.output}`)
      setCommitMessage("")
      await refreshGit()
    }
    setPendingApproval({
      title: "Create Git Commit",
      detail: `Stage all changes and commit with message: "${commitMessage.trim()}"`,
      onApprove: run,
    })
  }

  // Global keyboard shortcuts (Ctrl+K, Ctrl+S)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault()
        setPaletteOpen((v) => !v)
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        if (activeFile && isDirty) {
          e.preventDefault()
          handleSaveFile()
        }
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [activeFile, handleSaveFile, isDirty])

  const commandActions: CommandAction[] = useMemo(
    () => [
      { id: "open-proj", label: "Open Project Folder...", category: "Project", shortcut: "Folder", run: () => void handleOpenProject() },
      { id: "nav-ws", label: "Go to Workspace (Editor & Agent)", category: "View", run: () => setSection("workspace") },
      { id: "nav-proj", label: "Go to Projects & Memory", category: "View", run: () => setSection("projects") },
      { id: "nav-agents", label: "Go to Agents & Autonomy", category: "View", run: () => setSection("agents") },
      { id: "nav-git", label: "Go to Git & Deployment", category: "View", run: () => { setSection("git"); void refreshGit() } },
      { id: "nav-prov", label: "Go to AI Provider Manager", category: "View", run: () => setSection("providers") },
      { id: "nav-skills", label: "Go to Skills & MCP", category: "View", run: () => setSection("skills") },
      { id: "nav-set", label: "Go to Settings", category: "View", run: () => setSection("settings") },
      { id: "detect-local", label: "Detect Local Ollama / LM Studio Models", category: "AI", run: () => void handleDetectLocal() },
      { id: "toggle-term", label: "Toggle Bottom Panel", category: "Panel", run: () => setBottomCollapsed((c) => !c) },
      { id: "toggle-insp", label: "Toggle Right Inspector", category: "Panel", run: () => setShowInspector((s) => !s) },
      { id: "toggle-theme", label: "Switch Dark / Light Theme", category: "Theme", run: () => void handleToggleTheme() },
      { id: "mode-manual", label: "Set Autonomy: Manual", category: "Safety", run: () => void handleChangeAutonomy("manual") },
      { id: "mode-ctrl", label: "Set Autonomy: Controlled", category: "Safety", run: () => void handleChangeAutonomy("controlled") },
      { id: "mode-high", label: "Set Autonomy: High Autonomy", category: "Safety", run: () => void handleChangeAutonomy("high") },
    ],
    [handleOpenProject]
  )

  return (
    <div className={`fc-shell ${showInspector ? "" : "fc-shell--no-inspector"}`}>
      {/* Top Bar */}
      <header className="fc-topbar">
        <div className="fc-brand">
          <FoxCodeLogo variant="icon" size={32} animated />
          <span className="fc-brand__word">
            <span className="fc-brand__fox">FOX</span>
            <span className="fc-brand__code">CODE</span>
          </span>
        </div>

        <button type="button" className="fc-cmd-trigger" onClick={() => setPaletteOpen(true)}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <IconSearch size={14} />
            <span>Search commands, panels, or actions...</span>
          </span>
          <span className="fc-kbd">Ctrl+K</span>
        </button>

        <div className="fc-topbar__actions">
          <span className={`fc-badge ${settings.autonomyMode === "high" ? "fc-badge--warn" : "fc-badge--fox"}`}>
            <IconShield size={12} />
            {settings.autonomyMode.toUpperCase()}
          </span>
          <button
            type="button"
            className="fc-btn fc-btn--sm"
            onClick={() => setSection("providers")}
            title="Configure AI Providers"
          >
            <span className="fc-dot-live" style={{ background: activeProvider ? "var(--success)" : "var(--warning)" }} />
            {activeProvider ? activeProvider.modelId || activeProvider.name : "No AI Model"}
          </button>
          <button type="button" className="fc-btn fc-btn--sm" onClick={() => void handleOpenProject()}>
            <IconFolder size={14} />
            {project ? project.name : "Open Folder"}
          </button>
          <button type="button" className="fc-btn fc-btn--sm" onClick={() => setShowInspector((s) => !s)}>
            Inspector
          </button>
        </div>
      </header>

      {/* Left Sidebar */}
      <aside className="fc-sidebar" aria-label="Primary navigation">
        {(
          [
            ["workspace", "Workspace", IconWorkspace],
            ["projects", "Projects", IconFolder],
            ["agents", "Agents", IconBot],
            ["git", "Git & Deploy", IconGit],
            ["providers", "Providers", IconCpu],
            ["skills", "Skills & MCP", IconBlocks],
            ["settings", "Settings", IconSettings],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            className={`fc-nav-btn ${section === id ? "fc-nav-btn--active" : ""}`}
            onClick={() => {
              setSection(id)
              if (id === "git") void refreshGit()
            }}
          >
            <Icon size={17} />
            <span>{label}</span>
          </button>
        ))}

        <div className="fc-sidebar__footer">
          <div className="fc-card" style={{ padding: 10 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: "var(--fox-soft)" }}>Local-First Mode</div>
            <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 3 }}>
              {isElectron
                ? appInfo?.safeStorageAvailable
                  ? "OS Vault Encryption: Active"
                  : "Local Storage: Active"
                : "Browser Preview (IPC inactive)"}
            </div>
          </div>
          <button type="button" className="fc-btn fc-btn--sm" onClick={() => void handleToggleTheme()}>
            Theme: {settings.theme === "dark" ? "Dark" : "Light"}
          </button>
        </div>
      </aside>

      {/* Main Center */}
      <main className="fc-center">
        {!settings.onboardingCompleted && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              padding: "10px 16px",
              background: "rgba(255, 107, 26, 0.1)",
              borderBottom: "1px solid rgba(255, 107, 26, 0.28)",
            }}
          >
            <div style={{ fontSize: 12.5 }}>
              <strong>Welcome to FOXCODE</strong> — Local-first, no account needed.{" "}
              <span style={{ color: "var(--text-muted)" }}>
                Pick a project folder, connect an API key or Ollama/LM Studio, and choose your autonomy mode.
              </span>
            </div>
            <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
              <button type="button" className="fc-btn fc-btn--sm" onClick={() => void handleDetectLocal()}>
                Detect Local AI
              </button>
              <button type="button" className="fc-btn fc-btn--sm fc-btn--primary" onClick={() => void handleOpenProject()}>
                Select Project
              </button>
              <button
                type="button"
                className="fc-btn fc-btn--sm"
                onClick={async () => {
                  setSettings((s) => ({ ...s, onboardingCompleted: true }))
                  if (api) await api.updateSettings({ onboardingCompleted: true })
                }}
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        <div className="fc-main-area">
          {section === "workspace" && (
            <div className="fc-workspace-split">
              {/* Explorer */}
              <section className="fc-pane">
                <div className="fc-pane__header">
                  <span>Explorer</span>
                  <button type="button" className="fc-btn fc-btn--sm" onClick={() => void handleOpenProject()}>
                    Open
                  </button>
                </div>
                <div className="fc-scroll">
                  {!project ? (
                    <div style={{ textAlign: "center", padding: "24px 10px" }}>
                      <FoxCodeLogo variant="icon" size={56} animated />
                      <div style={{ fontWeight: 700, marginTop: 10 }}>No Project Open</div>
                      <p style={{ color: "var(--text-muted)", fontSize: 12 }}>
                        Select a local workspace folder to browse, edit, and run commands.
                      </p>
                      <button type="button" className="fc-btn fc-btn--primary fc-btn--sm" onClick={() => void handleOpenProject()}>
                        Open Project Folder
                      </button>
                    </div>
                  ) : (
                    <>
                      <form onSubmit={handleSearchFiles} style={{ display: "flex", gap: 6, marginBottom: 8 }}>
                        <input
                          className="fc-input"
                          placeholder="Search in files..."
                          value={fileSearchQuery}
                          onChange={(e) => setFileSearchQuery(e.target.value)}
                        />
                        <button type="submit" className="fc-btn fc-btn--sm">
                          <IconSearch size={13} />
                        </button>
                      </form>
                      {fileSearchResults.length > 0 && (
                        <div className="fc-card" style={{ padding: 8, marginBottom: 8, maxHeight: 140, overflowY: "auto" }}>
                          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, marginBottom: 4 }}>
                            <span>{fileSearchResults.length} match(es)</span>
                            <button
                              type="button"
                              style={{ background: "none", border: "none", color: "var(--fox-soft)", cursor: "pointer", fontSize: 11 }}
                              onClick={() => setFileSearchResults([])}
                            >
                              Clear
                            </button>
                          </div>
                          {fileSearchResults.map((hit, i) => (
                            <button
                              key={`${hit.path}-${hit.line}-${i}`}
                              type="button"
                              className="fc-tree-item"
                              onClick={() => void handleSelectFile(hit.path)}
                            >
                              <span>
                                {hit.path}:{hit.line}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                      <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
                        <input
                          className="fc-input"
                          placeholder="New file path..."
                          value={newFileName}
                          onChange={(e) => setNewFileName(e.target.value)}
                        />
                        <button type="button" className="fc-btn fc-btn--sm" onClick={() => void handleCreateFile()} title="Create File">
                          <IconPlus size={13} />
                        </button>
                      </div>
                      <FileTree nodes={tree} activePath={activeFile} onSelectFile={handleSelectFile} />
                    </>
                  )}
                </div>
              </section>

              {/* Code Editor */}
              <section className="fc-pane">
                <div className="fc-pane__header">
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 6, overflow: "hidden" }}>
                    <IconFile size={13} />
                    <span>{activeFile ? `${activeFile}${isDirty ? " •" : ""}` : "Editor"}</span>
                  </span>
                  <div style={{ display: "flex", gap: 6 }}>
                    {isDirty && (
                      <button type="button" className="fc-btn fc-btn--sm" onClick={() => setEditorText(savedText)}>
                        Revert
                      </button>
                    )}
                    <button
                      type="button"
                      className="fc-btn fc-btn--sm fc-btn--primary"
                      disabled={!activeFile || !isDirty}
                      onClick={handleSaveFile}
                    >
                      Save (Ctrl+S)
                    </button>
                  </div>
                </div>
                {activeFile ? (
                  <textarea
                    className="fc-code-editor"
                    value={editorText}
                    onChange={(e) => setEditorText(e.target.value)}
                    spellCheck={false}
                  />
                ) : (
                  <div
                    className="fc-scroll"
                    style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", gap: 10 }}
                  >
                    <FoxCodeLogo variant="icon" size={88} animated />
                    <h2 style={{ margin: "6px 0 0", fontSize: 24, fontWeight: 800 }}>
                      <span>FOX</span>
                      <span style={{ color: "var(--fox)" }}>CODE</span>
                    </h2>
                    <p style={{ margin: 0, color: "var(--text-muted)", maxWidth: 340 }}>
                      Your AI. Your Machine. Your Rules. Select any file from Explorer or open a project to edit code.
                    </p>
                    <div style={{ display: "flex", gap: 8, marginTop: 6 }}>
                      <button type="button" className="fc-btn fc-btn--primary" onClick={() => void handleOpenProject()}>
                        Open Project
                      </button>
                      <button type="button" className="fc-btn" onClick={() => setSection("providers")}>
                        Connect AI Provider
                      </button>
                    </div>
                  </div>
                )}
              </section>

              {/* Agent Chat */}
              <section className="fc-pane">
                <div className="fc-pane__header">
                  <span>{settings.activeAgentRole}</span>
                  <span className="fc-badge">{activeProvider ? activeProvider.name : "Offline"}</span>
                </div>
                <div className="fc-scroll" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {messages.map((m) => (
                    <div
                      key={m.id}
                      className="fc-card"
                      style={{
                        padding: "10px 12px",
                        borderColor: m.role === "user" ? "rgba(255, 107, 26, 0.36)" : "var(--border)",
                        background: m.role === "user" ? "rgba(255, 107, 26, 0.08)" : "var(--bg-panel)",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "var(--text-muted)", marginBottom: 4 }}>
                        <strong style={{ color: m.role === "user" ? "var(--fox-soft)" : "var(--accent-soft)" }}>
                          {m.role === "user" ? "You" : settings.activeAgentRole}
                        </strong>
                        <span>{m.timestamp}</span>
                      </div>
                      <div style={{ whiteSpace: "pre-wrap", lineHeight: 1.5 }}>{m.content}</div>
                    </div>
                  ))}
                  {chatBusy && <div style={{ color: "var(--fox-soft)", fontSize: 12 }}>Thinking...</div>}
                </div>
                <form
                  onSubmit={handleSendChat}
                  style={{ display: "flex", gap: 8, padding: 10, borderTop: "1px solid var(--border)", background: "var(--bg-elevated)" }}
                >
                  <input
                    className="fc-input"
                    placeholder={activeProvider ? `Ask ${settings.activeAgentRole}...` : "Configure an AI provider in Providers tab..."}
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                  />
                  <button type="submit" className="fc-btn fc-btn--primary" disabled={chatBusy || !chatInput.trim()}>
                    <IconSend size={15} />
                  </button>
                </form>
              </section>
            </div>
          )}

          {section === "projects" && (
            <div className="fc-scroll" style={{ padding: 24, display: "grid", gap: 18 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <h2 style={{ margin: 0 }}>Projects & Persistent Memory</h2>
                  <p style={{ margin: "4px 0 0", color: "var(--text-muted)" }}>
                    Inspect project structure, dependencies, scripts, and save local project memory notes.
                  </p>
                </div>
                <button type="button" className="fc-btn fc-btn--primary" onClick={() => void handleOpenProject()}>
                  <IconFolder size={15} /> Open Folder
                </button>
              </div>

              {project && (
                <div className="fc-card" style={{ display: "grid", gap: 10 }}>
                  <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    <strong style={{ fontSize: 16 }}>{project.name}</strong>
                    <span className="fc-badge fc-badge--fox">{project.framework}</span>
                    {project.hasGit && <span className="fc-badge fc-badge--ok">Git Repo</span>}
                  </div>
                  <div style={{ fontSize: 12, color: "var(--text-muted)" }}>{project.path}</div>
                  {project.scripts && Object.keys(project.scripts).length > 0 && (
                    <div>
                      <div className="fc-section-label">Quick Scripts</div>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                        {Object.keys(project.scripts).map((scriptName) => (
                          <button
                            key={scriptName}
                            type="button"
                            className="fc-btn fc-btn--sm"
                            onClick={() => void performRunCommand(`${project.packageManager || "npm"} run ${scriptName}`)}
                          >
                            <IconPlay size={12} /> {scriptName}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="fc-card">
                <div className="fc-section-label">Recent Projects</div>
                {recentProjects.length === 0 ? (
                  <div style={{ color: "var(--text-muted)" }}>No recent projects yet.</div>
                ) : (
                  <div style={{ display: "grid", gap: 6 }}>
                    {recentProjects.map((p) => (
                      <button key={p} type="button" className="fc-btn" style={{ justifyContent: "space-between" }} onClick={() => void handleLoadRecent(p)}>
                        <span>{p}</span>
                        <span style={{ color: "var(--fox-soft)" }}>Open →</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="fc-card" style={{ display: "grid", gap: 10 }}>
                <div className="fc-section-label">Local Project Memory</div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 2fr auto", gap: 8 }}>
                  <input className="fc-input" placeholder="Memory title..." value={newMemTitle} onChange={(e) => setNewMemTitle(e.target.value)} />
                  <input className="fc-input" placeholder="Architecture decision or convention..." value={newMemBody} onChange={(e) => setNewMemBody(e.target.value)} />
                  <button
                    type="button"
                    className="fc-btn fc-btn--primary"
                    onClick={async () => {
                      if (!api || !newMemTitle.trim()) return
                      const updated = await api.saveMemory({
                        id: `mem_${Date.now()}`,
                        title: newMemTitle.trim(),
                        content: newMemBody.trim(),
                        scope: "project",
                        updatedAt: new Date().toLocaleDateString(),
                      })
                      setMemories(updated)
                      setNewMemTitle("")
                      setNewMemBody("")
                      notify("Saved memory note locally")
                    }}
                  >
                    Save
                  </button>
                </div>
                {memories.map((m) => (
                  <div key={m.id} className="fc-card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div>
                      <strong>{m.title}</strong>
                      <div style={{ color: "var(--text-muted)", fontSize: 12 }}>{m.content}</div>
                    </div>
                    <button
                      type="button"
                      className="fc-btn fc-btn--sm fc-btn--danger"
                      onClick={async () => api && setMemories(await api.deleteMemory(m.id))}
                    >
                      <IconTrash size={13} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {section === "agents" && (
            <div className="fc-scroll" style={{ padding: 24, display: "grid", gap: 18 }}>
              <div>
                <h2 style={{ margin: 0 }}>Agents & Autonomy Modes</h2>
                <p style={{ margin: "4px 0 0", color: "var(--text-muted)" }}>
                  Select a specialized agent persona and configure how much autonomy FOXCODE has on your machine.
                </p>
              </div>
              <div className="fc-card">
                <div className="fc-section-label">Autonomy Mode</div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10 }}>
                  {(
                    [
                      ["manual", "Manual", "Asks confirmation before every file write, delete, git commit, or shell command."],
                      ["controlled", "Controlled", "Reads & searches automatically; asks before destructive actions or publishing."],
                      ["high", "High Autonomy", "Executes edits & tests independently while guarding deletes and commits."],
                    ] as const
                  ).map(([mode, title, desc]) => (
                    <button
                      key={mode}
                      type="button"
                      className="fc-card"
                      style={{
                        textAlign: "left",
                        cursor: "pointer",
                        borderColor: settings.autonomyMode === mode ? "var(--fox)" : "var(--border)",
                        background: settings.autonomyMode === mode ? "rgba(255, 107, 26, 0.12)" : "var(--bg)",
                      }}
                      onClick={() => void handleChangeAutonomy(mode)}
                    >
                      <strong style={{ color: settings.autonomyMode === mode ? "var(--fox-soft)" : "var(--text)" }}>{title}</strong>
                      <p style={{ margin: "6px 0 0", fontSize: 12, color: "var(--text-muted)" }}>{desc}</p>
                    </button>
                  ))}
                </div>
              </div>

              <div className="fc-card">
                <div className="fc-section-label">Active Agent Role</div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10 }}>
                  {AGENT_ROLES.map((role) => {
                    const active = settings.activeAgentRole === role.name
                    return (
                      <button
                        key={role.name}
                        type="button"
                        className="fc-card"
                        style={{
                          textAlign: "left",
                          cursor: "pointer",
                          borderColor: active ? "var(--accent)" : "var(--border)",
                          background: active ? "rgba(139, 92, 246, 0.12)" : "var(--bg)",
                        }}
                        onClick={async () => {
                          setSettings((s) => ({ ...s, activeAgentRole: role.name }))
                          if (api) await api.updateSettings({ activeAgentRole: role.name })
                          notify(`Active agent: ${role.name}`)
                        }}
                      >
                        <strong>{role.name}</strong>
                        <p style={{ margin: "6px 0 0", fontSize: 12, color: "var(--text-muted)" }}>{role.desc}</p>
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>
          )}

          {section === "git" && (
            <div className="fc-scroll" style={{ padding: 24, display: "grid", gap: 18 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <h2 style={{ margin: 0 }}>Git & Deployment Center</h2>
                  <p style={{ margin: "4px 0 0", color: "var(--text-muted)" }}>
                    Inspect working tree status, review diffs, commit changes, or run GitHub / Cloudflare / Vercel CLI workflows.
                  </p>
                </div>
                <button type="button" className="fc-btn" onClick={() => void refreshGit()}>
                  Refresh Status
                </button>
              </div>

              <div className="fc-card" style={{ display: "grid", gap: 12 }}>
                <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                  <strong>Repository Status:</strong>
                  {gitStatus?.isRepo ? (
                    <span className="fc-badge fc-badge--ok">Branch: {gitStatus.branch}</span>
                  ) : (
                    <span className="fc-badge">Not a Git repo (or no project opened)</span>
                  )}
                </div>
                {gitStatus?.isRepo && (
                  <>
                    <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                      {gitStatus.files.length === 0
                        ? "Working tree clean."
                        : gitStatus.files.map((f) => `${f.indexStatus}${f.workTreeStatus} ${f.path}`).join("\n")}
                    </div>
                    <div style={{ display: "flex", gap: 8 }}>
                      <input
                        className="fc-input"
                        placeholder="Commit message..."
                        value={commitMessage}
                        onChange={(e) => setCommitMessage(e.target.value)}
                      />
                      <button
                        type="button"
                        className="fc-btn fc-btn--primary"
                        disabled={!commitMessage.trim()}
                        onClick={() => void handleGitCommit()}
                      >
                        Stage & Commit
                      </button>
                    </div>
                  </>
                )}
              </div>

              <div className="fc-card" style={{ display: "grid", gap: 10 }}>
                <div className="fc-section-label">Deployment CLI Checks (Runs Real Local CLI in Terminal)</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  <button type="button" className="fc-btn" onClick={() => void performRunCommand("gh auth status")}>
                    Check GitHub CLI (`gh`)
                  </button>
                  <button type="button" className="fc-btn" onClick={() => void performRunCommand("npx wrangler --version")}>
                    Check Cloudflare (`wrangler`)
                  </button>
                  <button type="button" className="fc-btn" onClick={() => void performRunCommand("npx vercel --version")}>
                    Check Vercel CLI
                  </button>
                </div>
              </div>
            </div>
          )}

          {section === "providers" && (
            <div className="fc-scroll" style={{ padding: 24, display: "grid", gap: 18 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <h2 style={{ margin: 0 }}>Universal AI Provider Manager</h2>
                  <p style={{ margin: "4px 0 0", color: "var(--text-muted)" }}>
                    Connect API-key providers, custom endpoints, or local models (Ollama & LM Studio). Keys are encrypted via OS vault.
                  </p>
                </div>
                <button type="button" className="fc-btn fc-btn--primary" onClick={() => void handleDetectLocal()}>
                  Detect Local Models
                </button>
              </div>

              {localModelsInfo && (
                <div className="fc-card">
                  <strong>Local Detection:</strong> Ollama:{" "}
                  {localModelsInfo.ollama.running ? `Running (${localModelsInfo.ollama.models.join(", ") || "no models"})` : "Not running"} •
                  LM Studio:{" "}
                  {localModelsInfo.lmstudio.running ? `Running (${localModelsInfo.lmstudio.models.join(", ") || "no models"})` : "Not running"}
                </div>
              )}

              <form className="fc-card" onSubmit={handleSaveProvider} style={{ display: "grid", gap: 10 }}>
                <div className="fc-section-label">Add / Update Provider Profile</div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
                  <select
                    className="fc-select"
                    value={provKind}
                    onChange={(e) => {
                      const k = e.target.value as ProviderKind
                      setProvKind(k)
                      setProvName(PROVIDER_DEFAULTS[k].label)
                      setProvBaseUrl(PROVIDER_DEFAULTS[k].baseUrl)
                      setProvModel(PROVIDER_DEFAULTS[k].modelId)
                      setProvAuth(PROVIDER_DEFAULTS[k].authScheme)
                    }}
                  >
                    {Object.entries(PROVIDER_DEFAULTS).map(([k, info]) => (
                      <option key={k} value={k}>
                        {info.label}
                      </option>
                    ))}
                  </select>
                  <input className="fc-input" placeholder="Profile name" value={provName} onChange={(e) => setProvName(e.target.value)} required />
                  <input className="fc-input" placeholder="Model ID (e.g. gpt-4o-mini)" value={provModel} onChange={(e) => setProvModel(e.target.value)} required />
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "2fr 2fr 1fr", gap: 10 }}>
                  <input className="fc-input" placeholder="Base URL" value={provBaseUrl} onChange={(e) => setProvBaseUrl(e.target.value)} required />
                  <input
                    type="password"
                    className="fc-input"
                    placeholder={PROVIDER_DEFAULTS[provKind].needsKey ? "API Key (encrypted via OS vault)" : "Optional API Key"}
                    value={provKey}
                    onChange={(e) => setProvKey(e.target.value)}
                  />
                  <button type="submit" className="fc-btn fc-btn--primary">
                    Save Provider
                  </button>
                </div>
              </form>

              <div style={{ display: "grid", gap: 10 }}>
                {providers.length === 0 ? (
                  <div className="fc-card" style={{ color: "var(--text-muted)" }}>
                    No providers saved yet. Add one above or click "Detect Local Models".
                  </div>
                ) : (
                  providers.map((p) => (
                    <div key={p.id} className="fc-card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
                      <div>
                        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                          <strong>{p.name}</strong>
                          <span className="fc-badge">{p.modelId}</span>
                          {settings.activeProviderId === p.id && <span className="fc-badge fc-badge--fox">Active</span>}
                          {p.status === "healthy" && <span className="fc-badge fc-badge--ok">Healthy</span>}
                          {p.status === "error" && <span className="fc-badge fc-badge--warn">Error</span>}
                        </div>
                        <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>
                          {p.baseUrl} • {p.hasKey ? `Key: ${p.keyPreview}` : "No key required"}
                        </div>
                      </div>
                      <div style={{ display: "flex", gap: 6 }}>
                        <button
                          type="button"
                          className="fc-btn fc-btn--sm"
                          onClick={async () => {
                            if (!api) return
                            const updated = await api.updateSettings({ activeProviderId: p.id })
                            setSettings(updated)
                            notify(`Active provider set to ${p.name}`)
                          }}
                        >
                          Use
                        </button>
                        <button
                          type="button"
                          className="fc-btn fc-btn--sm"
                          onClick={async () => {
                            if (!api) return
                            const res = await api.testProvider(p.id)
                            setProviders(await api.getProviders())
                            notify(res.message)
                          }}
                        >
                          Test
                        </button>
                        <button
                          type="button"
                          className="fc-btn fc-btn--sm fc-btn--danger"
                          onClick={async () => {
                            if (!api) return
                            await api.removeProvider(p.id)
                            setProviders(await api.getProviders())
                            notify(`Removed ${p.name}`)
                          }}
                        >
                          <IconTrash size={13} />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {section === "skills" && (
            <div className="fc-scroll" style={{ padding: 24, display: "grid", gap: 18 }}>
              <div>
                <h2 style={{ margin: 0 }}>Skills & MCP Servers</h2>
                <p style={{ margin: "4px 0 0", color: "var(--text-muted)" }}>
                  Create reusable instruction skills for the AI agent and manage local Model Context Protocol (MCP) server configs.
                </p>
              </div>

              <div className="fc-card" style={{ display: "grid", gap: 10 }}>
                <div className="fc-section-label">Add Custom Skill</div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  <input className="fc-input" placeholder="Skill name" value={newSkillName} onChange={(e) => setNewSkillName(e.target.value)} />
                  <input className="fc-input" placeholder="Short description" value={newSkillDesc} onChange={(e) => setNewSkillDesc(e.target.value)} />
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  <input className="fc-input" placeholder="Instructions injected when skill is active..." value={newSkillPrompt} onChange={(e) => setNewSkillPrompt(e.target.value)} />
                  <button
                    type="button"
                    className="fc-btn fc-btn--primary"
                    onClick={async () => {
                      if (!api || !newSkillName.trim()) return
                      setSkills(
                        await api.saveSkill({
                          id: `skill_${Date.now()}`,
                          name: newSkillName.trim(),
                          description: newSkillDesc.trim(),
                          instructions: newSkillPrompt.trim(),
                          scope: "user",
                          enabled: true,
                        })
                      )
                      setNewSkillName("")
                      setNewSkillDesc("")
                      setNewSkillPrompt("")
                      notify("Skill added")
                    }}
                  >
                    Add Skill
                  </button>
                </div>
                {skills.map((sk) => (
                  <div key={sk.id} className="fc-card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div>
                      <strong>{sk.name}</strong>
                      <div style={{ fontSize: 12, color: "var(--text-muted)" }}>{sk.description || sk.instructions}</div>
                    </div>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button
                        type="button"
                        className={`fc-btn fc-btn--sm ${sk.enabled ? "fc-btn--primary" : ""}`}
                        onClick={async () => api && setSkills(await api.saveSkill({ ...sk, enabled: !sk.enabled }))}
                      >
                        {sk.enabled ? "Enabled" : "Disabled"}
                      </button>
                      <button
                        type="button"
                        className="fc-btn fc-btn--sm fc-btn--danger"
                        onClick={async () => api && setSkills(await api.deleteSkill(sk.id))}
                      >
                        <IconTrash size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="fc-card" style={{ display: "grid", gap: 10 }}>
                <div className="fc-section-label">MCP Servers (Untrusted by default until approved)</div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 2fr auto", gap: 8 }}>
                  <input className="fc-input" placeholder="Server name" value={newMcpName} onChange={(e) => setNewMcpName(e.target.value)} />
                  <input className="fc-input" placeholder="stdio command or HTTP URL" value={newMcpCmd} onChange={(e) => setNewMcpCmd(e.target.value)} />
                  <button
                    type="button"
                    className="fc-btn fc-btn--primary"
                    onClick={async () => {
                      if (!api || !newMcpName.trim()) return
                      setMcpServers(
                        await api.saveMcpServer({
                          id: `mcp_${Date.now()}`,
                          name: newMcpName.trim(),
                          transport: newMcpCmd.startsWith("http") ? "http" : "stdio",
                          commandOrUrl: newMcpCmd.trim(),
                          enabled: false,
                          trusted: false,
                          status: "configured",
                        })
                      )
                      setNewMcpName("")
                      setNewMcpCmd("")
                      notify("MCP server saved locally")
                    }}
                  >
                    Add MCP
                  </button>
                </div>
                {mcpServers.map((srv) => (
                  <div key={srv.id} className="fc-card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div>
                      <strong>{srv.name}</strong> <span className="fc-badge">{srv.transport}</span>
                      <div style={{ fontSize: 12, color: "var(--text-muted)" }}>{srv.commandOrUrl}</div>
                    </div>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button
                        type="button"
                        className="fc-btn fc-btn--sm"
                        onClick={async () => api && setMcpServers(await api.saveMcpServer({ ...srv, trusted: !srv.trusted }))}
                      >
                        {srv.trusted ? "Trusted" : "Trust"}
                      </button>
                      <button
                        type="button"
                        className="fc-btn fc-btn--sm fc-btn--danger"
                        onClick={async () => api && setMcpServers(await api.deleteMcpServer(srv.id))}
                      >
                        <IconTrash size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {section === "settings" && (
            <div className="fc-scroll" style={{ padding: 24, display: "grid", gap: 18 }}>
              <div>
                <h2 style={{ margin: 0 }}>Settings & Granular Permissions</h2>
                <p style={{ margin: "4px 0 0", color: "var(--text-muted)" }}>
                  All preferences and encrypted secrets remain strictly local on your machine.
                </p>
              </div>

              <div className="fc-card" style={{ display: "grid", gap: 10 }}>
                <div className="fc-section-label">Granular Tool Permissions</div>
                {(
                  [
                    ["filesystemRead", "Filesystem Read (inside active workspace)"],
                    ["filesystemWrite", "Filesystem Write (with automatic backup snapshots)"],
                    ["filesystemDelete", "Filesystem Delete (guarded)"],
                    ["terminal", "Integrated Terminal Execution"],
                    ["gitWrite", "Git Staging & Commits"],
                    ["network", "Network Requests (AI providers / localhost)"],
                    ["deploy", "External Deployments"],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", cursor: "pointer" }}>
                    <span>{label}</span>
                    <input
                      type="checkbox"
                      checked={settings.permissions[key]}
                      onChange={() => void handleTogglePermission(key)}
                    />
                  </label>
                ))}
              </div>

              <div className="fc-card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <strong>Storage & Appearance</strong>
                  <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                    Data directory: {appInfo?.userDataPath || "Electron userData"}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  <button type="button" className="fc-btn" onClick={() => void handleToggleTheme()}>
                    Switch to {settings.theme === "dark" ? "Light" : "Dark"} Theme
                  </button>
                  <button
                    type="button"
                    className="fc-btn"
                    onClick={async () => {
                      setSettings((s) => ({ ...s, onboardingCompleted: false }))
                      if (api) await api.updateSettings({ onboardingCompleted: false })
                    }}
                  >
                    Show Onboarding Banner
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Panel */}
        <section className={`fc-bottom ${bottomCollapsed ? "fc-bottom--collapsed" : ""}`}>
          <div className="fc-bottom__tabs">
            <div className="fc-tab-group">
              <button
                type="button"
                className={`fc-tab ${bottomTab === "terminal" ? "fc-tab--active" : ""}`}
                onClick={() => { setBottomTab("terminal"); setBottomCollapsed(false) }}
              >
                <IconTerminal size={13} /> Terminal
              </button>
              <button
                type="button"
                className={`fc-tab ${bottomTab === "logs" ? "fc-tab--active" : ""}`}
                onClick={() => { setBottomTab("logs"); setBottomCollapsed(false) }}
              >
                Build Logs ({logs.length})
              </button>
              <button
                type="button"
                className={`fc-tab ${bottomTab === "diff" ? "fc-tab--active" : ""}`}
                onClick={() => { setBottomTab("diff"); setBottomCollapsed(false); void refreshGit() }}
              >
                Git Diff
              </button>
              <button
                type="button"
                className={`fc-tab ${bottomTab === "preview" ? "fc-tab--active" : ""}`}
                onClick={() => { setBottomTab("preview"); setBottomCollapsed(false) }}
              >
                Browser Preview
              </button>
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              {termRunning && (
                <button type="button" className="fc-btn fc-btn--sm fc-btn--danger" onClick={() => void api?.killCommand()}>
                  Stop Process
                </button>
              )}
              <button type="button" className="fc-btn fc-btn--sm" onClick={() => setBottomCollapsed((c) => !c)}>
                {bottomCollapsed ? "Expand" : "Collapse"}
              </button>
            </div>
          </div>

          {!bottomCollapsed && (
            <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
              {bottomTab === "terminal" && (
                <>
                  <div
                    className="fc-scroll"
                    style={{
                      fontFamily: "'JetBrains Mono', Consolas, monospace",
                      fontSize: 12,
                      whiteSpace: "pre-wrap",
                      background: "var(--bg)",
                    }}
                  >
                    {termOutput}
                    <div ref={termEndRef} />
                  </div>
                  <form
                    onSubmit={handleRunTerminal}
                    style={{ display: "flex", gap: 8, padding: "6px 10px", borderTop: "1px solid var(--border)" }}
                  >
                    <span style={{ alignSelf: "center", color: "var(--fox-soft)", fontFamily: "monospace" }}>$</span>
                    <input
                      className="fc-input"
                      style={{ fontFamily: "'JetBrains Mono', Consolas, monospace" }}
                      placeholder="Run shell command in active project (e.g. npm run build, git status, ls)..."
                      value={termInput}
                      onChange={(e) => setTermInput(e.target.value)}
                    />
                    <button type="submit" className="fc-btn fc-btn--sm fc-btn--primary" disabled={termRunning || !termInput.trim()}>
                      Run
                    </button>
                    <button type="button" className="fc-btn fc-btn--sm" onClick={() => setTermOutput("")}>
                      Clear
                    </button>
                  </form>
                </>
              )}

              {bottomTab === "logs" && (
                <div className="fc-scroll" style={{ fontFamily: "monospace", fontSize: 12 }}>
                  {logs.length === 0 ? "No activity recorded yet." : logs.map((l, i) => <div key={i}>{l}</div>)}
                </div>
              )}

              {bottomTab === "diff" && (
                <div className="fc-scroll" style={{ fontFamily: "monospace", fontSize: 12, whiteSpace: "pre-wrap" }}>
                  {gitDiffText || "No diff loaded. Click Refresh Status in Git & Deploy or open a Git project."}
                </div>
              )}

              {bottomTab === "preview" && (
                <div style={{ flex: 1, display: "flex", flexDirection: "column", minHeight: 0 }}>
                  <div style={{ display: "flex", gap: 8, padding: "6px 10px", borderBottom: "1px solid var(--border)" }}>
                    <input className="fc-input" value={previewUrl} onChange={(e) => setPreviewUrl(e.target.value)} />
                    <button type="button" className="fc-btn fc-btn--sm fc-btn--primary" onClick={() => setLoadedPreviewUrl(previewUrl)}>
                      Load
                    </button>
                    <button type="button" className="fc-btn fc-btn--sm" onClick={() => void api?.openExternal(previewUrl)}>
                      Open Browser
                    </button>
                  </div>
                  {loadedPreviewUrl ? (
                    <iframe
                      title="Localhost Preview"
                      src={loadedPreviewUrl}
                      style={{ flex: 1, border: "none", background: "#ffffff" }}
                    />
                  ) : (
                    <div className="fc-scroll" style={{ color: "var(--text-muted)" }}>
                      Enter a localhost URL (for example http://localhost:5173) and click Load.
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </section>
      </main>

      {/* Right Inspector */}
      {showInspector && (
        <aside className="fc-inspector">
          <div>
            <h3 className="fc-section-label">Active Model</h3>
            <div className="fc-card">
              <div style={{ fontWeight: 700 }}>{activeProvider ? activeProvider.name : "Not configured"}</div>
              <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
                {activeProvider ? activeProvider.modelId : "Open Providers to add a key or Ollama"}
              </div>
            </div>
          </div>

          <div>
            <h3 className="fc-section-label">Current Project</h3>
            <div className="fc-card">
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <span className="fc-dot-live" style={{ background: project ? "var(--success)" : "var(--text-muted)" }} />
                <strong>{project ? project.name : "No project loaded"}</strong>
              </div>
              <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>
                {project ? `${project.framework} • ${project.fileCount} entries` : "Click Open Folder to inspect a codebase"}
              </div>
            </div>
          </div>

          <div>
            <h3 className="fc-section-label">Autonomy Mode</h3>
            <select
              className="fc-select"
              value={settings.autonomyMode}
              onChange={(e) => void handleChangeAutonomy(e.target.value as AutonomyMode)}
            >
              <option value="manual">Manual (Ask Every Action)</option>
              <option value="controlled">Controlled (Auto Local Read)</option>
              <option value="high">High Autonomy</option>
            </select>
          </div>

          <div>
            <h3 className="fc-section-label">Files Modified ({modifiedFiles.length})</h3>
            <div className="fc-card" style={{ fontSize: 12, color: "var(--text-muted)" }}>
              {modifiedFiles.length === 0 ? "None in this session" : modifiedFiles.map((f) => <div key={f}>{f}</div>)}
            </div>
          </div>
        </aside>
      )}

      {/* Command Palette */}
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} actions={commandActions} />

      {/* Approval Dialog */}
      {pendingApproval && (
        <div className="fc-modal-backdrop" role="dialog" aria-modal="true" aria-label="Approval Request">
          <div className="fc-modal" style={{ padding: 20 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
              <strong style={{ fontSize: 15 }}>{pendingApproval.title}</strong>
              <button
                type="button"
                style={{ background: "none", border: "none", color: "var(--text-muted)", cursor: "pointer" }}
                onClick={() => setPendingApproval(null)}
              >
                <IconClose />
              </button>
            </div>
            <p style={{ color: "var(--text-muted)", fontSize: 13, lineHeight: 1.5 }}>{pendingApproval.detail}</p>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}>
              <button type="button" className="fc-btn" onClick={() => setPendingApproval(null)}>
                Reject
              </button>
              <button
                type="button"
                className="fc-btn fc-btn--primary"
                onClick={async () => {
                  const action = pendingApproval.onApprove
                  setPendingApproval(null)
                  await action()
                }}
              >
                <IconCheck size={14} /> Approve & Execute
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div
          style={{
            position: "fixed",
            bottom: 20,
            right: 20,
            background: "var(--bg-elevated)",
            border: "1px solid var(--fox)",
            color: "var(--text)",
            padding: "10px 14px",
            borderRadius: 10,
            boxShadow: "var(--shadow)",
            zIndex: 80,
            fontSize: 12.5,
          }}
        >
          {toast}
        </div>
      )}
    </div>
  )
}
