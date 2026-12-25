const AGENT_ROLES = [
  { id: "coding", name: "Coding Agent", description: "Implements multi-file features and refactors cleanly." },
  { id: "debugging", name: "Debugging Agent", description: "Investigates errors, logs, and root causes." },
  { id: "research", name: "Research Agent", description: "Explores architecture, symbols, and dependencies." },
  { id: "testing", name: "Testing Agent", description: "Runs test suites, builds, and verifies fixes." },
  { id: "security", name: "Security Agent", description: "Audits permissions, secrets, IPC, and TLS hygiene." },
  { id: "browser", name: "Browser Agent", description: "Tests local apps, captures DOM/console/screenshots." },
]

function createFileLockManager() {
  // Map: relativePath -> ownerId
  const locks = new Map()

  function acquire(relPath, ownerId) {
    const key = String(relPath || "").replace(/\\/g, "/")
    const current = locks.get(key)
    if (!current || current === ownerId) {
      locks.set(key, ownerId)
      return true
    }
    return false
  }

  function release(relPath, ownerId) {
    const key = String(relPath || "").replace(/\\/g, "/")
    if (locks.get(key) === ownerId) locks.delete(key)
  }

  function ownerOf(relPath) {
    const key = String(relPath || "").replace(/\\/g, "/")
    return locks.get(key) || null
  }

  function listLocks() {
    return Array.from(locks.entries()).map(([path, owner]) => ({ path, owner }))
  }

  return { acquire, release, ownerOf, listLocks }
}

function createOrchestrator({ agentEngine, fileLocks, maxParallel = 3, onEvent }) {
  const agents = new Map(
    AGENT_ROLES.map((r) => [
      r.id,
      {
        ...r,
        status: "idle", // idle | running | completed | error
        assignedTask: null,
        lastOutput: "",
        lastError: null,
        updatedAt: null,
      },
    ])
  )

  let activeCount = 0
  const queue = []

  function snapshot() {
    return {
      agents: Array.from(agents.values()),
      locks: fileLocks.listLocks(),
      activeCount,
      queuedCount: queue.length,
    }
  }

  function emitSnapshot() {
    onEvent?.({ type: "orchestrator:update", ...snapshot() })
  }

  function drain() {
    while (activeCount < maxParallel && queue.length > 0) {
      const job = queue.shift()
      activeCount++
      const rec = agents.get(job.agentId)
      if (rec) {
        rec.status = "running"
        rec.assignedTask = job.prompt
        rec.lastError = null
        rec.updatedAt = new Date().toISOString()
      }
      emitSnapshot()

      Promise.resolve()
        .then(() =>
          agentEngine.startTask({
            prompt: job.prompt,
            projectRoot: job.projectRoot,
            provider: job.provider,
            apiKey: job.apiKey,
            agentRole: rec?.name || job.agentId,
            agentId: job.agentId,
            commandMode: job.commandMode || null,
          })
        )
        .then((res) => {
          if (rec) {
            rec.status = res.ok ? "completed" : "error"
            rec.lastOutput = (res.reply || res.error || "").slice(0, 600)
            rec.lastError = res.ok ? null : res.error
            rec.updatedAt = new Date().toISOString()
          }
          job.resolve(res)
        })
        .catch((err) => {
          if (rec) {
            rec.status = "error"
            rec.lastError = err.message
            rec.updatedAt = new Date().toISOString()
          }
          job.resolve({ ok: false, error: err.message })
        })
        .finally(() => {
          activeCount--
          emitSnapshot()
          drain()
        })
    }
  }

  function dispatch({ agentId = "coding", prompt, projectRoot, provider, apiKey, commandMode }) {
    return new Promise((resolve) => {
      queue.push({ agentId, prompt, projectRoot, provider, apiKey, commandMode, resolve })
      emitSnapshot()
      drain()
    })
  }

  async function dispatchParallel(jobs) {
    return Promise.all(jobs.map((j) => dispatch(j)))
  }

  return {
    AGENT_ROLES,
    snapshot,
    dispatch,
    dispatchParallel,
    fileLocks,
  }
}

module.exports = { createOrchestrator, createFileLockManager, AGENT_ROLES }
