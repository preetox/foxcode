export type AutonomyMode = "manual" | "controlled" | "high"

export type SidebarSection =
  | "agent"
  | "workspace"
  | "manager"
  | "projects"
  | "git"
  | "settings"

export type AgentPhase =
  | "UNDERSTAND"
  | "PLAN"
  | "INSPECT"
  | "EXECUTE"
  | "OBSERVE"
  | "VERIFY"
  | "FIX"
  | "COMPLETE"

export interface AgentTaskRecord {
  id: string
  prompt: string
  agentRole: string
  agentId: string
  commandMode: string | null
  projectRoot: string | null
  checkpointId: string
  status: "running" | "awaiting_approval" | "completed" | "failed" | "cancelled"
  phase: AgentPhase
  modifiedFiles: string[]
  timeline: Array<{ phase: string; message: string; at: string }>
  summary: string
  error: string | null
  pendingApproval?: { id: string; title: string; detail: string; risk: "low" | "medium" | "high" } | null
  createdAt: string
  updatedAt: string
}

export interface CheckpointChange {
  path: string
  diff: string
  beforeExisted: boolean
  afterHash: string
  status: "applied" | "accepted" | "rejected"
  updatedAt: string
}

export interface CheckpointRecord {
  id: string
  label: string
  taskId: string | null
  createdAt: string
  fileCount: number
  changes: CheckpointChange[]
}

export interface BrainStats {
  totalFiles: number
  symbolsCount: number
  importsCount: number
  updatedAt: string | null
}

export interface BrainSearchHit {
  path: string
  score: number
  symbols: string[]
  imports: string[]
  lines: number
}

export interface OrchestratorAgentState {
  id: string
  name: string
  description: string
  status: "idle" | "running" | "completed" | "error"
  assignedTask: string | null
  lastOutput: string
  lastError: string | null
  updatedAt: string | null
}

export interface OrchestratorSnapshot {
  agents: OrchestratorAgentState[]
  locks: Array<{ path: string; owner: string }>
  activeCount: number
  queuedCount: number
}

export interface SlashCommandDef {
  command: string
  description: string
}

export type BottomTab = "terminal" | "preview" | "diff" | "logs"

export type FoxMood = "idle" | "thinking" | "working" | "happy" | "error" | "nudge"

export type ProviderKind =
  | "openai"
  | "anthropic"
  | "gemini"
  | "openrouter"
  | "groq"
  | "deepseek"
  | "ollama"
  | "lmstudio"
  | "openai_compatible"

export interface ProviderProfile {
  id: string
  name: string
  kind: ProviderKind
  baseUrl: string
  modelId: string
  authScheme: "bearer" | "x-api-key" | "query-key" | "none"
  hasKey: boolean
  keyPreview?: string
  availableModels?: string[]
  isDefault?: boolean
  status?: "unknown" | "healthy" | "error"
  lastError?: string
  updatedAt?: string
}

export interface FileTreeNode {
  name: string
  path: string
  relativePath: string
  type: "file" | "dir"
  size?: number
  sensitive?: boolean
  children?: FileTreeNode[]
}

export interface ProjectSummary {
  path: string
  name: string
  framework: string
  fileCount: number
  hasGit: boolean
  packageManager?: string
  dependencies?: string[]
  scripts?: Record<string, string>
  devCommand?: string | null
}

export interface ProjectTemplate {
  id: string
  label: string
  description: string
}

export interface TerminalSession {
  id: string
  title: string
  cwd: string
  running: boolean
  output: string
  lastExitCode: number | null
  detectedUrl: string | null
  history: string[]
}

export interface TerminalRunResult {
  sessionId: string
  command: string
  cwd: string
  stdout: string
  stderr: string
  exitCode: number | null
  durationMs: number
  errorHint: string | null
  risk: { risk: "low" | "medium" | "high"; reason: string }
}

