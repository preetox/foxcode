const fs = require("fs")
const path = require("path")
const { resolveSafeProjectPath, isSensitiveFile, classifyCommand, redactSecrets } = require("./security")
const { sendChat, getCapabilities } = require("./ai-providers")

const PHASES = ["UNDERSTAND", "PLAN", "INSPECT", "EXECUTE", "OBSERVE", "VERIFY", "FIX", "COMPLETE"]

const TOOL_DEFINITIONS = [
  {
    name: "query_project_brain",
    description: "Find the most relevant files, symbols, and architecture summary in the project.",
    parameters: { type: "object", properties: { query: { type: "string" } }, required: ["query"] },
  },
  {
    name: "read_file",
    description: "Read a UTF-8 file relative to the project root.",
    parameters: { type: "object", properties: { path: { type: "string" } }, required: ["path"] },
  },
  {
    name: "patch_file",
    description: "Replace an exact target snippet inside an existing file with replacement text (preferred for minimal safe edits).",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string" },
        target: { type: "string" },
        replacement: { type: "string" },
      },
      required: ["path", "target", "replacement"],
    },
  },
  {
    name: "write_file",
    description: "Create or overwrite a file relative to the project root (checkpoint & conflict guard apply automatically).",
    parameters: {
      type: "object",
      properties: { path: { type: "string" }, content: { type: "string" } },
      required: ["path", "content"],
    },
  },
  {
    name: "delete_file",
    description: "Delete a file relative to the project root (always creates checkpoint first and requires approval).",
    parameters: { type: "object", properties: { path: { type: "string" } }, required: ["path"] },
  },
  {
    name: "move_file",
    description: "Move or rename a file within the project root.",
    parameters: {
      type: "object",
      properties: { from: { type: "string" }, to: { type: "string" } },
      required: ["from", "to"],
    },
  },
  {
    name: "search_files",
    description: "Search plain text across the workspace.",
    parameters: { type: "object", properties: { query: { type: "string" } }, required: ["query"] },
  },
  {
    name: "run_command",
    description: "Run a shell command in the workspace (build, test, lint, install).",
    parameters: { type: "object", properties: { command: { type: "string" } }, required: ["command"] },
  },
  {
    name: "git_status",
    description: "Inspect Git branch and modified files.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "git_diff",
    description: "Inspect unstaged Git diff.",
    parameters: { type: "object", properties: { path: { type: "string" } } },
  },
]

function compactConversation(messages, maxChars = 28000) {
  let total = messages.reduce((sum, m) => sum + String(m.content || "").length, 0)
  if (total <= maxChars || messages.length <= 4) return messages
  const head = messages.slice(0, 2)
  const tail = messages.slice(-6)
  const middle = messages.slice(2, -6).map((m) => {
    const text = String(m.content || "")
    if (text.length <= 320) return m
    return { ...m, content: `${text.slice(0, 280)}\n...[compacted ${text.length - 280} chars]` }
  })
  return [...head, ...middle, ...tail]
}

