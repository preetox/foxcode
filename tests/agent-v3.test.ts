import http from "http"
import fs from "fs"
import os from "os"
import path from "path"
import { describe, expect, it } from "vitest"
import brainMod from "../electron/project-brain.js"
import chkMod from "../electron/checkpoints.js"
import agentMod from "../electron/agent-engine.js"
import orchMod from "../electron/orchestrator.js"
import storageMod from "../electron/storage.js"
import termMod from "../electron/terminal.js"
import cmdMod from "../electron/commands.js"
import browserMod from "../electron/browser-agent.js"
import projMod from "../electron/project.js"

const { createProjectBrain } = brainMod
const { createCheckpointManager } = chkMod
const { createAgentEngine } = agentMod
const { createOrchestrator, createFileLockManager } = orchMod
const { createStorage } = storageMod
const { createTerminalManager, analyzeErrorOutput } = termMod
const { executeSlashCommand, parseSlashCommand, SLASH_COMMANDS } = cmdMod
const { createBrowserAgent } = browserMod
const { searchInWorkspace } = projMod

function setupTempEnv() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "foxcode-v3-"))
  const projectRoot = path.join(root, "repo")
  const storeDir = path.join(root, "userdata")
  fs.mkdirSync(path.join(projectRoot, "src"), { recursive: true })
  fs.mkdirSync(storeDir, { recursive: true })
  fs.writeFileSync(
    path.join(projectRoot, "package.json"),
    JSON.stringify({ name: "demo", scripts: { test: "node -e \"process.exit(0)\"" } }),
    "utf8"
  )
  fs.writeFileSync(
    path.join(projectRoot, "src", "math.js"),
    "function add(a, b) { return a - b }\nmodule.exports = { add }\n",
    "utf8"
  )
  fs.writeFileSync(
    path.join(projectRoot, "src", "index.js"),
    "const { add } = require('./math')\nconsole.log(add(2, 3))\n",
    "utf8"
  )
  return { root, projectRoot, storeDir, cleanup: () => fs.rmSync(root, { recursive: true, force: true }) }
}

function createMockToolServer(handler: (body: any, step: number, auth?: string) => any) {
  let step = 0
  const server = http.createServer((req, res) => {
    let raw = ""
    req.on("data", (c) => (raw += c))
    req.on("end", () => {
      res.setHeader("Content-Type", "application/json")
      if (req.url === "/v1/chat/completions") {
        step++
        const body = JSON.parse(raw || "{}")
        const out = handler(body, step, req.headers.authorization)
        res.writeHead(out.status || 200)
        res.end(JSON.stringify(out.body))
        return
      }
      res.writeHead(404)
      res.end("{}")
    })
  })
  return {
    start: () =>
      new Promise<{ baseUrl: string; close: () => void }>((resolve) =>
        server.listen(0, "127.0.0.1", () => {
          const addr = server.address() as { port: number }
          resolve({ baseUrl: `http://127.0.0.1:${addr.port}/v1`, close: () => server.close() })
        })
      ),
  }
}