export interface GitStatusResult {
  isRepo: boolean
  branch: string
  ahead: number
  behind: number
  files: Array<{
    path: string
    indexStatus: string
    workTreeStatus: string
  }>
  error?: string
}

export interface GitCommitEntry {
  hash: string
  subject: string
  author: string
  relative: string
}

export interface GitHubAccount {
  login: string
  name: string
  avatarUrl: string
  htmlUrl: string
}

export interface GitHubRepo {
  id: number
  name: string
  fullName: string
  description: string
  private: boolean
  cloneUrl: string
  htmlUrl: string
  defaultBranch: string
  updatedAt: string
}

export interface SkillItem {
  id: string
  name: string
  description: string
  scope: "user" | "project"
  enabled: boolean
  instructions: string
}

export interface McpServerItem {
  id: string
  name: string
  transport: "stdio" | "http"
  commandOrUrl: string
  enabled: boolean
  trusted: boolean
  status: "disconnected" | "configured"
}

export interface MemoryItem {
  id: string
  title: string
  content: string
  scope: "project" | "global"
  updatedAt: string
}

export interface BackupEntry {
  id: string
  file: string
  createdAt: string
  size: number
  path: string
}

export interface TaskHistoryEntry {
  id: string
  prompt: string
  model: string
  createdAt: string
}

export interface FoxCodeSettings {
  autonomyMode: AutonomyMode
  theme: "dark" | "light"
  onboardingCompleted: boolean
  activeProviderId: string | null
  activeAgentRole: string
  autosaveEnabled: boolean
  autosaveDelayMs: number
  fontSize: number
  permissions: {
    filesystemRead: boolean
    filesystemWrite: boolean
    filesystemDelete: boolean
    terminal: boolean
    gitWrite: boolean
    network: boolean
    deploy: boolean
    sensitiveFiles: boolean
  }
}

export interface ToolCallItem {
  id: string
  name: string
  args: Record<string, unknown>
}

export interface ChatMessage {
  id: string
  role: "user" | "assistant" | "system" | "tool"
  content: string
  timestamp: string
  toolCalls?: ToolCallItem[]
  status?: "ok" | "error" | "running"
}

export interface UpdateCheckResult {
  ok: boolean
  updateAvailable: boolean
  currentVersion: string
  latestVersion?: string
  releaseUrl?: string
  releaseNotes?: string
  error?: string
}

export interface FoxCodeBridge {
  getAppInfo: () => Promise<{
    version: string
    platform: string
    userDataPath: string
    safeStorageAvailable: boolean
    isPackaged: boolean
  }>
  checkForUpdates: () => Promise<UpdateCheckResult>
  openExternal: (url: string) => Promise<{ ok: boolean }>

  getState: () => Promise<{
    settings: FoxCodeSettings
    skills: SkillItem[]
    mcpServers: McpServerItem[]
    memories: MemoryItem[]
    openTabs: string[]
    activeTab: string | null
    taskHistory: TaskHistoryEntry[]
    githubAccount: GitHubAccount | null
  }>
  updateSettings: (patch: Partial<FoxCodeSettings>) => Promise<FoxCodeSettings>
  saveTabs: (openTabs: string[], activeTab: string | null) => Promise<{ ok: boolean }>
  exportSettings: () => Promise<Record<string, unknown>>
  importSettings: (payload: Record<string, unknown>) => Promise<FoxCodeSettings>

