export type AutonomyMode = "manual" | "controlled" | "high"

export type SidebarSection =
  | "workspace"
  | "projects"
  | "agents"
  | "git"
  | "providers"
  | "skills"
  | "settings"

export type BottomTab = "terminal" | "logs" | "diff" | "preview"

export type ProviderKind =
  | "openai"
  | "anthropic"
  | "gemini"
  | "openrouter"
  | "ollama"
  | "lmstudio"
  | "custom"

export interface ProviderProfile {
  id: string
  name: string
  kind: ProviderKind
  baseUrl: string
  apiPath?: string
  modelId: string
  authScheme: "bearer" | "x-api-key" | "query-key" | "none"
  hasKey: boolean
  keyPreview?: string
  customHeaders?: Record<string, string>
  isDefault?: boolean
  status?: "unknown" | "healthy" | "error"
  lastError?: string
}

export interface FileTreeNode {
  name: string
  path: string
  relativePath: string
  type: "file" | "dir"
  size?: number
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

export interface TerminalResult {
  id: string
  command: string
  cwd: string
  stdout: string
  stderr: string
  exitCode: number | null
  durationMs: number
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

export interface FoxCodeSettings {
  autonomyMode: AutonomyMode
  theme: "dark" | "light"
  onboardingCompleted: boolean
  activeProviderId: string | null
  activeAgentRole: string
  permissions: {
    filesystemRead: boolean
    filesystemWrite: boolean
    filesystemDelete: boolean
    terminal: boolean
    gitWrite: boolean
    network: boolean
    deploy: boolean
  }
}

export interface ChatMessage {
  id: string
  role: "user" | "assistant" | "system" | "tool"
  content: string
  timestamp: string
  toolName?: string
  toolArgs?: Record<string, unknown>
  status?: "pending" | "approved" | "rejected" | "done" | "error"
  diff?: { path: string; before: string; after: string }
}

export interface FoxCodeBridge {
  // Environment info
  getAppInfo: () => Promise<{
    version: string
    platform: string
    userDataPath: string
    safeStorageAvailable: boolean
  }>

  // Project & Filesystem
  openProject: () => Promise<{ canceled: boolean; project: ProjectSummary | null; tree: FileTreeNode[] }>
  getActiveProject: () => Promise<{ project: ProjectSummary | null; tree: FileTreeNode[]; recentProjects: string[] }>
  loadProjectPath: (dirPath: string) => Promise<{ project: ProjectSummary | null; tree: FileTreeNode[] }>
  readFile: (relPath: string) => Promise<{ content: string; path: string; size: number }>
  writeFile: (relPath: string, content: string) => Promise<{ ok: boolean; backupPath?: string }>
  createFile: (relPath: string, content: string) => Promise<{ ok: boolean }>
  deleteFile: (relPath: string) => Promise<{ ok: boolean; backupPath?: string }>
  searchFiles: (query: string) => Promise<Array<{ path: string; line: number; text: string }>>

  // Terminal
  runCommand: (command: string) => Promise<TerminalResult>
  killCommand: () => Promise<{ ok: boolean }>
  onTerminalChunk: (cb: (chunk: { stream: "stdout" | "stderr"; text: string }) => void) => () => void

  // Git
  gitStatus: () => Promise<GitStatusResult>
  gitDiff: (relPath?: string) => Promise<{ diff: string }>
  gitBranches: () => Promise<{ current: string; branches: string[] }>
  gitCommit: (message: string, files?: string[]) => Promise<{ ok: boolean; output: string }>

  // Providers & AI
  getProviders: () => Promise<ProviderProfile[]>
  saveProvider: (
    profile: Omit<ProviderProfile, "id" | "hasKey" | "keyPreview"> & { id?: string; apiKey?: string }
  ) => Promise<ProviderProfile>
  removeProvider: (id: string) => Promise<{ ok: boolean }>
  testProvider: (id: string) => Promise<{ ok: boolean; message: string; models?: string[] }>
  detectLocalModels: () => Promise<{
    ollama: { running: boolean; models: string[] }
    lmstudio: { running: boolean; models: string[] }
  }>
  sendAiChat: (payload: {
    providerId: string
    messages: Array<{ role: "system" | "user" | "assistant"; content: string }>
  }) => Promise<{ ok: boolean; reply: string; model?: string; usage?: { prompt_tokens?: number; completion_tokens?: number }; error?: string }>

  // Skills, MCP, Memory, Settings
  getState: () => Promise<{
    settings: FoxCodeSettings
    skills: SkillItem[]
    mcpServers: McpServerItem[]
    memories: MemoryItem[]
  }>
  updateSettings: (patch: Partial<FoxCodeSettings>) => Promise<FoxCodeSettings>
  saveSkill: (skill: SkillItem) => Promise<SkillItem[]>
  deleteSkill: (id: string) => Promise<SkillItem[]>
  saveMcpServer: (server: McpServerItem) => Promise<McpServerItem[]>
  deleteMcpServer: (id: string) => Promise<McpServerItem[]>
  saveMemory: (memory: MemoryItem) => Promise<MemoryItem[]>
  deleteMemory: (id: string) => Promise<MemoryItem[]>
  openExternal: (url: string) => Promise<{ ok: boolean }>
}

declare global {
  interface Window {
    foxcode?: FoxCodeBridge
  }
}
