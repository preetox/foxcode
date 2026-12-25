import React, { useCallback, useEffect, useMemo, useRef, useState } from "react"
import FoxCodeLogo from "./FoxCodeLogo"
import FoxBuddy from "./components/FoxBuddy"
import SetupWizard from "./components/SetupWizard"
import MonacoCodeEditor from "./components/MonacoCodeEditor"
import AgentModeView from "./components/AgentModeView"
import ManagerModeView from "./components/ManagerModeView"
import { CommandPalette, type CommandAction } from "./components/CommandPalette"
import { FileTree } from "./components/FileTree"
import {
  IconBlocks,
  IconBot,
  IconCheck,
  IconClose,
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
  AgentTaskRecord,
  AutonomyMode,
  BackupEntry,
  BottomTab,
  BrainSearchHit,
  BrainStats,
  ChatMessage,
  CheckpointRecord,
  FileTreeNode,
  FoxCodeSettings,
  FoxMood,
  GitCommitEntry,
  GitHubAccount,
  GitHubRepo,
  GitStatusResult,
  McpServerItem,
  MemoryItem,
  OrchestratorSnapshot,
  ProjectSummary,
  ProjectTemplate,
  ProviderProfile,
  SidebarSection,
  SkillItem,
  SlashCommandDef,
  TaskHistoryEntry,
  TerminalSession,
  UpdateCheckResult,
} from "./types"

const DEFAULT_SETTINGS: FoxCodeSettings = {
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
}

interface PendingApproval {
  title: string
  detail: string
  risk?: "low" | "medium" | "high"
  onApprove: () => Promise<void>
  onReject?: () => void
}