function createAgentEngine({
  storeDir,
  storage,
  projectBrain,
  checkpoints,
  terminal,
  git,
  mcpClient,
  searchFiles,
  fileLocks,
  onEvent,
}) {
  const tasksPath = path.join(storeDir, "agent-tasks.json")
  const activeControllers = new Map()
  const pendingApprovals = new Map()
  const readHashes = new Map() // taskId -> Map<relPath, sha256>

  function loadTasks() {
    try {
      return JSON.parse(fs.readFileSync(tasksPath, "utf8"))
    } catch {
      return []
    }
  }

  function saveTasks(list) {
    fs.mkdirSync(storeDir, { recursive: true })
    const tmp = `${tasksPath}.tmp`
    fs.writeFileSync(tmp, JSON.stringify(list.slice(0, 60), null, 2), "utf8")
    fs.renameSync(tmp, tasksPath)
  }

  function updateTask(taskId, mutator) {
    const list = loadTasks()
    const idx = list.findIndex((t) => t.id === taskId)
    if (idx < 0) return null
    mutator(list[idx])
    list[idx].updatedAt = new Date().toISOString()
    saveTasks(list)
    onEvent?.({ type: "task:update", task: list[idx] })
    return list[idx]
  }

  function emit(type, payload) {
    onEvent?.({ type, ...payload, at: new Date().toISOString() })
  }

  function getActiveTaskHashes(taskId) {
    if (!readHashes.has(taskId)) readHashes.set(taskId, new Map())
    return readHashes.get(taskId)
  }

  function requestApproval(taskId, { title, detail, risk }) {
    const approvalId = `apr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
    updateTask(taskId, (t) => {
      t.status = "awaiting_approval"
      t.pendingApproval = { id: approvalId, title, detail, risk }
    })
    emit("approval:request", { taskId, approvalId, title, detail, risk })
    return new Promise((resolve) => {
      pendingApprovals.set(approvalId, (approved) => {
        pendingApprovals.delete(approvalId)
        updateTask(taskId, (t) => {
          t.status = "running"
          t.pendingApproval = null
        })
        resolve(approved)
      })
    })
  }

  function resolveApproval(approvalId, approved) {
    const resolver = pendingApprovals.get(approvalId)
    if (!resolver) return { ok: false, error: "Approval request expired or not found." }
    resolver(Boolean(approved))
    return { ok: true }
  }

  function cancelTask(taskId) {
    const ctrl = activeControllers.get(taskId)
    if (ctrl) {
      ctrl.abort()
      activeControllers.delete(taskId)
    }
    for (const [aid, resolve] of pendingApprovals.entries()) {
      resolve(false)
      pendingApprovals.delete(aid)
    }
    const updated = updateTask(taskId, (t) => {
      if (t.status === "running" || t.status === "awaiting_approval") {
        t.status = "cancelled"
        t.timeline.push({ phase: t.phase, message: "Task cancelled by user.", at: new Date().toISOString() })
      }
    })
    return { ok: Boolean(updated), task: updated }
  }

  async function runHook(hookName, context) {
    const hooks = storage.getState().settings?.hooks || {}
    const cmd = hooks[hookName]
    if (!cmd || !context.projectRoot) return
    try {
      await terminal.runCommand(null, cmd)
    } catch {}
  }

  async function executeTool({ taskId, checkpointId, projectRoot, settings, agentId, toolName, args }) {
    const perms = settings.permissions || {}
    const mode = settings.autonomyMode || "controlled"

    const checkWritePermission = async (rel, desc, risk = "medium") => {
      if (isSensitiveFile(rel) && !perms.sensitiveFiles) {
        throw new Error(`Blocked access to sensitive file "${rel}".`)
      }
      if (!perms.filesystemWrite) {
        throw new Error("Filesystem write permission is disabled in Settings.")
      }
      if (mode === "manual" || risk === "high") {
        const ok = await requestApproval(taskId, { title: desc, detail: `File: ${rel}`, risk })
        if (!ok) throw new Error(`User declined ${desc}.`)
      }
    }

    if (toolName === "query_project_brain") {
      projectBrain.indexProject(projectRoot)
      const bundle = projectBrain.buildContextBundle(projectRoot, String(args.query || ""), 6000)
      const summary = projectBrain.buildArchitectureSummary(projectRoot)
      return `${summary}\n\n${bundle.contextText}`
    }

    if (toolName === "read_file") {
      const { resolvedTarget, relativePath } = resolveSafeProjectPath(projectRoot, args.path)
      if (isSensitiveFile(relativePath) && !perms.sensitiveFiles) {
        throw new Error(`Blocked read of sensitive file "${relativePath}".`)
      }
      const content = fs.readFileSync(resolvedTarget, "utf8")
      getActiveTaskHashes(taskId).set(relativePath, checkpoints.sha256(content))
      return content.slice(0, 14000)
    }

    if (toolName === "search_files") {
      const hits = searchFiles(projectRoot, String(args.query || ""))
      return hits.map((h) => `${h.path}:${h.line} ${h.text}`).join("\n") || "No matches found."
    }

    if (toolName === "git_status") {
      return JSON.stringify(await git.getStatus(projectRoot))
    }

    if (toolName === "git_diff") {
      return (await git.getDiff(projectRoot, args.path)).diff.slice(0, 8000)
    }

    if (toolName === "patch_file" || toolName === "write_file") {
      const { resolvedTarget, relativePath } = resolveSafeProjectPath(projectRoot, args.path)
      await checkWritePermission(relativePath, `${toolName}: ${relativePath}`, "medium")

      // Prevent concurrent multi-agent write collisions
      if (fileLocks && !fileLocks.acquire(relativePath, agentId || taskId)) {
        const owner = fileLocks.ownerOf(relativePath)
        throw new Error(`File "${relativePath}" is currently locked by agent "${owner}". Coordinate or wait before editing.`)
      }
      try {
        // Conflict detection if file was previously read by this task
        const expectedHash = getActiveTaskHashes(taskId).get(relativePath)
        if (expectedHash) {
          const conflict = checkpoints.checkConflict(projectRoot, relativePath, expectedHash)
          if (conflict.conflict) {
            throw new Error(`Conflict detected on "${relativePath}": ${conflict.reason}`)
          }
        }

        const existed = fs.existsSync(resolvedTarget)
        const beforeContent = existed ? fs.readFileSync(resolvedTarget, "utf8") : null
        let afterContent = String(args.content ?? "")

        if (toolName === "patch_file") {
          if (!existed) throw new Error(`Cannot patch missing file "${relativePath}".`)
          const target = String(args.target || "")
          if (!target || !beforeContent.includes(target)) {
            throw new Error(`Target snippet not found inside "${relativePath}". Read the file again first.`)
          }
          afterContent = beforeContent.replace(target, String(args.replacement ?? ""))
        }

        await runHook("beforeEdit", { projectRoot, file: relativePath })
        fs.mkdirSync(path.dirname(resolvedTarget), { recursive: true })
        fs.writeFileSync(resolvedTarget, afterContent, "utf8")
        getActiveTaskHashes(taskId).set(relativePath, checkpoints.sha256(afterContent))

        const change = checkpoints.recordFileChange({
          checkpointId,
          projectRoot,
          relPath: relativePath,
          beforeContent,
          afterContent,
          status: "applied",
        })
        updateTask(taskId, (t) => {
          if (!t.modifiedFiles.includes(relativePath)) t.modifiedFiles.push(relativePath)
        })
        await runHook("afterEdit", { projectRoot, file: relativePath })
        emit("file:changed", { taskId, checkpointId, change })
        return `Updated ${relativePath} cleanly.\n${change.diff.slice(0, 1200)}`
      } finally {
        fileLocks?.release(relativePath, agentId || taskId)
      }
    }

    if (toolName === "delete_file") {
      const { resolvedTarget, relativePath } = resolveSafeProjectPath(projectRoot, args.path)
      await checkWritePermission(relativePath, `Delete file: ${relativePath}`, "high")
      if (!fs.existsSync(resolvedTarget)) throw new Error(`File "${relativePath}" does not exist.`)
      const before = fs.readFileSync(resolvedTarget, "utf8")
      checkpoints.recordFileChange({ checkpointId, projectRoot, relPath: relativePath, beforeContent: before, afterContent: "", status: "applied" })
      fs.unlinkSync(resolvedTarget)
      return `Deleted ${relativePath} (recoverable via checkpoint ${checkpointId}).`
    }

    if (toolName === "move_file") {
      const src = resolveSafeProjectPath(projectRoot, args.from)
      const dst = resolveSafeProjectPath(projectRoot, args.to)
      await checkWritePermission(dst.relativePath, `Move ${src.relativePath} → ${dst.relativePath}`, "medium")
      fs.mkdirSync(path.dirname(dst.resolvedTarget), { recursive: true })
      fs.renameSync(src.resolvedTarget, dst.resolvedTarget)
      return `Moved ${src.relativePath} to ${dst.relativePath}.`
    }

    if (toolName === "run_command") {
      if (!perms.terminal) throw new Error("Terminal execution permission is disabled in Settings.")
      const cmd = String(args.command || "").trim()
      const risk = classifyCommand(cmd)
      if (risk.risk === "high" || (mode === "manual" && risk.risk !== "low")) {
        const ok = await requestApproval(taskId, {
          title: risk.risk === "high" ? "High-Risk Command Approval" : "Approve Terminal Command",
          detail: `${cmd}\n\nReason: ${risk.reason}`,
          risk: risk.risk,
        })
        if (!ok) throw new Error(`User declined command: ${cmd}`)
      }
      await runHook("beforeCommand", { projectRoot, command: cmd })
      const res = await terminal.runCommand(null, cmd)
      const out = redactSecrets(`Exit ${res.exitCode}\nSTDOUT:\n${res.stdout.slice(0, 4500)}\nSTDERR:\n${res.stderr.slice(0, 2500)}`)
      if (res.exitCode !== 0) {
        updateTask(taskId, (t) => {
          t.lastError = res.errorHint || res.stderr.slice(0, 240)
        })
        await runHook("onError", { projectRoot, error: out })
      }
      return out
    }

    // Dynamic MCP tool dispatch (only if server is trusted & tool enabled)
    if (mcpClient && toolName.startsWith("mcp__")) {
      const [, serverId, ...rest] = toolName.split("__")
      const actualTool = rest.join("__")
      return JSON.stringify(await mcpClient.callTool(serverId, actualTool, args))
    }

    throw new Error(`Unknown tool: ${toolName}`)
  }

  async function startTask({
    prompt,
    projectRoot,
    provider,
    apiKey,
    agentRole = "Coding Agent",
    agentId = "coding",
    commandMode = null,
    existingTaskId = null,
    maxSteps = 8,
  }) {
    const s = storage.getState()
    const skillsText = (s.skills || [])
      .filter((sk) => sk.enabled)
      .map((sk) => `- ${sk.name}: ${sk.instructions}`)
      .join("\n")

    const taskId = existingTaskId || `task_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
    const checkpoint = checkpoints.createCheckpoint({
      projectRoot,
      taskId,
      label: `${agentRole}: ${String(prompt || "").slice(0, 48)}`,
    })

    let task
    if (existingTaskId) {
      task = updateTask(existingTaskId, (t) => {
        t.status = "running"
        t.phase = "UNDERSTAND"
      })
    } else {
      task = {
        id: taskId,
        prompt,
        agentRole,
        agentId,
        commandMode,
        projectRoot,
        checkpointId: checkpoint.id,
        status: "running",
        phase: "UNDERSTAND",
        plan: [],
        modifiedFiles: [],
        timeline: [{ phase: "UNDERSTAND", message: "Indexing project and gathering context...", at: new Date().toISOString() }],
        conversation: [],
        summary: "",
        error: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }
      const list = loadTasks()
      list.unshift(task)
      saveTasks(list)
      emit("task:update", { task })
    }

    const controller = new AbortController()
    activeControllers.set(taskId, controller)

    try {
      // Phase 1: UNDERSTAND (Project Brain incremental index)
      const brainStats = projectRoot ? projectBrain.indexProject(projectRoot) : { summary: "No project folder open." }
      const contextBundle = projectRoot ? projectBrain.buildContextBundle(projectRoot, prompt, 8000) : { contextText: "" }

      updateTask(taskId, (t) => {
        t.phase = "PLAN"
        t.timeline.push({
          phase: "PLAN",
          message: projectRoot
            ? `Indexed ${brainStats.totalFiles} files (${brainStats.skippedUnchanged} cached). Planning task...`
            : "Planning response...",
          at: new Date().toISOString(),
        })
      })

      const caps = getCapabilities(provider.kind, provider.modelId)
      const mcpTools = mcpClient ? mcpClient.getEnabledToolDefinitions() : []
      const allTools = caps.supportsTools ? [...TOOL_DEFINITIONS, ...mcpTools] : []

      const systemPrompt = [
        `You are the ${agentRole} inside FOXCODE.`,
        "Follow the loop: UNDERSTAND -> PLAN -> INSPECT -> EXECUTE -> OBSERVE -> VERIFY -> FIX -> COMPLETE.",
        commandMode ? `Workflow mode: /${commandMode}` : "",
        projectRoot ? `Project summary:\n${brainStats.summary}` : "No project is currently open.",
        contextBundle.contextText ? `Most relevant files:\n${contextBundle.contextText}` : "",
        skillsText ? `Active skills:\n${skillsText}` : "",
        caps.supportsTools
          ? "Use tools directly to read, patch, create, search, test, and verify files. Never claim tests passed or files changed unless a tool confirmed it."
          : "Note: this provider does not support native tool calling; give clear actionable code and steps.",
      ]
        .filter(Boolean)
        .join("\n\n")

      let conversation =
        task.conversation && task.conversation.length > 0
          ? [...task.conversation, { role: "user", content: `Resume task: ${prompt}` }]
          : [
              { role: "system", content: systemPrompt },
              { role: "user", content: prompt },
            ]

      let finalReply = ""
      let step = 0
      while (step < maxSteps) {
        if (controller.signal.aborted) throw new Error("Task cancelled.")
        step++

        const phaseName = step === 1 ? "PLAN" : step === maxSteps ? "VERIFY" : "EXECUTE"
        updateTask(taskId, (t) => {
          t.phase = phaseName
          t.conversation = conversation.slice(-20)
        })

        const maxChars = Math.min(36000, Math.floor(caps.contextWindow * 0.45))
        conversation = compactConversation(conversation, maxChars)

        const res = await sendChat({
          profile: provider,
          apiKey,
          messages: conversation,
          tools: allTools.length > 0 && projectRoot ? allTools : undefined,
          maxTokens: 2048,
          timeoutMs: 60000,
          signal: controller.signal,
          onToken: (delta) => emit("stream:token", { taskId, delta }),
        })

        if (!res.ok) {
          throw new Error(res.error || "AI provider request failed.")
        }

        if (res.reply) {
          finalReply = res.reply
          updateTask(taskId, (t) => {
            t.timeline.push({ phase: phaseName, message: res.reply.slice(0, 600), at: new Date().toISOString() })
          })
        }

        if (!res.toolCalls || res.toolCalls.length === 0) {
          break
        }

        updateTask(taskId, (t) => {
          t.phase = "OBSERVE"
        })

        const toolOutputs = []
        for (const tc of res.toolCalls) {
          if (controller.signal.aborted) throw new Error("Task cancelled.")
          emit("tool:start", { taskId, tool: tc.name, args: tc.args })
          let resultText = ""
          let hadError = false
          try {
            resultText = await executeTool({
              taskId,
              checkpointId: checkpoint.id,
              projectRoot,
              settings: storage.getState().settings,
              agentId,
              toolName: tc.name,
              args: tc.args,
            })
          } catch (err) {
            hadError = true
            resultText = `ERROR: ${err.message}`
          }
          emit("tool:end", { taskId, tool: tc.name, ok: !hadError, preview: resultText.slice(0, 260) })
          updateTask(taskId, (t) => {
            t.timeline.push({
              phase: hadError ? "FIX" : "OBSERVE",
              message: `${tc.name} ${hadError ? "failed" : "ok"}: ${resultText.slice(0, 220)}`,
              at: new Date().toISOString(),
            })
          })
          toolOutputs.push(`Tool \`${tc.name}\` result:\n${resultText}`)
        }

        conversation.push({ role: "assistant", content: res.reply || "Executed requested tools." })
        conversation.push({
          role: "user",
          content: `${toolOutputs.join("\n\n")}\n\nInspect these results. If anything failed, fix it. Otherwise verify and summarize honestly.`,
        })
      }

      const completed = updateTask(taskId, (t) => {
        t.status = "completed"
        t.phase = "COMPLETE"
        t.summary = finalReply || "Task finished."
        t.conversation = conversation.slice(-20)
        t.timeline.push({ phase: "COMPLETE", message: "Task complete.", at: new Date().toISOString() })
      })
      await runHook("onComplete", { projectRoot, taskId })
      return { ok: true, task: completed, reply: finalReply }
    } catch (err) {
      const cancelled = controller.signal.aborted || /cancelled/i.test(err.message)
      const failed = updateTask(taskId, (t) => {
        t.status = cancelled ? "cancelled" : "failed"
        t.error = err.message
        t.timeline.push({ phase: t.phase, message: err.message, at: new Date().toISOString() })
      })
      return { ok: false, task: failed, error: err.message }
    } finally {
      activeControllers.delete(taskId)
    }
  }

  function listTasks() {
    return loadTasks()
  }

  return {
    PHASES,
    TOOL_DEFINITIONS,
    startTask,
    cancelTask,
    resolveApproval,
    listTasks,
    compactConversation,
  }
}

module.exports = { createAgentEngine, PHASES, TOOL_DEFINITIONS, compactConversation }