  openProject: () => Promise<{ canceled: boolean; project: ProjectSummary | null; tree: FileTreeNode[] }>
  getActiveProject: () => Promise<{ project: ProjectSummary | null; tree: FileTreeNode[]; recentProjects: string[] }>
  loadProjectPath: (dirPath: string) => Promise<{ project: ProjectSummary | null; tree: FileTreeNode[] }>
  listTemplates: () => Promise<ProjectTemplate[]>
  createFromTemplate: (payload: { templateId: string; folderName: string }) => Promise<{
    canceled: boolean
    project?: ProjectSummary | null
    tree?: FileTreeNode[]
  }>
  readFile: (relPath: string) => Promise<{ path: string; content: string; size: number }>
  writeFile: (relPath: string, content: string, createBackup?: boolean) => Promise<{
    ok: boolean
    path: string
    backupPath: string | null
    savedAt: string
  }>
  createFile: (relPath: string, content?: string) => Promise<{ ok: boolean; path: string }>
  deleteFile: (relPath: string) => Promise<{ ok: boolean; backupPath: string | null }>
  searchFiles: (query: string) => Promise<Array<{ path: string; line: number; text: string }>>
  listBackups: () => Promise<BackupEntry[]>
  restoreBackup: (backupId: string, targetRelPath: string) => Promise<{ ok: boolean; content: string }>

  listTerminals: () => Promise<TerminalSession[]>
  createTerminal: (title?: string) => Promise<TerminalSession>
  closeTerminal: (id: string) => Promise<TerminalSession[]>
  clearTerminal: (id: string) => Promise<TerminalSession[]>
  killTerminal: (id: string) => Promise<{ ok: boolean }>
  classifyCommand: (command: string) => Promise<{ risk: "low" | "medium" | "high"; reason: string }>
  explainError: (text: string) => Promise<{ hint: string | null }>
  runCommand: (sessionId: string, command: string) => Promise<TerminalRunResult>
  onTerminalChunk: (cb: (chunk: { sessionId: string; stream: "stdout" | "stderr"; text: string }) => void) => () => void
  onServerDetected: (cb: (payload: { sessionId: string; url: string }) => void) => () => void

  gitStatus: () => Promise<GitStatusResult>
  gitDiff: (relPath?: string, staged?: boolean) => Promise<{ diff: string }>
  gitBranches: () => Promise<{ current: string; branches: string[] }>
  gitLog: () => Promise<GitCommitEntry[]>
  gitInit: () => Promise<{ ok: boolean; stdout: string; stderr: string }>
  gitCheckout: (branch: string, createNew?: boolean) => Promise<{ ok: boolean; stdout: string; stderr: string }>
  gitCommit: (message: string, files?: string[]) => Promise<{ ok: boolean; output: string }>
  gitPull: () => Promise<{ ok: boolean; stdout: string; stderr: string }>
  gitPush: () => Promise<{ ok: boolean; stdout: string; stderr: string }>
  connectGitHub: (token: string) => Promise<{ ok: boolean; account?: GitHubAccount; error?: string }>
  disconnectGitHub: () => Promise<{ ok: boolean }>
  listGitHubRepos: () => Promise<{ ok: boolean; repos: GitHubRepo[]; error?: string }>
  cloneGitHubRepo: (cloneUrl: string) => Promise<{
    canceled: boolean
    ok?: boolean
    project?: ProjectSummary | null
    tree?: FileTreeNode[]
    error?: string
  }>

  getProviders: () => Promise<ProviderProfile[]>
  detectProviderMeta: (baseUrl: string, apiKey: string) => Promise<{
    kind: ProviderKind
    label: string
    defaultBaseUrl: string
    authScheme: ProviderProfile["authScheme"]
  }>
  detectLocalModels: () => Promise<{
    ollama: { running: boolean; models: string[] }
    lmstudio: { running: boolean; models: string[] }
  }>
  validateAndSaveProvider: (input: { baseUrl?: string; apiKey?: string; customName?: string }) => Promise<{
    ok: boolean
    message?: string
    error?: string
    provider?: ProviderProfile
  }>
  removeProvider: (id: string) => Promise<ProviderProfile[]>
  testProvider: (id: string) => Promise<{ ok: boolean; message: string }>
  sendAiChat: (payload: {
    providerId: string
    enableTools?: boolean
    messages: Array<{ role: "system" | "user" | "assistant"; content: string }>
  }) => Promise<{
    ok: boolean
    reply: string
    toolCalls?: ToolCallItem[]
    model?: string
    error?: string
  }>