describe("FOXCODE v3.0.0 Autonomous IDE Scenarios", () => {
  it("1. Project Brain indexes incrementally, caches unchanged files, and retrieves relevant symbols", () => {
    const env = setupTempEnv()
    try {
      const brain = createProjectBrain({ cacheDir: path.join(env.storeDir, "brain") })
      const first = brain.indexProject(env.projectRoot)
      expect(first.totalFiles).toBe(3)
      expect(first.indexedFiles).toBe(3)
      expect(first.summary).toContain("src")

      const second = brain.indexProject(env.projectRoot)
      expect(second.skippedUnchanged).toBe(3)
      expect(second.indexedFiles).toBe(0)

      const hits = brain.retrieveRelevant(env.projectRoot, "add math")
      expect(hits[0].path).toBe("src/math.js")
      expect(brain.findSymbol(env.projectRoot, "add")[0].path).toBe("src/math.js")
    } finally {
      env.cleanup()
    }
  })

  it("2, 3, 6 & 8. Agent edits multiple files, fixes bug, reviews diff, and rewinds checkpoint", async () => {
    const env = setupTempEnv()
    const mock = createMockToolServer((_body, step) => {
      if (step === 1) {
        return {
          body: {
            model: "mock-coder",
            choices: [
              {
                message: {
                  content: "Fixing src/math.js and adding src/greet.js",
                  tool_calls: [
                    {
                      id: "tc1",
                      function: {
                        name: "patch_file",
                        arguments: JSON.stringify({
                          path: "src/math.js",
                          target: "return a - b",
                          replacement: "return a + b",
                        }),
                      },
                    },
                    {
                      id: "tc2",
                      function: {
                        name: "write_file",
                        arguments: JSON.stringify({
                          path: "src/greet.js",
                          content: "module.exports = (n) => `hi ${n}`\n",
                        }),
                      },
                    },
                  ],
                },
              },
            ],
          },
        }
      }
      return {
        body: {
          model: "mock-coder",
          choices: [{ message: { content: "Fixed add() and created src/greet.js." } }],
        },
      }
    })
    const srv = await mock.start()

    try {
      const storage = createStorage({ userDataDir: env.storeDir, safeStorage: null })
      storage.saveState({ ...storage.getState(), activeProjectPath: env.projectRoot })
      const brain = createProjectBrain({ cacheDir: path.join(env.storeDir, "brain") })
      const checkpoints = createCheckpointManager({ storeDir: env.storeDir })
      const terminal = createTerminalManager({ getDefaultCwd: () => env.projectRoot })
      const locks = createFileLockManager()
      const engine = createAgentEngine({
        storeDir: env.storeDir,
        storage,
        projectBrain: brain,
        checkpoints,
        terminal,
        git: { getStatus: async () => ({ isRepo: false, files: [] }), getDiff: async () => ({ diff: "" }) },
        searchFiles: searchInWorkspace,
        fileLocks: locks,
      })

      const res = await engine.startTask({
        prompt: "Fix add bug and create greet helper",
        projectRoot: env.projectRoot,
        provider: { kind: "openai_compatible", baseUrl: srv.baseUrl, modelId: "mock-coder", authScheme: "bearer" },
        apiKey: "test-key",
      })

      expect(res.ok).toBe(true)
      expect(fs.readFileSync(path.join(env.projectRoot, "src/math.js"), "utf8")).toContain("a + b")
      expect(fs.existsSync(path.join(env.projectRoot, "src/greet.js"))).toBe(true)

      const chks = checkpoints.listCheckpoints(env.projectRoot)
      expect(chks[0].changes.length).toBe(2)

      // Accept greet.js and reject math.js -> math.js reverts cleanly!
      checkpoints.reviewChange(chks[0].id, "src/greet.js", "accept", env.projectRoot)
      checkpoints.reviewChange(chks[0].id, "src/math.js", "reject", env.projectRoot)
      expect(fs.readFileSync(path.join(env.projectRoot, "src/math.js"), "utf8")).toContain("a - b")

      // Rewind entire checkpoint removes newly created greet.js
      checkpoints.rewindCheckpoint(chks[0].id, env.projectRoot)
      expect(fs.existsSync(path.join(env.projectRoot, "src/greet.js"))).toBe(false)
    } finally {
      srv.close()
      env.cleanup()
    }
  })

  it("4 & 7. Terminal runs real commands, detects errors, and slash commands execute real workflows", async () => {
    const env = setupTempEnv()
    try {
      const terminal = createTerminalManager({ getDefaultCwd: () => env.projectRoot })
      const run = await terminal.runCommand(null, "node src/index.js")
      expect(run.exitCode).toBe(0)
      expect(run.stdout.trim()).toBe("-1")

      expect(analyzeErrorOutput("SyntaxError: Unexpected token '}'")).toMatch(/Syntax error/)
      expect(SLASH_COMMANDS.length).toBe(12)
      expect(parseSlashCommand("/plan add auth")).toEqual({ command: "/plan", args: "add auth" })

      const brain = createProjectBrain({ cacheDir: path.join(env.storeDir, "brain") })
      const checkpoints = createCheckpointManager({ storeDir: env.storeDir })
      const compactRes = await executeSlashCommand({
        command: "/compact",
        args: "",
        projectRoot: env.projectRoot,
        projectBrain: brain,
        checkpoints,
        terminal,
      })
      expect(compactRes.ok).toBe(true)
      expect(compactRes.message).toContain("3 files indexed")

      const testRes = await executeSlashCommand({
        command: "/test",
        args: "",
        projectRoot: env.projectRoot,
        projectBrain: brain,
        checkpoints,
        terminal,
      })
      expect(testRes.ok).toBe(true)
    } finally {
      env.cleanup()
    }
  })

  it("5. Browser agent reports honest Playwright availability without faking screenshots", () => {
    const b = createBrowserAgent()
    const status = b.checkAvailability()
    expect(typeof status.available).toBe("boolean")
    if (!status.available) expect(status.reason).toContain("Playwright")
  })

  it("9, 10, 11 & 12. Handles provider errors, file locks, parallel agents, and restart persistence", async () => {
    const env = setupTempEnv()
    const mock = createMockToolServer((_body, _step, auth) => {
      if (auth === "Bearer bad") {
        return { status: 401, body: { error: { message: "Invalid key" } } }
      }
      return {
        body: { model: "mock", choices: [{ message: { content: "Parallel done." } }] },
      }
    })
    const srv = await mock.start()

    try {
      const locks = createFileLockManager()
      expect(locks.acquire("src/math.js", "coding")).toBe(true)
      expect(locks.acquire("src/math.js", "debugging")).toBe(false)
      expect(locks.ownerOf("src/math.js")).toBe("coding")
      locks.release("src/math.js", "coding")
      expect(locks.acquire("src/math.js", "debugging")).toBe(true)

      const storage = createStorage({ userDataDir: env.storeDir, safeStorage: null })
      const brain = createProjectBrain({ cacheDir: path.join(env.storeDir, "brain") })
      const checkpoints = createCheckpointManager({ storeDir: env.storeDir })
      const terminal = createTerminalManager({ getDefaultCwd: () => env.projectRoot })
      const engine = createAgentEngine({
        storeDir: env.storeDir,
        storage,
        projectBrain: brain,
        checkpoints,
        terminal,
        git: { getStatus: async () => ({ isRepo: false, files: [] }), getDiff: async () => ({ diff: "" }) },
        searchFiles: searchInWorkspace,
        fileLocks: locks,
      })

      // Invalid credentials fail honestly
      const bad = await engine.startTask({
        prompt: "Check auth",
        projectRoot: env.projectRoot,
        provider: { kind: "openai_compatible", baseUrl: srv.baseUrl, modelId: "mock", authScheme: "bearer" },
        apiKey: "bad",
      })
      expect(bad.ok).toBe(false)
      expect(bad.error).toMatch(/401|Authentication/)

      // Parallel orchestration completes cleanly
      const orch = createOrchestrator({ agentEngine: engine, fileLocks: locks, maxParallel: 2 })
      const results = await orch.dispatchParallel([
        { agentId: "research", prompt: "Inspect layout", projectRoot: env.projectRoot, provider: { kind: "openai_compatible", baseUrl: srv.baseUrl, modelId: "mock", authScheme: "bearer" }, apiKey: "good" },
        { agentId: "security", prompt: "Audit code", projectRoot: env.projectRoot, provider: { kind: "openai_compatible", baseUrl: srv.baseUrl, modelId: "mock", authScheme: "bearer" }, apiKey: "good" },
      ])
      expect(results.every((r: { ok: boolean }) => r.ok)).toBe(true)

      // Restart recovery: fresh engine instance reads persisted tasks & checkpoints
      const restartedEngine = createAgentEngine({
        storeDir: env.storeDir,
        storage,
        projectBrain: brain,
        checkpoints,
        terminal,
        git: { getStatus: async () => ({ isRepo: false, files: [] }), getDiff: async () => ({ diff: "" }) },
        searchFiles: searchInWorkspace,
        fileLocks: createFileLockManager(),
      })
      expect(restartedEngine.listTasks().length).toBeGreaterThanOrEqual(3)

      // Resume previously failed task with valid key
      const resumed = await restartedEngine.startTask({
        prompt: "Retry after auth fix",
        projectRoot: env.projectRoot,
        provider: { kind: "openai_compatible", baseUrl: srv.baseUrl, modelId: "mock", authScheme: "bearer" },
        apiKey: "good",
        existingTaskId: bad.task.id,
      })
      expect(resumed.ok).toBe(true)
    } finally {
      srv.close()
      env.cleanup()
    }
  })
})
