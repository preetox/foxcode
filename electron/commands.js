const SLASH_COMMANDS = [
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
]

function parseSlashCommand(input) {
  const trimmed = String(input || "").trim()
  if (!trimmed.startsWith("/")) return null
  const [cmd, ...rest] = trimmed.split(/\s+/)
  return { command: cmd.toLowerCase(), args: rest.join(" ").trim() }
}

async function executeSlashCommand({
  command,
  args,
  projectRoot,
  projectBrain,
  checkpoints,
  terminal,
  git,
  orchestrator,
  provider,
  apiKey,
}) {
  if (command === "/undo") {
    const list = checkpoints.listCheckpoints(projectRoot)
    if (list.length === 0) return { ok: false, kind: "instant", message: "No checkpoints available to rewind." }
    const res = checkpoints.rewindCheckpoint(list[0].id, projectRoot)
    return {
      ok: true,
      kind: "instant",
      message: `Rewound to "${res.label}" (restored ${res.restored.length} file(s), removed ${res.deleted.length} created file(s)).`,
    }
  }

  if (command === "/compact") {
    const stats = projectBrain.indexProject(projectRoot)
    return {
      ok: true,
      kind: "instant",
      message: `Project Brain refreshed: ${stats.totalFiles} files indexed (${stats.skippedUnchanged} cached), ${stats.symbolsCount} symbols.\n\n${stats.summary}`,
    }
  }

  if (command === "/test") {
    const res = await terminal.runCommand(null, "npm test")
    return {
      ok: res.exitCode === 0,
      kind: "terminal",
      message: `Test command exited with code ${res.exitCode}.\n${(res.stdout || res.stderr).slice(0, 2500)}`,
      result: res,
    }
  }

  if (command === "/deploy") {
    const res = await terminal.runCommand(null, "git status --short")
    return {
      ok: true,
      kind: "instant",
      message: `Pre-deploy check complete.\nWorking tree:\n${res.stdout || "Clean"}\n\nTo publish, run build + approve push/deploy explicitly in Git & GitHub or Terminal.`,
    }
  }

  const agentMap = {
    "/plan": { agentId: "research", mode: "plan", prefix: "Inspect the codebase and produce a concise, step-by-step plan (do not edit files yet) for:" },
    "/code": { agentId: "coding", mode: "code", prefix: "Implement cleanly across the required files and verify the build:" },
    "/fix": { agentId: "debugging", mode: "fix", prefix: "Diagnose and fix this issue, then verify with build/tests:" },
    "/debug": { agentId: "debugging", mode: "debug", prefix: "Analyze the root cause and inspect relevant logs/files for:" },
    "/review": { agentId: "security", mode: "review", prefix: "Inspect `git_diff` and review the changes for bugs, edge cases, and regressions." },
    "/explain": { agentId: "research", mode: "explain", prefix: "Explain clearly how this works:" },
    "/refactor": { agentId: "coding", mode: "refactor", prefix: "Refactor safely with minimal diffs and verify behavior:" },
    "/audit": { agentId: "security", mode: "audit", prefix: "Audit this project for security risks, secret exposure, unsafe IPC/FS/shell usage, and dependency issues." },
  }

  const mapped = agentMap[command]
  if (!mapped) return { ok: false, kind: "instant", message: `Unknown command "${command}".` }

  if (!provider) {
    return { ok: false, kind: "instant", message: "Connect an AI provider first to run this command." }
  }

  const prompt = `${mapped.prefix} ${args}`.trim()
  const run = await orchestrator.dispatch({
    agentId: mapped.agentId,
    commandMode: mapped.mode,
    prompt,
    projectRoot,
    provider,
    apiKey,
  })
  return { ok: run.ok, kind: "agent", message: run.reply || run.error || "Done.", task: run.task }
}

module.exports = { SLASH_COMMANDS, parseSlashCommand, executeSlashCommand }