export default function App() {
  const api = window.foxcode
  const isElectron = Boolean(api)

  const [section, setSection] = useState<SidebarSection>("workspace")
  const [bottomTab, setBottomTab] = useState<BottomTab>("terminal")
  const [bottomHeight, setBottomHeight] = useState(215)
  const [bottomCollapsed, setBottomCollapsed] = useState(false)
  const [explorerWidth, setExplorerWidth] = useState(228)
  const [buddyWidth, setBuddyWidth] = useState(330)
  const [showBuddy, setShowBuddy] = useState(true)
  const [splitEditor, setSplitEditor] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [wizardOpen, setWizardOpen] = useState(false)
  const [toasts, setToasts] = useState<Array<{ id: number; text: string }>>([])

  const [settings, setSettings] = useState<FoxCodeSettings>(DEFAULT_SETTINGS)
  const [appInfo, setAppInfo] = useState<{
    version: string
    platform: string
    userDataPath: string
    safeStorageAvailable: boolean
    isPackaged: boolean
  } | null>(null)
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null)

  // Project, Files & Multi-Tab Editor
  const [project, setProject] = useState<ProjectSummary | null>(null)
  const [tree, setTree] = useState<FileTreeNode[]>([])
  const [recentProjects, setRecentProjects] = useState<string[]>([])
  const [templates, setTemplates] = useState<ProjectTemplate[]>([
    { id: "static-web", label: "Static Web App (HTML/CSS/JS)", description: "Zero-dependency responsive web page with dark theme." },
    { id: "node-api", label: "Node.js HTTP API", description: "Zero-dependency Node.js JSON REST API." },
    { id: "python-starter", label: "Python Starter App", description: "Clean Python project with entry script and README." },
  ])
  const [newTplId, setNewTplId] = useState("static-web")
  const [newTplName, setNewTplName] = useState("my-foxcode-app")
  const [openTabs, setOpenTabs] = useState<string[]>([])
  const [activeTab, setActiveTab] = useState<string | null>(null)
  const [secondaryTab, setSecondaryTab] = useState<string | null>(null)
  const [buffers, setBuffers] = useState<Record<string, string>>({})
  const [savedBuffers, setSavedBuffers] = useState<Record<string, string>>({})
  const [saveState, setSaveState] = useState<"saved" | "saving" | "dirty">("saved")
  const [cursorPos, setCursorPos] = useState({ line: 1, column: 1 })
  const [fileSearch, setFileSearch] = useState("")
  const [searchHits, setSearchHits] = useState<Array<{ path: string; line: number; text: string }>>([])
  const [newFilePath, setNewFilePath] = useState("")
  const [backups, setBackups] = useState<BackupEntry[]>([])

  // Terminal (Multi-Session)
  const [terminals, setTerminals] = useState<TerminalSession[]>([])
  const [activeTermId, setActiveTermId] = useState<string>("")
  const [termInput, setTermInput] = useState("")
  const [lastErrorHint, setLastErrorHint] = useState<string | null>(null)
  const termScrollRef = useRef<HTMLDivElement>(null)

  // Live Preview
  const [previewUrl, setPreviewUrl] = useState("http://localhost:5173")
  const [loadedPreviewUrl, setLoadedPreviewUrl] = useState("")
  const [previewKey, setPreviewKey] = useState(0)

  // Logs & Git & GitHub
  const [logs, setLogs] = useState<string[]>([])
  const [gitStatus, setGitStatus] = useState<GitStatusResult | null>(null)
  const [gitDiff, setGitDiff] = useState("")
  const [gitBranches, setGitBranches] = useState<{ current: string; branches: string[] }>({ current: "", branches: [] })
  const [gitLogEntries, setGitLogEntries] = useState<GitCommitEntry[]>([])
  const [commitMsg, setCommitMsg] = useState("")
  const [newBranchName, setNewBranchName] = useState("")
  const [githubAccount, setGithubAccount] = useState<GitHubAccount | null>(null)
  const [githubTokenInput, setGithubTokenInput] = useState("")
  const [githubRepos, setGithubRepos] = useState<GitHubRepo[]>([])

  // Providers, Fox Buddy & AI Chat
  const [providers, setProviders] = useState<ProviderProfile[]>([])
  const [foxMood, setFoxMood] = useState<FoxMood>("idle")
  const [foxStatus, setFoxStatus] = useState("Ready to help you build")
  const [foxNudge, setFoxNudge] = useState<string | null>(null)
  const [chatInput, setChatInput] = useState("")
  const [chatBusy, setChatBusy] = useState(false)
  const [taskHistory, setTaskHistory] = useState<TaskHistoryEntry[]>([])
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      timestamp: new Date().toLocaleTimeString(),
      content:
        "Hey! I'm Fox, your local-first coding buddy. Open a project folder or pick a starter template, and ask me to explain, write, debug, or build anything.",
    },
  ])

  // Skills, MCP, Memory
  const [skills, setSkills] = useState<SkillItem[]>([])
  const [mcpServers, setMcpServers] = useState<McpServerItem[]>([])
  const [mcpStatuses, setMcpStatuses] = useState<Array<{ id: string; connected: boolean; tools: Array<{ name: string; description?: string }>; logs: string[] }>>([])
  const [memories, setMemories] = useState<MemoryItem[]>([])
  const [newMemTitle, setNewMemTitle] = useState("")
  const [newMemBody, setNewMemBody] = useState("")

  // v3 Autonomous Agent Engine, Orchestrator, Project Brain, Checkpoints, Commands
  const [agentTasks, setAgentTasks] = useState<AgentTaskRecord[]>([])
  const [agentStream, setAgentStream] = useState("")
  const [orchestratorSnap, setOrchestratorSnap] = useState<OrchestratorSnapshot | null>({
    activeCount: 0,
    queuedCount: 0,
    locks: [],
    agents: [
      { id: "coding", name: "Coding Agent", description: "Implements multi-file features and refactors cleanly.", status: "idle", assignedTask: null, lastOutput: "", lastError: null, updatedAt: null },
      { id: "debugging", name: "Debugging Agent", description: "Investigates errors, logs, and root causes.", status: "idle", assignedTask: null, lastOutput: "", lastError: null, updatedAt: null },
      { id: "research", name: "Research Agent", description: "Explores architecture, symbols, and dependencies.", status: "idle", assignedTask: null, lastOutput: "", lastError: null, updatedAt: null },
      { id: "testing", name: "Testing Agent", description: "Runs test suites, builds, and verifies fixes.", status: "idle", assignedTask: null, lastOutput: "", lastError: null, updatedAt: null },
      { id: "security", name: "Security Agent", description: "Audits permissions, secrets, IPC, and TLS hygiene.", status: "idle", assignedTask: null, lastOutput: "", lastError: null, updatedAt: null },
      { id: "browser", name: "Browser Agent", description: "Tests local apps, captures DOM/console/screenshots.", status: "idle", assignedTask: null, lastOutput: "", lastError: null, updatedAt: null },
    ],
  })
  const [brainStats, setBrainStats] = useState<BrainStats | null>(null)
  const [brainSummary, setBrainSummary] = useState("")
  const [brainHits, setBrainHits] = useState<BrainSearchHit[]>([])
  const [checkpoints, setCheckpoints] = useState<CheckpointRecord[]>([])
  const [slashCommands, setSlashCommands] = useState<SlashCommandDef[]>([
    { command: "/plan", description: "Index project and generate a structured implementation plan" },
    { command: "/code", description: "Run Coding Agent to implement a feature across files" },
    { command: "/fix", description: "Run Debugging Agent to diagnose and patch an error" },
    { command: "/debug", description: "Inspect logs, stack traces, and isolate root cause" },
    { command: "/test", description: "Run project tests and report real pass/fail output" },
    { command: "/review", description: "Review Git diff for bugs, regressions, and quality" },
    { command: "/explain", description: "Explain active file or architecture simply" },
    { command: "/refactor", description: "Refactor code cleanly while preserving behavior" },
    { command: "/audit", description: "Run Security Agent audit on code & dependencies" },
    { command: "/deploy", description: "Check build & deployment CLI readiness before publishing" },
    { command: "/undo", description: "Rewind workspace to the latest agent checkpoint" },
    { command: "/compact", description: "Refresh Project Brain index and compact context summary" },
  ])

  // Approval dialog
  const [approval, setApproval] = useState<PendingApproval | null>(null)

  // Resizing refs
  const autosaveTimer = useRef<number | null>(null)

  const notify = useCallback((text: string) => {
    const id = Date.now() + Math.random()
    setToasts((prev) => [...prev.slice(-3), { id, text }])
    setLogs((prev) => [`[${new Date().toLocaleTimeString()}] ${text}`, ...prev].slice(0, 150))
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 3600)
  }, [])

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", settings.theme)
  }, [settings.theme])

  const activeProvider = useMemo(
    () => providers.find((p) => p.id === settings.activeProviderId) || providers[0] || null,
    [providers, settings.activeProviderId]
  )

  const refreshGit = useCallback(async () => {
    if (!api) return
    const [st, df, br, lg] = await Promise.all([api.gitStatus(), api.gitDiff(), api.gitBranches(), api.gitLog()])
    setGitStatus(st)
    setGitDiff(df.diff)
    setGitBranches(br)
    setGitLogEntries(lg)
  }, [api])

  const openFileTab = useCallback(
    async (relPath: string, openInSecondary = false) => {
      if (!api) return
      try {
        if (buffers[relPath] === undefined) {
          const res = await api.readFile(relPath)
          setBuffers((prev) => ({ ...prev, [relPath]: res.content }))
          setSavedBuffers((prev) => ({ ...prev, [relPath]: res.content }))
        }
        setOpenTabs((prev) => {
          const next = prev.includes(relPath) ? prev : [...prev, relPath]
          void api.saveTabs(next, openInSecondary ? activeTab : relPath)
          return next
        })
        if (openInSecondary) {
          setSecondaryTab(relPath)
          setSplitEditor(true)
        } else {
          setActiveTab(relPath)
        }
        setSection("workspace")
      } catch (err) {
        setFoxMood("error")
        setFoxStatus("Couldn't open that file")
        notify((err as Error).message)
      }
    },
    [api, buffers, activeTab, notify]
  )

  // Load initial persisted state from Electron
  useEffect(() => {
    if (!api) return
    ;(async () => {
      try {
        const [info, st, proj, provs, tpls, terms] = await Promise.all([
          api.getAppInfo(),
          api.getState(),
          api.getActiveProject(),
          api.getProviders(),
          api.listTemplates(),
          api.listTerminals(),
        ])
        setAppInfo(info)
        setSettings(st.settings)
        setSkills(st.skills)
        setMcpServers(st.mcpServers)
        setMemories(st.memories)
        setTaskHistory(st.taskHistory || [])
        setGithubAccount(st.githubAccount || null)
        setProject(proj.project)
        setTree(proj.tree)
        setRecentProjects(proj.recentProjects || [])
        setProviders(provs)
        setTemplates(tpls)
        setTerminals(terms)
        if (terms[0]) setActiveTermId(terms[0].id)

        // Show setup popup on first launch if no provider is configured yet
        if (!st.settings.onboardingCompleted && provs.length === 0) {
          setWizardOpen(true)
        }

        // Restore previously open editor tabs gracefully
        if (proj.project && Array.isArray(st.openTabs) && st.openTabs.length > 0) {
          const restoredTabs: string[] = []
          const restoredBufs: Record<string, string> = {}
          for (const rel of st.openTabs.slice(0, 8)) {
            try {
              const r = await api.readFile(rel)
              restoredTabs.push(rel)
              restoredBufs[rel] = r.content
            } catch {}
          }
          if (restoredTabs.length > 0) {
            setOpenTabs(restoredTabs)
            setBuffers(restoredBufs)
            setSavedBuffers(restoredBufs)
            setActiveTab(st.activeTab && restoredTabs.includes(st.activeTab) ? st.activeTab : restoredTabs[0])
          }
        }

        if (proj.project?.hasGit) await refreshGit()
        if (proj.project) setBackups(await api.listBackups())

        const [tasks, orch, chks, cmds, bStats, bSum, mStat] = await Promise.all([
          api.listAgentTasks(),
          api.orchestratorStatus(),
          api.listCheckpoints(),
          api.listCommands(),
          api.brainStats(),
          api.brainSummary(),
          api.mcpStatus(),
        ])
        setAgentTasks(tasks)
        setOrchestratorSnap(orch)
        setCheckpoints(chks)
        if (cmds.length > 0) setSlashCommands(cmds)
        setBrainStats(bStats)
        setBrainSummary(bSum.summary)
        setMcpStatuses(mStat)
      } catch (err) {
        notify(`Startup note: ${(err as Error).message}`)
      }
    })()

    const unsubAgent = api.onAgentEvent((ev) => {
      if (ev.type === "stream:token" && ev.delta) {
        setAgentStream((prev) => prev + ev.delta)
      } else if (ev.type === "task:update" && ev.task) {
        const t = ev.task
        setAgentTasks((prev) => [t, ...prev.filter((x) => x.id !== t.id)])
        if (t.status === "running") {
          setFoxMood(t.phase === "PLAN" ? "thinking" : "working")
          setFoxStatus(`${t.phase}: ${t.agentRole}`)
        } else if (t.status === "completed") {
          setAgentStream("")
          setFoxMood("happy")
          setFoxStatus("Task completed!")
          void api.listCheckpoints().then(setCheckpoints)
        } else if (t.status === "failed") {
          setAgentStream("")
          setFoxMood("error")
          setFoxStatus("Task hit an error")
        }
      } else if (ev.type === "file:changed") {
        void api.listCheckpoints().then(setCheckpoints)
      }
    })
    const unsubOrch = api.onOrchestratorEvent((snap) => setOrchestratorSnap(snap))

    const unsubChunk = api.onTerminalChunk(({ sessionId, text }) => {
      setTerminals((prev) =>
        prev.map((t) => (t.id === sessionId ? { ...t, output: (t.output + text).slice(-50000) } : t))
      )
    })
    const unsubServer = api.onServerDetected(({ url }) => {
      setPreviewUrl(url)
      setLoadedPreviewUrl(url)
      setFoxMood("happy")
      setFoxStatus(`Preview ready at ${url}`)
      notify(`Dev server detected at ${url}`)
    })
    return () => {
      unsubAgent()
      unsubOrch()
      unsubChunk()
      unsubServer()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api])

  // Gentle Fox nudge when no AI provider is connected
  useEffect(() => {
    if (providers.length === 0) {
      setFoxNudge("Connect your AI provider so I can help write, debug, and refactor code.")
    } else if (!project) {
      setFoxNudge("Open a project folder or start from a template to unlock editing and live preview.")
    } else {
      setFoxNudge(null)
    }
  }, [providers.length, project])

  // Save a file buffer to disk with backup snapshot
  const saveFileBuffer = useCallback(
    async (relPath: string, content: string, silent = false) => {
      if (!api || !relPath) return
      try {
        setSaveState("saving")
        await api.writeFile(relPath, content, !silent)
        setSavedBuffers((prev) => ({ ...prev, [relPath]: content }))
        setSaveState("saved")
        if (!silent) {
          notify(`Saved ${relPath}`)
          setFoxMood("happy")
          setFoxStatus(`Saved ${relPath.split("/").pop()}`)
          setTimeout(() => setFoxMood("idle"), 1600)
        }
        if (project?.hasGit) void refreshGit()
      } catch (err) {
        setSaveState("dirty")
        setFoxMood("error")
        setFoxStatus("Save failed")
        notify((err as Error).message)
      }
    },
    [api, notify, project?.hasGit, refreshGit]
  )

  const handleBufferChange = useCallback(
    (relPath: string, nextValue: string) => {
      setBuffers((prev) => ({ ...prev, [relPath]: nextValue }))
      setSaveState("dirty")
      if (!settings.autosaveEnabled || !api) return
      if (autosaveTimer.current) window.clearTimeout(autosaveTimer.current)
      autosaveTimer.current = window.setTimeout(() => {
        void saveFileBuffer(relPath, nextValue, true)
      }, settings.autosaveDelayMs || 700)
    },
    [api, saveFileBuffer, settings.autosaveEnabled, settings.autosaveDelayMs]
  )

  const closeTab = (relPath: string) => {
    const next = openTabs.filter((t) => t !== relPath)
    setOpenTabs(next)
    const nextActive = activeTab === relPath ? next[next.length - 1] || null : activeTab
    setActiveTab(nextActive)
    if (secondaryTab === relPath) setSecondaryTab(null)
    void api?.saveTabs(next, nextActive)
  }

  const handleOpenProject = useCallback(async () => {
    if (!api) {
      notify("Open FOXCODE desktop app to browse local folders.")
      return
    }
    const res = await api.openProject()
    if (!res.canceled && res.project) {
      setProject(res.project)
      setTree(res.tree)
      setOpenTabs([])
      setActiveTab(null)
      setBuffers({})
      setSavedBuffers({})
      const pInfo = await api.getActiveProject()
      setRecentProjects(pInfo.recentProjects)
      setBackups(await api.listBackups())
      if (res.project.hasGit) await refreshGit()
      else setGitStatus(null)
      setFoxMood("happy")
      setFoxStatus(`Loaded ${res.project.name}`)
      notify(`Opened ${res.project.name} (${res.project.framework})`)
      setSection("workspace")
    }
  }, [api, notify, refreshGit])

  const handleCreateFromTemplate = async () => {
    if (!api || !newTplName.trim()) return
    try {
      const res = await api.createFromTemplate({ templateId: newTplId, folderName: newTplName.trim() })
      if (!res.canceled && res.project) {
        setProject(res.project)
        setTree(res.tree || [])
        setOpenTabs([])
        setActiveTab(null)
        setBuffers({})
        setSavedBuffers({})
        const pInfo = await api.getActiveProject()
        setRecentProjects(pInfo.recentProjects)
        setFoxMood("happy")
        setFoxStatus(`Created ${res.project.name}!`)
        notify(`Project "${res.project.name}" created from template`)
        setSection("workspace")
      }
    } catch (err) {
      notify((err as Error).message)
    }
  }

  const activeTerminal = terminals.find((t) => t.id === activeTermId) || terminals[0] || null

  const executeTerminalCommand = useCallback(
    async (cmd: string, sessionId?: string) => {
      if (!api || !cmd.trim()) return
      const targetId = sessionId || activeTerminal?.id
      if (!targetId) return

      setBottomCollapsed(false)
      setBottomTab("terminal")
      setLastErrorHint(null)
      setFoxMood("working")
      setFoxStatus(`Running: ${cmd.slice(0, 28)}`)
      setTerminals((prev) => prev.map((t) => (t.id === targetId ? { ...t, running: true } : t)))

      const res = await api.runCommand(targetId, cmd)
      setTerminals((prev) =>
        prev.map((t) =>
          t.id === targetId ? { ...t, running: false, lastExitCode: res.exitCode, cwd: res.cwd } : t
        )
      )

      if (res.exitCode === 0) {
        setFoxMood("happy")
        setFoxStatus("Command finished cleanly")
        setTimeout(() => setFoxMood("idle"), 1800)
      } else {
        setFoxMood("error")
        setFoxStatus("Command exited with an error")
        if (res.errorHint) setLastErrorHint(res.errorHint)
      }

      if (project?.hasGit) void refreshGit()
      return res
    },
    [api, activeTerminal?.id, project?.hasGit, refreshGit]
  )

  const handleTerminalSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const cmd = termInput.trim()
    if (!cmd || !api) return
    setTermInput("")

    const risk = await api.classifyCommand(cmd)
    if (risk.risk === "high" || (settings.autonomyMode === "manual" && risk.risk !== "low")) {
      setApproval({
        title: risk.risk === "high" ? "High-Risk Command Confirmation" : "Confirm Command",
        detail: `${cmd}\n\nReason: ${risk.reason}`,
        risk: risk.risk,
        onApprove: async () => {
          await executeTerminalCommand(cmd)
        },
      })
      return
    }
    await executeTerminalCommand(cmd)
  }

  useEffect(() => {
    if (termScrollRef.current) {
      termScrollRef.current.scrollTop = termScrollRef.current.scrollHeight
    }
  }, [activeTerminal?.output])

  // Real Autonomous AI Coding Loop (Plan -> Tool Calls -> Verify -> Explain)
  const executeAgentTool = async (name: string, args: Record<string, unknown>): Promise<string> => {
    if (!api) return "Desktop bridge unavailable."
    try {
      if (name === "list_files") {
        const info = await api.getActiveProject()
        const flatten = (nodes: FileTreeNode[]): string[] =>
          nodes.flatMap((n) => (n.type === "dir" && n.children ? flatten(n.children) : [n.relativePath]))
        return flatten(info.tree).slice(0, 120).join("\n") || "No files found."
      }
      if (name === "read_file") {
        const r = await api.readFile(String(args.path || ""))
        return r.content.slice(0, 12000)
      }
      if (name === "search_files") {
        const hits = await api.searchFiles(String(args.query || ""))
        return hits.map((h) => `${h.path}:${h.line} ${h.text}`).join("\n") || "No matches."
      }
      if (name === "git_status") {
        const gs = await api.gitStatus()
        return JSON.stringify(gs)
      }
      if (name === "write_file") {
        const rel = String(args.path || "")
        const content = String(args.content ?? "")
        if (settings.autonomyMode === "manual") {
          const ok = await new Promise<boolean>((resolve) => {
            setApproval({
              title: `Fox wants to write ${rel}`,
              detail: `Allow Fox to create/update "${rel}"? A backup snapshot will be saved first.`,
              risk: "medium",
              onApprove: async () => resolve(true),
              onReject: () => resolve(false),
            })
          })
          if (!ok) return "User rejected write."
        }
        await api.writeFile(rel, content, true)
        setBuffers((prev) => ({ ...prev, [rel]: content }))
        setSavedBuffers((prev) => ({ ...prev, [rel]: content }))
        const p = await api.getActiveProject()
        setTree(p.tree)
        notify(`Fox updated ${rel}`)
        return `Saved ${rel} successfully.`
      }
      if (name === "run_command") {
        const cmd = String(args.command || "")
        const risk = await api.classifyCommand(cmd)
        if (risk.risk === "high" || settings.autonomyMode === "manual") {
          return `Command "${cmd}" requires manual approval (${risk.reason}). Ask the user to run it in Terminal.`
        }
        const res = await executeTerminalCommand(cmd)
        if (!res) return "Command failed to launch."
        return `Exit ${res.exitCode}\nSTDOUT:\n${res.stdout.slice(0, 4000)}\nSTDERR:\n${res.stderr.slice(0, 2000)}`
      }
      return `Unknown tool: ${name}`
    } catch (err) {
      return `Tool error (${name}): ${(err as Error).message}`
    }
  }

  const handleSendChat = async (e?: React.FormEvent, overridePrompt?: string) => {
    e?.preventDefault()
    const prompt = (overridePrompt ?? chatInput).trim()
    if (!prompt || chatBusy) return
    if (!overridePrompt) setChatInput("")

    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: "user",
      content: prompt,
      timestamp: new Date().toLocaleTimeString(),
    }
    setMessages((prev) => [...prev, userMsg])

    if (!api || !activeProvider) {
      setFoxMood("nudge")
      setFoxStatus("Connect an AI provider first")
      setWizardOpen(true)
      return
    }

    setChatBusy(true)
    setFoxMood("thinking")
    setFoxStatus("Thinking through your request...")

    const projectContext = project
      ? `Active project: ${project.name} (${project.framework}) at ${project.path}. Active file: ${activeTab || "none"}.`
      : "No project folder open."
    const activeSkills = skills.filter((s) => s.enabled).map((s) => `- ${s.name}: ${s.instructions}`).join("\n")
    const systemPrompt = [
      "You are Fox, the friendly, concise, expert AI coding buddy inside FOXCODE.",
      projectContext,
      activeSkills ? `Active skills:\n${activeSkills}` : "",
      "Use tools when inspecting or editing project files. Always verify builds/results honestly before claiming completion.",
    ]
      .filter(Boolean)
      .join("\n\n")

    const conversation: Array<{ role: "system" | "user" | "assistant"; content: string }> = [
      { role: "system", content: systemPrompt },
      ...messages
        .filter((m) => m.role === "user" || m.role === "assistant")
        .slice(-8)
        .map((m) => ({ role: m.role as "user" | "assistant", content: m.content })),
      { role: "user", content: prompt },
    ]

    let steps = 0
    while (steps < 4) {
      steps++
      const res = await api.sendAiChat({
        providerId: activeProvider.id,
        enableTools: Boolean(project),
        messages: conversation,
      })

      if (!res.ok) {
        setFoxMood("error")
        setFoxStatus("Hit a snag — check connection")
        setMessages((prev) => [
          ...prev,
          {
            id: `e_${Date.now()}`,
            role: "assistant",
            timestamp: new Date().toLocaleTimeString(),
            status: "error",
            content: `Oops! ${res.error || "Something went wrong reaching your AI provider."}`,
          },
        ])
        break
      }

      if (res.reply) {
        setMessages((prev) => [
          ...prev,
          {
            id: `a_${Date.now()}_${steps}`,
            role: "assistant",
            timestamp: new Date().toLocaleTimeString(),
            content: res.reply,
          },
        ])
      }

      if (!res.toolCalls || res.toolCalls.length === 0) {
        setFoxMood("happy")
        setFoxStatus("All done!")
        setTimeout(() => setFoxMood("idle"), 2000)
        break
      }

      setFoxMood("working")
      setFoxStatus(`Running ${res.toolCalls.length} tool(s)...`)
      const toolSummaries: string[] = []
      for (const tc of res.toolCalls) {
        const out = await executeAgentTool(tc.name, tc.args)
        toolSummaries.push(`Tool \`${tc.name}\` result:\n${out}`)
        setMessages((prev) => [
          ...prev,
          {
            id: `t_${Date.now()}_${tc.id}`,
            role: "tool",
            timestamp: new Date().toLocaleTimeString(),
            content: `${tc.name}(${JSON.stringify(tc.args).slice(0, 80)}) → ${out.slice(0, 220)}`,
          },
        ])
      }
      conversation.push({ role: "assistant", content: res.reply || "Executing tools..." })
      conversation.push({ role: "user", content: `${toolSummaries.join("\n\n")}\n\nSummarize or take the next step.` })
    }

    setChatBusy(false)
  }

  // Drag-resize helper
  const startHorizontalDrag = (setter: React.Dispatch<React.SetStateAction<number>>, initial: number, invert = false, min = 160, max = 520) => {
    return (e: React.MouseEvent) => {
      e.preventDefault()
      const startX = e.clientX
      const onMove = (ev: MouseEvent) => {
        const delta = invert ? startX - ev.clientX : ev.clientX - startX
        setter(Math.min(max, Math.max(min, initial + delta)))
      }
      const onUp = () => {
        window.removeEventListener("mousemove", onMove)
        window.removeEventListener("mouseup", onUp)
      }
      window.addEventListener("mousemove", onMove)
      window.addEventListener("mouseup", onUp)
    }
  }

  const startBottomDrag = (e: React.MouseEvent) => {
    e.preventDefault()
    const startY = e.clientY
    const startH = bottomHeight
    const onMove = (ev: MouseEvent) => {
      setBottomHeight(Math.min(480, Math.max(120, startH + (startY - ev.clientY))))
    }
    const onUp = () => {
      window.removeEventListener("mousemove", onMove)
      window.removeEventListener("mouseup", onUp)
    }
    window.addEventListener("mousemove", onMove)
    window.addEventListener("mouseup", onUp)
  }

  // Global shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault()
        setPaletteOpen((v) => !v)
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "j") {
        e.preventDefault()
        setBottomCollapsed((c) => !c)
      } else if ((e.ctrlKey || e.metaKey) && e.key === "\\") {
        e.preventDefault()
        setSplitEditor((s) => !s)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  const commandActions: CommandAction[] = useMemo(
    () => [
      { id: "open-proj", label: "Open Project Folder...", category: "Project", run: () => void handleOpenProject() },
      { id: "connect-ai", label: "Connect / Change AI Provider", category: "AI", run: () => setWizardOpen(true) },
      { id: "nav-ws", label: "Go to Workspace", category: "View", run: () => setSection("workspace") },
      { id: "nav-proj", label: "Go to Projects, Templates & Backups", category: "View", run: () => setSection("projects") },
      { id: "nav-git", label: "Go to Git & GitHub", category: "View", run: () => { setSection("git"); void refreshGit() } },
      { id: "nav-set", label: "Go to Settings", category: "View", run: () => setSection("settings") },
      { id: "split", label: "Toggle Split Editor", category: "Editor", shortcut: "Ctrl+\\", run: () => setSplitEditor((s) => !s) },
      { id: "toggle-term", label: "Toggle Terminal / Bottom Panel", category: "Panel", shortcut: "Ctrl+J", run: () => setBottomCollapsed((c) => !c) },
      { id: "toggle-fox", label: "Toggle Fox Buddy Panel", category: "AI", run: () => setShowBuddy((s) => !s) },
      {
        id: "theme",
        label: `Switch to ${settings.theme === "dark" ? "Light" : "Dark"} Theme`,
        category: "Theme",
        run: async () => {
          const next = settings.theme === "dark" ? "light" : "dark"
          setSettings((s) => ({ ...s, theme: next }))
          await api?.updateSettings({ theme: next })
        },
      },
      {
        id: "updates",
        label: "Check for FOXCODE Updates",
        category: "App",
        run: async () => {
          if (!api) return
          const res = await api.checkForUpdates()
          setUpdateInfo(res)
          notify(res.updateAvailable ? `Update v${res.latestVersion} available!` : `You're up to date (v${res.currentVersion}).`)
        },
      },
    ],
    [api, handleOpenProject, notify, refreshGit, settings.theme]
  )

  const handleExportSettings = async () => {
    if (!api) return
    const data = await api.exportSettings()
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = "foxcode-settings-redacted.json"
    a.click()
    URL.revokeObjectURL(url)
    notify("Exported settings (API keys excluded for safety)")
  }

  const handleImportSettings = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !api) return
    try {
      const json = JSON.parse(await file.text())
      const updated = await api.importSettings(json)
      setSettings(updated)
      notify("Imported settings successfully")
    } catch (err) {
      notify(`Import failed: ${(err as Error).message}`)
    }
  }

  return (
    <div className="fc-shell">
      {/* Top Bar */}
      <header className="fc-topbar">
        <div className="fc-brand">
          <FoxCodeLogo variant="icon" size={28} animated />
          <span className="fc-brand__word">
            <span className="fc-brand__fox">FOX</span>
            <span className="fc-brand__code">CODE</span>
          </span>
        </div>

        <div className="fc-mode-switcher" role="tablist" aria-label="Workspace mode">
          {(
            [
              ["agent", "Agent"],
              ["workspace", "Editor"],
              ["manager", "Manager"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={section === id}
              className={`fc-mode-btn ${section === id ? "fc-mode-btn--active" : ""}`}
              onClick={() => setSection(id)}
            >
              {label}
            </button>
          ))}
        </div>

        <button type="button" className="fc-cmd-trigger" onClick={() => setPaletteOpen(true)}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <IconSearch size={13} /> Search commands or files...
          </span>
          <span className="fc-kbd">Ctrl+K</span>
        </button>

        <div className="fc-topbar__actions">
          <button type="button" className="fc-btn fc-btn--sm" onClick={() => setWizardOpen(true)}>
            <span className="fc-dot-live" style={{ background: activeProvider ? "var(--success)" : "var(--warning)" }} />
            {activeProvider ? `${activeProvider.name}` : "Connect AI"}
          </button>
          <button type="button" className="fc-btn fc-btn--sm" onClick={() => void handleOpenProject()}>
            <IconFolder size={13} />
            {project ? project.name : "Open"}
          </button>
          {section === "workspace" && (
            <>
              <button type="button" className="fc-btn fc-btn--sm" onClick={() => setSplitEditor((s) => !s)} title="Split Editor (Ctrl+\)">
                Split
              </button>
              <button type="button" className="fc-btn fc-btn--sm" onClick={() => setShowBuddy((s) => !s)}>
                Fox
              </button>
            </>
          )}
        </div>
      </header>

      {/* Minimal Icon Rail */}
      <nav className="fc-rail" aria-label="Main navigation">
        {(
          [
            ["agent", "Agent Mode", IconBot],
            ["workspace", "Editor Mode", IconWorkspace],
            ["manager", "Manager Mode", IconBlocks],
            ["projects", "Projects & Templates", IconFolder],
            ["git", "Git & GitHub", IconGit],
          ] as const
        ).map(([id, title, Icon]) => (
          <button
            key={id}
            type="button"
            title={title}
            aria-label={title}
            className={`fc-rail-btn ${section === id ? "fc-rail-btn--active" : ""}`}
            onClick={() => {
              setSection(id)
              if (id === "git") void refreshGit()
            }}
          >
            <Icon size={18} />
          </button>
        ))}

        <div className="fc-rail__spacer" />

        <button
          type="button"
          title="Settings"
          aria-label="Settings"
          className={`fc-rail-btn ${section === "settings" ? "fc-rail-btn--active" : ""}`}
          onClick={() => setSection("settings")}
        >
          <IconSettings size={18} />
        </button>
      </nav>

      {/* Main Content */}
      <div className="fc-main">
        {section === "agent" && (
          <AgentModeView
            tasks={agentTasks}
            checkpoints={checkpoints}
            commands={slashCommands}
            streamText={agentStream}
            mood={foxMood}
            statusText={foxStatus}
            hasProvider={Boolean(activeProvider)}
            onOpenWizard={() => setWizardOpen(true)}
            onRunPrompt={async (input, selectedAgentId) => {
              if (!api) {
                notify("Desktop IPC required to run autonomous agent tasks.")
                return
              }
              if (input.startsWith("/")) {
                const [cmd, ...rest] = input.split(/\s+/)
                const res = await api.runSlashCommand(cmd.toLowerCase(), rest.join(" "))
                notify(res.message.slice(0, 140))
                setAgentTasks(await api.listAgentTasks())
                setCheckpoints(await api.listCheckpoints())
                if (project) setTree((await api.getActiveProject()).tree)
                return
              }
              const res = await api.startAgentTask({ prompt: input, agentId: selectedAgentId || "coding" })
              if (!res.ok && res.error) notify(res.error)
              setAgentTasks(await api.listAgentTasks())
              setCheckpoints(await api.listCheckpoints())
              if (project) setTree((await api.getActiveProject()).tree)
            }}
            onCancel={async (taskId) => {
              if (!api) return
              await api.cancelAgentTask(taskId)
              setAgentTasks(await api.listAgentTasks())
              notify("Cancelled agent task")
            }}
            onResume={async (taskId) => {
              if (!api) return
              await api.resumeAgentTask(taskId)
              setAgentTasks(await api.listAgentTasks())
            }}
            onReviewChange={async (checkpointId, relPath, decision) => {
              if (!api) return
              await api.reviewCheckpointChange(checkpointId, relPath, decision)
              setCheckpoints(await api.listCheckpoints())
              notify(`${decision === "accept" ? "Accepted" : "Reverted"} ${relPath}`)
            }}
            onRewind={async (checkpointId) => {
              if (!api) return
              const res = await api.rewindCheckpoint(checkpointId)
              setCheckpoints(await api.listCheckpoints())
              if (project) setTree((await api.getActiveProject()).tree)
              notify(`Rewound "${res.label}"`)
            }}
            onOpenApproval={(apr) =>
              setApproval({
                title: apr.title,
                detail: apr.detail,
                risk: apr.risk,
                onApprove: async () => {
                  await api?.resolveAgentApproval(apr.id, true)
                },
                onReject: () => {
                  void api?.resolveAgentApproval(apr.id, false)
                },
              })
            }
          />
        )}

        {section === "manager" && (
          <ManagerModeView
            orchestrator={orchestratorSnap}
            brainStats={brainStats}
            brainSummary={brainSummary}
            brainHits={brainHits}
            checkpoints={checkpoints}
            mcpServers={mcpServers}
            mcpStatuses={mcpStatuses}
            onDispatchParallel={async (jobs) => {
              if (!api) {
                notify("Connect via desktop app to run parallel agents.")
                return
              }
              const res = await api.dispatchParallelAgents(jobs)
              if (!res.ok) notify(res.error || "Could not dispatch agents")
              setOrchestratorSnap(await api.orchestratorStatus())
              setAgentTasks(await api.listAgentTasks())
            }}
            onIndexBrain={async () => {
              if (!api) return
              const res = await api.brainIndex()
              setBrainStats(res)
              setBrainSummary(res.summary)
              notify(`Indexed ${res.totalFiles} files (${res.skippedUnchanged} cached)`)
            }}
            onSearchBrain={async (q) => {
              if (!api) return
              setBrainHits(await api.brainSearch(q))
            }}
            onRewindCheckpoint={async (id) => {
              if (!api) return
              const res = await api.rewindCheckpoint(id)
              setCheckpoints(await api.listCheckpoints())
              notify(`Rewound "${res.label}"`)
            }}
            onSaveMcp={async (srv) => {
              if (!api) return
              setMcpServers(await api.saveMcpServer(srv))
            }}
            onDeleteMcp={async (id) => {
              if (!api) return
              setMcpServers(await api.deleteMcpServer(id))
              setMcpStatuses(await api.mcpStatus())
            }}
            onConnectMcp={async (id) => {
              if (!api) return
              const res = await api.connectMcpServer(id)
              setMcpStatuses(await api.mcpStatus())
              notify(res.ok ? `MCP connected (${res.tools?.length || 0} tools)` : res.error || "MCP failed")
            }}
            onDisconnectMcp={async (id) => {
              if (!api) return
              await api.disconnectMcpServer(id)
              setMcpStatuses(await api.mcpStatus())
            }}
          />
        )}

        {section === "workspace" && (
          <div className="fc-workspace">
            {/* Explorer */}
            <aside className="fc-pane fc-explorer" style={{ width: explorerWidth }}>
              <div className="fc-pane__head">
                <span>Explorer</span>
                <button type="button" className="fc-icon-btn" onClick={() => void handleOpenProject()} title="Open Folder">
                  <IconFolder size={14} />
                </button>
              </div>
              <div className="fc-scroll">
                {!project ? (
                  <div className="fc-empty-center" style={{ padding: 14 }}>
                    <FoxBuddy mood="idle" size={50} compact onClick={() => void handleOpenProject()} />
                    <div style={{ fontWeight: 700, fontSize: 12.5 }}>No project open</div>
                    <button type="button" className="fc-btn fc-btn--primary fc-btn--sm" onClick={() => void handleOpenProject()}>
                      Open Folder
                    </button>
                    <button type="button" className="fc-btn fc-btn--sm" onClick={() => setSection("projects")}>
                      New from Template
                    </button>
                  </div>
                ) : (
                  <>
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault()
                        if (!api || !fileSearch.trim()) return
                        setSearchHits(await api.searchFiles(fileSearch))
                      }}
                      style={{ display: "flex", gap: 4, marginBottom: 8 }}
                    >
                      <input
                        className="fc-input"
                        style={{ padding: "5px 8px", fontSize: 11.5 }}
                        placeholder="Search project..."
                        value={fileSearch}
                        onChange={(e) => setFileSearch(e.target.value)}
                      />
                      <button type="submit" className="fc-btn fc-btn--sm">
                        <IconSearch size={12} />
                      </button>
                    </form>
                    {searchHits.length > 0 && (
                      <div className="fc-card" style={{ padding: 6, marginBottom: 8, maxHeight: 130, overflowY: "auto" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10.5, marginBottom: 4 }}>
                          <span>{searchHits.length} hits</span>
                          <button
                            type="button"
                            style={{ border: "none", background: "none", color: "var(--fox-soft)", cursor: "pointer", fontSize: 10.5 }}
                            onClick={() => setSearchHits([])}
                          >
                            Clear
                          </button>
                        </div>
                        {searchHits.map((h, i) => (
                          <button key={i} type="button" className="fc-tree-item" onClick={() => void openFileTab(h.path)}>
                            {h.path}:{h.line}
                          </button>
                        ))}
                      </div>
                    )}
                    <div style={{ display: "flex", gap: 4, marginBottom: 8 }}>
                      <input
                        className="fc-input"
                        style={{ padding: "5px 8px", fontSize: 11.5 }}
                        placeholder="new-file.ts"
                        value={newFilePath}
                        onChange={(e) => setNewFilePath(e.target.value)}
                      />
                      <button
                        type="button"
                        className="fc-btn fc-btn--sm"
                        title="Create File"
                        onClick={async () => {
                          if (!api || !newFilePath.trim()) return
                          try {
                            await api.createFile(newFilePath.trim(), "")
                            setTree((await api.getActiveProject()).tree)
                            await openFileTab(newFilePath.trim())
                            setNewFilePath("")
                          } catch (err) {
                            notify((err as Error).message)
                          }
                        }}
                      >
                        <IconPlus size={12} />
                      </button>
                    </div>
                    <FileTree nodes={tree} activePath={activeTab} onSelectFile={(p) => void openFileTab(p)} />
                  </>
                )}
              </div>
            </aside>

            <div className="fc-resizer-v" onMouseDown={startHorizontalDrag(setExplorerWidth, explorerWidth, false, 160, 420)} />

            {/* Editor Area */}
            <section className="fc-pane" style={{ flex: 1 }}>
              <div className="fc-tabbar">
                <div className="fc-tabbar__list">
                  {openTabs.map((rel) => {
                    const dirty = buffers[rel] !== savedBuffers[rel]
                    return (
                      <button
                        key={rel}
                        type="button"
                        className={`fc-editor-tab ${activeTab === rel ? "fc-editor-tab--active" : ""}`}
                        onClick={() => setActiveTab(rel)}
                      >
                        <IconFile size={12} />
                        <span>
                          {rel.split("/").pop()}
                          {dirty ? " •" : ""}
                        </span>
                        <span
                          className="fc-tab-close"
                          onClick={(e) => {
                            e.stopPropagation()
                            closeTab(rel)
                          }}
                        >
                          <IconClose size={11} />
                        </span>
                      </button>
                    )
                  })}
                </div>
                {activeTab && (
                  <div style={{ display: "flex", alignItems: "center", gap: 6, paddingRight: 8 }}>
                    <span className="fc-badge">
                      {saveState === "saving" ? "Saving…" : saveState === "dirty" ? "Unsaved" : "Saved"}
                    </span>
                    <button
                      type="button"
                      className="fc-btn fc-btn--sm"
                      onClick={() => void saveFileBuffer(activeTab, buffers[activeTab] ?? "", false)}
                    >
                      Save
                    </button>
                  </div>
                )}
              </div>

              <div className={`fc-editors-grid ${splitEditor ? "fc-editors-grid--split" : ""}`}>
                <div className="fc-editor-cell">
                  {activeTab ? (
                    <MonacoCodeEditor
                      filePath={activeTab}
                      value={buffers[activeTab] ?? ""}
                      theme={settings.theme}
                      fontSize={settings.fontSize}
                      onChange={(val) => handleBufferChange(activeTab, val)}
                      onSave={() => void saveFileBuffer(activeTab, buffers[activeTab] ?? "", false)}
                      onCursorChange={(line, column) => setCursorPos({ line, column })}
                    />
                  ) : (
                    <div className="fc-empty-center">
                      <FoxBuddy mood={providers.length ? "idle" : "nudge"} size={84} compact onClick={() => setWizardOpen(true)} />
                      <h2 style={{ margin: "4px 0 0", fontSize: 22, fontWeight: 800 }}>
                        FOX<span style={{ color: "var(--fox)" }}>CODE</span>
                      </h2>
                      <p style={{ margin: 0, color: "var(--text-muted)", maxWidth: 360 }}>
                        Your AI. Your Machine. Your Rules. Open a project, select a file, or ask Fox to start building.
                      </p>
                      <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                        <button type="button" className="fc-btn fc-btn--primary" onClick={() => void handleOpenProject()}>
                          Open Project
                        </button>
                        {!activeProvider && (
                          <button type="button" className="fc-btn" onClick={() => setWizardOpen(true)}>
                            Connect AI Provider
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {splitEditor && (
                  <div className="fc-editor-cell">
                    {secondaryTab || openTabs[1] || activeTab ? (
                      <MonacoCodeEditor
                        filePath={secondaryTab || openTabs[1] || activeTab!}
                        value={buffers[secondaryTab || openTabs[1] || activeTab!] ?? ""}
                        theme={settings.theme}
                        fontSize={settings.fontSize}
                        onChange={(val) => handleBufferChange(secondaryTab || openTabs[1] || activeTab!, val)}
                        onSave={() => {
                          const target = secondaryTab || openTabs[1] || activeTab!
                          void saveFileBuffer(target, buffers[target] ?? "", false)
                        }}
                      />
                    ) : (
                      <div className="fc-empty-center" style={{ color: "var(--text-muted)" }}>
                        Open another file to compare side by side.
                      </div>
                    )}
                  </div>
                )}
              </div>
            </section>

            {/* Fox Coding Buddy Assistant Panel */}
            {showBuddy && (
              <>
                <div className="fc-resizer-v" onMouseDown={startHorizontalDrag(setBuddyWidth, buddyWidth, true, 260, 520)} />
                <aside className="fc-pane fc-assistant" style={{ width: buddyWidth }}>
                  <div className="fc-pane__head" style={{ height: "auto", padding: "10px 12px", textTransform: "none" }}>
                    <FoxBuddy mood={foxMood} size={42} statusText={foxStatus} />
                    <button type="button" className="fc-icon-btn" onClick={() => setShowBuddy(false)} title="Hide Fox">
                      <IconClose size={14} />
                    </button>
                  </div>

                  {foxNudge && (
                    <div
                      style={{
                        margin: "8px 10px 0",
                        padding: "8px 10px",
                        borderRadius: 8,
                        background: "rgba(255, 107, 26, 0.09)",
                        border: "1px solid rgba(255, 107, 26, 0.28)",
                        fontSize: 11.5,
                        lineHeight: 1.4,
                      }}
                    >
                      {foxNudge}
                    </div>
                  )}

                  <div className="fc-scroll" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {messages.map((m) => (
                      <div
                        key={m.id}
                        className="fc-card"
                        style={{
                          padding: "9px 11px",
                          background: m.role === "user" ? "rgba(255, 107, 26, 0.09)" : m.role === "tool" ? "var(--bg)" : "var(--bg-panel)",
                          borderColor:
                            m.status === "error"
                              ? "rgba(239, 68, 68, 0.45)"
                              : m.role === "user"
                              ? "rgba(255, 107, 26, 0.32)"
                              : "var(--border)",
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10.5, color: "var(--text-muted)", marginBottom: 4 }}>
                          <strong style={{ color: m.role === "user" ? "var(--fox-soft)" : m.role === "tool" ? "var(--accent)" : "var(--text)" }}>
                            {m.role === "user" ? "You" : m.role === "tool" ? "Tool" : "Fox"}
                          </strong>
                          <span>{m.timestamp}</span>
                        </div>
                        <div style={{ whiteSpace: "pre-wrap", lineHeight: 1.5, fontSize: 12.2 }}>{m.content}</div>
                      </div>
                    ))}
                  </div>

                  {/* Quick non-intrusive suggestions */}
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", padding: "6px 10px", borderTop: "1px solid var(--border)" }}>
                    {activeTab && (
                      <button
                        type="button"
                        className="fc-pill"
                        onClick={() => void handleSendChat(undefined, `Explain ${activeTab} simply and suggest improvements.`)}
                      >
                        Explain file
                      </button>
                    )}
                    {lastErrorHint && (
                      <button
                        type="button"
                        className="fc-pill fc-pill--active"
                        onClick={() => void handleSendChat(undefined, `Help me fix this error: ${lastErrorHint}`)}
                      >
                        Fix last error
                      </button>
                    )}
                    {project?.scripts?.build && (
                      <button
                        type="button"
                        className="fc-pill"
                        onClick={() => void executeTerminalCommand(`${project.packageManager || "npm"} run build`)}
                      >
                        Run build
                      </button>
                    )}
                  </div>

                  <form
                    onSubmit={handleSendChat}
                    style={{ display: "flex", gap: 6, padding: 10, borderTop: "1px solid var(--border)" }}
                  >
                    <input
                      className="fc-input"
                      placeholder={activeProvider ? "Ask Fox to code, explain, or debug..." : "Connect an AI provider first..."}
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                    />
                    <button type="submit" className="fc-btn fc-btn--primary" disabled={chatBusy || !chatInput.trim()}>
                      <IconSend size={14} />
                    </button>
                  </form>
                </aside>
              </>
            )}
          </div>
        )}

        {section === "projects" && (
          <div className="fc-scroll">
            <div className="fc-page">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <h2 style={{ margin: 0 }}>Projects, Templates & Recovery</h2>
                  <p style={{ margin: "4px 0 0", color: "var(--text-muted)" }}>
                    Open existing projects, scaffold starter apps, restore automatic file backups, and manage project memory.
                  </p>
                </div>
                <button type="button" className="fc-btn fc-btn--primary" onClick={() => void handleOpenProject()}>
                  <IconFolder size={14} /> Open Folder
                </button>
              </div>

              <div className="fc-card" style={{ display: "grid", gap: 10 }}>
                <div className="fc-section-label">Create From Template</div>
                <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr auto", gap: 8 }}>
                  <select className="fc-select" value={newTplId} onChange={(e) => setNewTplId(e.target.value)}>
                    {templates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                  <input className="fc-input" value={newTplName} onChange={(e) => setNewTplName(e.target.value)} placeholder="Folder name" />
                  <button type="button" className="fc-btn fc-btn--primary" onClick={() => void handleCreateFromTemplate()}>
                    Create Project
                  </button>
                </div>
              </div>

              <div className="fc-card" style={{ display: "grid", gap: 8 }}>
                <div className="fc-section-label">Recent Projects</div>
                {recentProjects.length === 0 ? (
                  <div style={{ color: "var(--text-muted)" }}>No recent projects yet.</div>
                ) : (
                  recentProjects.map((dir) => (
                    <button
                      key={dir}
                      type="button"
                      className="fc-btn"
                      style={{ justifyContent: "space-between" }}
                      onClick={async () => {
                        if (!api) return
                        try {
                          const res = await api.loadProjectPath(dir)
                          setProject(res.project)
                          setTree(res.tree)
                          setBackups(await api.listBackups())
                          if (res.project?.hasGit) await refreshGit()
                          setSection("workspace")
                        } catch (err) {
                          notify((err as Error).message)
                        }
                      }}
                    >
                      <span>{dir}</span>
                      <span style={{ color: "var(--fox-soft)" }}>Open →</span>
                    </button>
                  ))
                )}
              </div>

              <div className="fc-card" style={{ display: "grid", gap: 8 }}>
                <div className="fc-section-label">Automatic File Backups ({backups.length})</div>
                {backups.length === 0 ? (
                  <div style={{ color: "var(--text-muted)" }}>Backups are created automatically whenever you or Fox overwrite a file.</div>
                ) : (
                  backups.slice(0, 8).map((b) => (
                    <div key={b.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12 }}>
                      <span>
                        <strong>{b.file}</strong> <span style={{ color: "var(--text-muted)" }}>({b.createdAt})</span>
                      </span>
                      <button
                        type="button"
                        className="fc-btn fc-btn--sm"
                        onClick={async () => {
                          if (!api) return
                          const res = await api.restoreBackup(b.id, b.file)
                          setBuffers((prev) => ({ ...prev, [b.file]: res.content }))
                          setSavedBuffers((prev) => ({ ...prev, [b.file]: res.content }))
                          notify(`Restored ${b.file} from backup`)
                        }}
                      >
                        Restore
                      </button>
                    </div>
                  ))
                )}
              </div>

              <div className="fc-card" style={{ display: "grid", gap: 8 }}>
                <div className="fc-section-label">Project Memory Notes</div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 2fr auto", gap: 8 }}>
                  <input className="fc-input" placeholder="Title..." value={newMemTitle} onChange={(e) => setNewMemTitle(e.target.value)} />
                  <input className="fc-input" placeholder="Architecture note or convention..." value={newMemBody} onChange={(e) => setNewMemBody(e.target.value)} />
                  <button
                    type="button"
                    className="fc-btn fc-btn--primary"
                    onClick={async () => {
                      if (!api || !newMemTitle.trim()) return
                      setMemories(
                        await api.saveMemory({
                          id: `mem_${Date.now()}`,
                          title: newMemTitle.trim(),
                          content: newMemBody.trim(),
                          scope: "project",
                          updatedAt: new Date().toLocaleDateString(),
                        })
                      )
                      setNewMemTitle("")
                      setNewMemBody("")
                    }}
                  >
                    Save
                  </button>
                </div>
                {memories.map((m) => (
                  <div key={m.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12 }}>
                    <div>
                      <strong>{m.title}</strong> — <span style={{ color: "var(--text-muted)" }}>{m.content}</span>
                    </div>
                    <button
                      type="button"
                      className="fc-btn fc-btn--sm fc-btn--danger"
                      onClick={async () => api && setMemories(await api.deleteMemory(m.id))}
                    >
                      <IconTrash size={12} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {section === "git" && (
          <div className="fc-scroll">
            <div className="fc-page">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <h2 style={{ margin: 0 }}>Git & GitHub</h2>
                  <p style={{ margin: "4px 0 0", color: "var(--text-muted)" }}>
                    Manage branches, review diffs, commit safely, and browse or clone repositories from GitHub.
                  </p>
                </div>
                <button type="button" className="fc-btn" onClick={() => void refreshGit()}>
                  Refresh
                </button>
              </div>

              <div className="fc-card" style={{ display: "grid", gap: 10 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <strong>Local Repository</strong>
                  {gitStatus?.isRepo ? (
                    <span className="fc-badge fc-badge--ok">Branch: {gitStatus.branch}</span>
                  ) : (
                    <button
                      type="button"
                      className="fc-btn fc-btn--sm"
                      onClick={async () => {
                        if (!api || !project) return
                        await api.gitInit()
                        await refreshGit()
                        notify("Initialized Git repository")
                      }}
                    >
                      Initialize Git
                    </button>
                  )}
                </div>
                {gitStatus?.isRepo && (
                  <>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <input
                        className="fc-input"
                        style={{ maxWidth: 220 }}
                        placeholder="New branch name..."
                        value={newBranchName}
                        onChange={(e) => setNewBranchName(e.target.value)}
                      />
                      <button
                        type="button"
                        className="fc-btn fc-btn--sm"
                        onClick={async () => {
                          if (!api || !newBranchName.trim()) return
                          await api.gitCheckout(newBranchName.trim(), true)
                          setNewBranchName("")
                          await refreshGit()
                        }}
                      >
                        Create Branch
                      </button>
                      <button type="button" className="fc-btn fc-btn--sm" onClick={async () => { if (api) { await api.gitPull(); await refreshGit() } }}>
                        Pull
                      </button>
                      <button
                        type="button"
                        className="fc-btn fc-btn--sm"
                        onClick={() =>
                          setApproval({
                            title: "Push to Remote",
                            detail: `Push commits on branch "${gitStatus.branch}" to remote origin?`,
                            risk: "medium",
                            onApprove: async () => {
                              if (!api) return
                              const r = await api.gitPush()
                              notify(r.ok ? "Pushed to remote." : `Push failed: ${r.stderr}`)
                            },
                          })
                        }
                      >
                        Push
                      </button>
                    </div>
                    <div style={{ fontSize: 12, fontFamily: "monospace", color: "var(--text-muted)", whiteSpace: "pre-wrap" }}>
                      {gitStatus.files.length === 0
                        ? "Working tree clean."
                        : gitStatus.files.map((f) => `${f.indexStatus}${f.workTreeStatus} ${f.path}`).join("\n")}
                    </div>
                    <div style={{ display: "flex", gap: 8 }}>
                      <input
                        className="fc-input"
                        placeholder="Commit message..."
                        value={commitMsg}
                        onChange={(e) => setCommitMsg(e.target.value)}
                      />
                      <button
                        type="button"
                        className="fc-btn fc-btn--primary"
                        disabled={!commitMsg.trim()}
                        onClick={() =>
                          setApproval({
                            title: "Confirm Git Commit",
                            detail: `Stage all changes and commit with message: "${commitMsg.trim()}"`,
                            risk: "medium",
                            onApprove: async () => {
                              if (!api) return
                              const r = await api.gitCommit(commitMsg.trim())
                              notify(r.ok ? `Committed: ${commitMsg.trim()}` : `Commit failed: ${r.output}`)
                              setCommitMsg("")
                              await refreshGit()
                            },
                          })
                        }
                      >
                        Commit
                      </button>
                    </div>
                    {gitLogEntries.length > 0 && (
                      <div style={{ fontSize: 11.5, color: "var(--text-muted)", display: "grid", gap: 3 }}>
                        {gitLogEntries.slice(0, 6).map((c) => (
                          <div key={c.hash}>
                            <code>{c.hash}</code> {c.subject} ({c.relative})
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>

              <div className="fc-card" style={{ display: "grid", gap: 10 }}>
                <div className="fc-section-label">GitHub Account Integration</div>
                {githubAccount ? (
                  <>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <span>
                        Connected as <strong>@{githubAccount.login}</strong>
                      </span>
                      <div style={{ display: "flex", gap: 6 }}>
                        <button
                          type="button"
                          className="fc-btn fc-btn--sm"
                          onClick={async () => {
                            if (!api) return
                            const r = await api.listGitHubRepos()
                            if (r.ok) setGithubRepos(r.repos)
                            else notify(r.error || "Could not load repos")
                          }}
                        >
                          Load My Repos
                        </button>
                        <button
                          type="button"
                          className="fc-btn fc-btn--sm fc-btn--danger"
                          onClick={async () => {
                            if (!api) return
                            await api.disconnectGitHub()
                            setGithubAccount(null)
                            setGithubRepos([])
                          }}
                        >
                          Disconnect
                        </button>
                      </div>
                    </div>
                    {githubRepos.map((repo) => (
                      <div key={repo.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12 }}>
                        <span>
                          <strong>{repo.fullName}</strong> {repo.private && <span className="fc-badge">Private</span>}
                        </span>
                        <button
                          type="button"
                          className="fc-btn fc-btn--sm"
                          onClick={async () => {
                            if (!api) return
                            const res = await api.cloneGitHubRepo(repo.cloneUrl)
                            if (!res.canceled && res.ok && res.project) {
                              setProject(res.project)
                              setTree(res.tree || [])
                              setSection("workspace")
                              notify(`Cloned ${repo.name}`)
                            } else if (res.error) notify(res.error)
                          }}
                        >
                          Clone
                        </button>
                      </div>
                    ))}
                  </>
                ) : (
                  <div style={{ display: "flex", gap: 8 }}>
                    <input
                      type="password"
                      className="fc-input"
                      placeholder="GitHub Personal Access Token (encrypted in OS vault)"
                      value={githubTokenInput}
                      onChange={(e) => setGithubTokenInput(e.target.value)}
                    />
                    <button
                      type="button"
                      className="fc-btn fc-btn--primary"
                      onClick={async () => {
                        if (!api) return
                        const res = await api.connectGitHub(githubTokenInput)
                        if (res.ok && res.account) {
                          setGithubAccount(res.account)
                          setGithubTokenInput("")
                          notify(`Connected GitHub @${res.account.login}`)
                        } else {
                          notify(res.error || "GitHub token rejected")
                        }
                      }}
                    >
                      Connect
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {section === "settings" && (
          <div className="fc-scroll">
            <div className="fc-page">
              <div>
                <h2 style={{ margin: 0 }}>Settings & Security</h2>
                <p style={{ margin: "4px 0 0", color: "var(--text-muted)" }}>
                  Configure AI providers, autonomy, permissions, appearance, updates, and backups.
                </p>
              </div>

              <div className="fc-card" style={{ display: "grid", gap: 10 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span className="fc-section-label" style={{ margin: 0 }}>Connected AI Providers</span>
                  <button type="button" className="fc-btn fc-btn--primary fc-btn--sm" onClick={() => setWizardOpen(true)}>
                    Add / Update Provider
                  </button>
                </div>
                {providers.length === 0 ? (
                  <div style={{ color: "var(--text-muted)" }}>No provider configured yet.</div>
                ) : (
                  providers.map((p) => (
                    <div key={p.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12 }}>
                      <div>
                        <strong>{p.name}</strong> <span className="fc-badge">{p.modelId}</span>{" "}
                        {p.status === "healthy" && <span className="fc-badge fc-badge--ok">Connected</span>}
                        <div style={{ color: "var(--text-muted)", fontSize: 11.5 }}>
                          {p.baseUrl} • {p.hasKey ? `Key ${p.keyPreview}` : "No key required"}
                        </div>
                      </div>
                      <div style={{ display: "flex", gap: 6 }}>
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
                          onClick={async () => api && setProviders(await api.removeProvider(p.id))}
                        >
                          <IconTrash size={12} />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="fc-card" style={{ display: "grid", gap: 10 }}>
                <div className="fc-section-label">Editor & Appearance</div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
                  <label className="fc-field">
                    <span>Theme</span>
                    <select
                      className="fc-select"
                      value={settings.theme}
                      onChange={async (e) => {
                        const theme = e.target.value as "dark" | "light"
                        setSettings((s) => ({ ...s, theme }))
                        await api?.updateSettings({ theme })
                      }}
                    >
                      <option value="dark">Dark</option>
                      <option value="light">Light</option>
                    </select>
                  </label>
                  <label className="fc-field">
                    <span>Autonomy Mode</span>
                    <select
                      className="fc-select"
                      value={settings.autonomyMode}
                      onChange={async (e) => {
                        const mode = e.target.value as AutonomyMode
                        setSettings((s) => ({ ...s, autonomyMode: mode }))
                        await api?.updateSettings({ autonomyMode: mode })
                      }}
                    >
                      <option value="manual">Manual (Ask Every Action)</option>
                      <option value="controlled">Controlled</option>
                      <option value="high">High Autonomy</option>
                    </select>
                  </label>
                  <label className="fc-field">
                    <span>Editor Font Size</span>
                    <input
                      type="number"
                      min={11}
                      max={22}
                      className="fc-input"
                      value={settings.fontSize}
                      onChange={async (e) => {
                        const fontSize = Math.min(22, Math.max(11, Number(e.target.value) || 13))
                        setSettings((s) => ({ ...s, fontSize }))
                        await api?.updateSettings({ fontSize })
                      }}
                    />
                  </label>
                </div>
                <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={settings.autosaveEnabled}
                    onChange={async () => {
                      const autosaveEnabled = !settings.autosaveEnabled
                      setSettings((s) => ({ ...s, autosaveEnabled }))
                      await api?.updateSettings({ autosaveEnabled })
                    }}
                  />
                  <span>Enable automatic saving (with crash-safe atomic writes)</span>
                </label>
              </div>

              <div className="fc-card" style={{ display: "grid", gap: 8 }}>
                <div className="fc-section-label">Permissions & Safety</div>
                {(
                  [
                    ["filesystemWrite", "Allow editing files inside active project"],
                    ["filesystemDelete", "Allow deleting files (backup created first)"],
                    ["terminal", "Allow integrated terminal execution"],
                    ["gitWrite", "Allow Git commits & pushes (still confirmed)"],
                    ["sensitiveFiles", "Allow reading/editing sensitive files (.env, keys)"],
                  ] as const
                ).map(([k, label]) => (
                  <label key={k} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", cursor: "pointer" }}>
                    <span>{label}</span>
                    <input
                      type="checkbox"
                      checked={settings.permissions[k]}
                      onChange={async () => {
                        const permissions = { ...settings.permissions, [k]: !settings.permissions[k] }
                        setSettings((s) => ({ ...s, permissions }))
                        await api?.updateSettings({ permissions })
                      }}
                    />
                  </label>
                ))}
              </div>

              <div className="fc-card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
                <div>
                  <strong>Data, Updates & Task History ({taskHistory.length})</strong>
                  <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                    Version {appInfo?.version || "3.0.0"} • Vault:{" "}
                    {appInfo?.safeStorageAvailable ? "OS Encrypted" : "Local"}
                    {updateInfo && (updateInfo.updateAvailable ? ` • v${updateInfo.latestVersion} available!` : " • Up to date")}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    type="button"
                    className="fc-btn fc-btn--sm"
                    onClick={async () => {
                      if (!api) return
                      const res = await api.checkForUpdates()
                      setUpdateInfo(res)
                      notify(res.updateAvailable ? `Update v${res.latestVersion} available` : "FOXCODE is up to date")
                    }}
                  >
                    Check Updates
                  </button>
                  <button type="button" className="fc-btn fc-btn--sm" onClick={() => void handleExportSettings()}>
                    Export Settings
                  </button>
                  <label className="fc-btn fc-btn--sm" style={{ cursor: "pointer" }}>
                    Import
                    <input type="file" accept=".json" hidden onChange={(e) => void handleImportSettings(e)} />
                  </label>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Resizable Bottom Panel */}
        {!bottomCollapsed && <div className="fc-resizer-h" onMouseDown={startBottomDrag} />}
        <section className="fc-bottom" style={{ height: bottomCollapsed ? 34 : bottomHeight }}>
          <div className="fc-bottom__bar">
            <div className="fc-bottom__tabs">
              <button
                type="button"
                className={`fc-tab ${bottomTab === "terminal" ? "fc-tab--active" : ""}`}
                onClick={() => { setBottomTab("terminal"); setBottomCollapsed(false) }}
              >
                <IconTerminal size={12} /> Terminal
              </button>
              <button
                type="button"
                className={`fc-tab ${bottomTab === "preview" ? "fc-tab--active" : ""}`}
                onClick={() => { setBottomTab("preview"); setBottomCollapsed(false) }}
              >
                Live Preview
              </button>
              <button
                type="button"
                className={`fc-tab ${bottomTab === "diff" ? "fc-tab--active" : ""}`}
                onClick={() => { setBottomTab("diff"); setBottomCollapsed(false); void refreshGit() }}
              >
                Diff
              </button>
              <button
                type="button"
                className={`fc-tab ${bottomTab === "logs" ? "fc-tab--active" : ""}`}
                onClick={() => { setBottomTab("logs"); setBottomCollapsed(false) }}
              >
                Activity ({logs.length})
              </button>
            </div>
            <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
              {bottomTab === "terminal" && !bottomCollapsed && (
                <>
                  <button
                    type="button"
                    className="fc-btn fc-btn--sm"
                    onClick={async () => {
                      if (!api) return
                      const s = await api.createTerminal()
                      setTerminals((prev) => [...prev, s])
                      setActiveTermId(s.id)
                    }}
                  >
                    + Session
                  </button>
                  {activeTerminal?.running && (
                    <button
                      type="button"
                      className="fc-btn fc-btn--sm fc-btn--danger"
                      onClick={() => activeTerminal && void api?.killTerminal(activeTerminal.id)}
                    >
                      Stop
                    </button>
                  )}
                </>
              )}
              <button type="button" className="fc-btn fc-btn--sm" onClick={() => setBottomCollapsed((c) => !c)}>
                {bottomCollapsed ? "Show" : "Hide"}
              </button>
            </div>
          </div>

          {!bottomCollapsed && bottomTab === "terminal" && (
            <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
              {terminals.length > 1 && (
                <div style={{ display: "flex", gap: 4, padding: "4px 8px", borderBottom: "1px solid var(--border)" }}>
                  {terminals.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      className={`fc-tab ${t.id === activeTerminal?.id ? "fc-tab--active" : ""}`}
                      onClick={() => setActiveTermId(t.id)}
                    >
                      {t.title}
                      <span
                        onClick={async (e) => {
                          e.stopPropagation()
                          if (!api) return
                          const rest = await api.closeTerminal(t.id)
                          setTerminals(rest)
                          if (t.id === activeTermId && rest[0]) setActiveTermId(rest[0].id)
                        }}
                      >
                        ×
                      </span>
                    </button>
                  ))}
                </div>
              )}
              <div
                ref={termScrollRef}
                className="fc-scroll"
                style={{ fontFamily: "'JetBrains Mono', Consolas, monospace", fontSize: 11.8, whiteSpace: "pre-wrap", background: "var(--bg)" }}
              >
                {activeTerminal?.output || "FOXCODE Terminal ready."}
              </div>
              {lastErrorHint && (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "5px 10px",
                    background: "rgba(239, 68, 68, 0.1)",
                    borderTop: "1px solid rgba(239, 68, 68, 0.28)",
                    fontSize: 11.5,
                  }}
                >
                  <span>Fox noticed: {lastErrorHint}</span>
                  <button
                    type="button"
                    className="fc-btn fc-btn--sm"
                    onClick={() => {
                      setShowBuddy(true)
                      void handleSendChat(undefined, `Explain and fix this error: ${lastErrorHint}`)
                    }}
                  >
                    Ask Fox
                  </button>
                </div>
              )}
              <form
                onSubmit={handleTerminalSubmit}
                style={{ display: "flex", gap: 6, padding: "5px 10px", borderTop: "1px solid var(--border)" }}
              >
                <span style={{ alignSelf: "center", color: "var(--fox-soft)", fontFamily: "monospace" }}>$</span>
                <input
                  className="fc-input"
                  style={{ fontFamily: "'JetBrains Mono', Consolas, monospace", padding: "5px 8px" }}
                  placeholder="Enter shell command (e.g. npm run dev, npm test, git status)..."
                  value={termInput}
                  onChange={(e) => setTermInput(e.target.value)}
                />
                <button type="submit" className="fc-btn fc-btn--sm fc-btn--primary" disabled={!termInput.trim()}>
                  Run
                </button>
                <button
                  type="button"
                  className="fc-btn fc-btn--sm"
                  onClick={async () => {
                    if (!api || !activeTerminal) return
                    setTerminals(await api.clearTerminal(activeTerminal.id))
                  }}
                >
                  Clear
                </button>
              </form>
            </div>
          )}

          {!bottomCollapsed && bottomTab === "preview" && (
            <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
              <div style={{ display: "flex", gap: 6, padding: "5px 10px", borderBottom: "1px solid var(--border)" }}>
                <input className="fc-input" value={previewUrl} onChange={(e) => setPreviewUrl(e.target.value)} />
                <button type="button" className="fc-btn fc-btn--sm fc-btn--primary" onClick={() => { setLoadedPreviewUrl(previewUrl); setPreviewKey((k) => k + 1) }}>
                  Refresh
                </button>
                {project?.devCommand && (
                  <button type="button" className="fc-btn fc-btn--sm" onClick={() => void executeTerminalCommand(project.devCommand!)}>
                    <IconPlay size={11} /> Start Server
                  </button>
                )}
                <button type="button" className="fc-btn fc-btn--sm" onClick={() => void api?.openExternal(previewUrl)}>
                  Open External
                </button>
              </div>
              {loadedPreviewUrl ? (
                <iframe
                  key={previewKey}
                  title="FOXCODE Live Preview"
                  src={loadedPreviewUrl}
                  style={{ flex: 1, border: "none", background: "#fff" }}
                />
              ) : (
                <div className="fc-scroll" style={{ color: "var(--text-muted)" }}>
                  Run your dev server or click Start Server — FOXCODE detects localhost URLs automatically for live preview.
                </div>
              )}
            </div>
          )}

          {!bottomCollapsed && bottomTab === "diff" && (
            <div className="fc-scroll" style={{ fontFamily: "'JetBrains Mono', Consolas, monospace", fontSize: 11.8, whiteSpace: "pre-wrap" }}>
              {gitDiff || "No unstaged changes."}
            </div>
          )}

          {!bottomCollapsed && bottomTab === "logs" && (
            <div className="fc-scroll" style={{ fontFamily: "'JetBrains Mono', Consolas, monospace", fontSize: 11.5 }}>
              {logs.length === 0 ? "No activity yet." : logs.map((l, i) => <div key={i}>{l}</div>)}
            </div>
          )}
        </section>
      </div>

      {/* Status Bar */}
      <footer className="fc-statusbar">
        <div className="fc-statusbar__group">
          <span>
            <IconShield size={11} /> {settings.autonomyMode.toUpperCase()}
          </span>
          {gitStatus?.isRepo && <span>branch: {gitStatus.branch}</span>}
          {activeTab && (
            <span>
              Ln {cursorPos.line}, Col {cursorPos.column}
            </span>
          )}
        </div>
        <div className="fc-statusbar__group">
          <span>{activeProvider ? `${activeProvider.name} (${activeProvider.modelId})` : "No AI connected"}</span>
          <span>v{appInfo?.version || "3.0.0"}</span>
        </div>
      </footer>

      {/* First-Launch AI Provider Setup Wizard */}
      <SetupWizard
        open={wizardOpen}
        onClose={() => {
          setWizardOpen(false)
          if (!settings.onboardingCompleted) {
            setSettings((s) => ({ ...s, onboardingCompleted: true }))
            void api?.updateSettings({ onboardingCompleted: true })
          }
        }}
        onConnected={(prov, msg) => {
          setProviders((prev) => [prov, ...prev.filter((p) => p.id !== prov.id)])
          setSettings((s) => ({ ...s, activeProviderId: prov.id, onboardingCompleted: true }))
          setFoxMood("happy")
          setFoxStatus(`Connected to ${prov.name}!`)
          notify(msg)
        }}
      />

      {/* Command Palette */}
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} actions={commandActions} />

      {/* Approval Dialog */}
      {approval && (
        <div className="fc-modal-backdrop" role="dialog" aria-modal="true" aria-label="Action Confirmation">
          <div className="fc-modal" style={{ padding: 20 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <strong>{approval.title}</strong>
              {approval.risk && (
                <span className={`fc-badge ${approval.risk === "high" ? "fc-badge--warn" : "fc-badge--fox"}`}>
                  {approval.risk.toUpperCase()} RISK
                </span>
              )}
            </div>
            <pre
              style={{
                whiteSpace: "pre-wrap",
                fontFamily: "'JetBrains Mono', Consolas, monospace",
                fontSize: 12,
                background: "var(--bg)",
                padding: 10,
                borderRadius: 8,
                border: "1px solid var(--border)",
              }}
            >
              {approval.detail}
            </pre>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 14 }}>
              <button
                type="button"
                className="fc-btn"
                onClick={() => {
                  const rej = approval.onReject
                  setApproval(null)
                  rej?.()
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="fc-btn fc-btn--primary"
                onClick={async () => {
                  const fn = approval.onApprove
                  setApproval(null)
                  await fn()
                }}
              >
                <IconCheck size={13} /> Confirm
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toasts */}
      <div className="fc-toast-stack" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className="fc-toast">
            {t.text}
          </div>
        ))}
      </div>
    </div>
  )
}