  saveSkill: (skill: SkillItem) => Promise<SkillItem[]>
  deleteSkill: (id: string) => Promise<SkillItem[]>
  saveMcpServer: (srv: McpServerItem) => Promise<McpServerItem[]>
  deleteMcpServer: (id: string) => Promise<McpServerItem[]>
  connectMcpServer: (id: string) => Promise<{ ok: boolean; tools?: Array<{ name: string; description?: string }>; error?: string }>
  disconnectMcpServer: (id: string) => Promise<{ ok: boolean }>
  mcpStatus: () => Promise<Array<{ id: string; connected: boolean; tools: Array<{ name: string; description?: string }>; logs: string[] }>>
  onMcpLog: (cb: (payload: { serverId: string; line: string }) => void) => () => void
  saveMemory: (mem: MemoryItem) => Promise<MemoryItem[]>
  deleteMemory: (id: string) => Promise<MemoryItem[]>

  // v3 Autonomous Agent Engine, Project Brain, Checkpoints, Orchestrator, Commands, Browser
  brainIndex: () => Promise<BrainStats & { indexedFiles: number; skippedUnchanged: number; summary: string }>
  brainStats: () => Promise<BrainStats>
  brainSearch: (query: string) => Promise<BrainSearchHit[]>
  brainSymbols: (query: string) => Promise<Array<{ path: string; symbol: string }>>
  brainSummary: () => Promise<{ summary: string }>

  listCheckpoints: () => Promise<CheckpointRecord[]>
  rewindCheckpoint: (checkpointId: string) => Promise<{ ok: boolean; restored: string[]; deleted: string[]; label: string }>
  reviewCheckpointChange: (checkpointId: string, relPath: string, decision: "accept" | "reject") => Promise<{ ok: boolean; change: CheckpointChange }>

  listAgentTasks: () => Promise<AgentTaskRecord[]>
  startAgentTask: (payload: { prompt: string; agentId?: string; commandMode?: string | null }) => Promise<{ ok: boolean; task?: AgentTaskRecord; reply?: string; error?: string }>
  resumeAgentTask: (taskId: string) => Promise<{ ok: boolean; task?: AgentTaskRecord; reply?: string; error?: string }>
  cancelAgentTask: (taskId: string) => Promise<{ ok: boolean; task?: AgentTaskRecord }>
  resolveAgentApproval: (approvalId: string, approved: boolean) => Promise<{ ok: boolean }>
  onAgentEvent: (cb: (ev: { type: string; task?: AgentTaskRecord; delta?: string; tool?: string; ok?: boolean; approvalId?: string; title?: string; detail?: string; risk?: "low" | "medium" | "high" }) => void) => () => void

  orchestratorStatus: () => Promise<OrchestratorSnapshot>
  dispatchParallelAgents: (jobs: Array<{ agentId: string; prompt: string }>) => Promise<{ ok: boolean; results?: unknown[]; error?: string }>
  onOrchestratorEvent: (cb: (snap: OrchestratorSnapshot) => void) => () => void

  listCommands: () => Promise<SlashCommandDef[]>
  runSlashCommand: (command: string, args?: string) => Promise<{ ok: boolean; kind: string; message: string; task?: AgentTaskRecord }>

  browserStatus: () => Promise<{ available: boolean; reason?: string }>
  browserNavigate: (url: string) => Promise<{ ok: boolean; url: string; title: string; consoleLogs: string[]; networkErrors: string[] }>
  browserClick: (selector: string) => Promise<{ ok: boolean }>
  browserType: (selector: string, text: string) => Promise<{ ok: boolean }>
  browserSnapshot: () => Promise<{ ok: boolean; url: string; text: string; screenshotBase64: string; consoleLogs: string[]; networkErrors: string[] }>
  browserClose: () => Promise<{ ok: boolean }>
  gitConflicts: () => Promise<string[]>
}

declare global {
  interface Window {
    foxcode?: FoxCodeBridge
  }
}
