const { spawn } = require("child_process")
const { redactSecrets, classifyCommand } = require("./security")

function stripAnsi(text) {
  return String(text || "").replace(/\x1b\[[0-9;]*[a-zA-Z]/g, "")
}

function detectDevServerUrl(text) {
  const clean = stripAnsi(text)
  const match = clean.match(/https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\]):(\d{2,5})/i)
  if (!match) return null
  return `http://localhost:${match[1]}`
}

function analyzeErrorOutput(stderrOrOutput) {
  const text = stripAnsi(stderrOrOutput || "")
  const rules = [
    { pattern: /Cannot find module '([^']+)'/, explain: (m) => `Missing package or file "${m[1]}". Try installing it with npm install ${m[1]} or checking the import path.` },
    { pattern: /TS(\d{4}):\s*(.+)/, explain: (m) => `TypeScript error TS${m[1]}: ${m[2]}` },
    { pattern: /EADDRINUSE.*:(\d+)/, explain: (m) => `Port ${m[1]} is already in use by another process. Stop the other server or run on a different port.` },
    { pattern: /ENOENT.*'([^']+)'/, explain: (m) => `File or folder not found: "${m[1]}". Check the path and try again.` },
    { pattern: /is not recognized as an internal or external command|command not found/i, explain: () => "That command isn't installed or isn't on your PATH yet." },
    { pattern: /SyntaxError:\s*(.+)/, explain: (m) => `Syntax error in your code: ${m[1]}. Check for missing brackets, quotes, or commas.` },
    { pattern: /ERR_CERT|CERT_HAS_EXPIRED|UNABLE_TO_VERIFY/i, explain: () => "TLS certificate verification failed. Verify your system clock and network trust store — never disable certificate checks." },
    { pattern: /Permission denied|EACCES|EPERM/i, explain: () => "Permission denied. Close programs locking the file or check folder permissions." },
  ]
  for (const r of rules) {
    const m = text.match(r.pattern)
    if (m) return r.explain(m)
  }
  return null
}

function createTerminalManager({ onChunk, onServerDetected, getDefaultCwd }) {
  const sessions = new Map()
  let counter = 1

  function createSession(title) {
    const id = `term-${counter++}`
    const session = {
      id,
      title: title || `Terminal ${counter - 1}`,
      cwd: getDefaultCwd() || process.cwd(),
      running: false,
      proc: null,
      history: [],
      output: `FOXCODE Terminal ready (${process.platform === "win32" ? "PowerShell" : "Shell"})\n`,
      lastExitCode: null,
      detectedUrl: null,
    }
    sessions.set(id, session)
    return serialize(session)
  }

  function ensureSession(id) {
    if (id && sessions.has(id)) return sessions.get(id)
    if (sessions.size === 0) createSession("Terminal 1")
    return sessions.values().next().value
  }

  function serialize(s) {
    return {
      id: s.id,
      title: s.title,
      cwd: s.cwd,
      running: s.running,
      output: s.output,
      lastExitCode: s.lastExitCode,
      detectedUrl: s.detectedUrl,
      history: s.history.slice(-20),
    }
  }

  function listSessions() {
    if (sessions.size === 0) createSession("Terminal 1")
    return Array.from(sessions.values()).map(serialize)
  }

  function closeSession(id) {
    const s = sessions.get(id)
    if (!s) return listSessions()
    if (s.proc) {
      try {
        s.proc.kill()
      } catch {}
    }
    sessions.delete(id)
    return listSessions()
  }

  function killSession(id) {
    const s = sessions.get(id)
    if (s && s.proc) {
      try {
        s.proc.kill()
      } catch {}
      s.proc = null
      s.running = false
      const msg = "\n[Process stopped by user]\n"
      s.output += msg
      onChunk?.({ sessionId: s.id, stream: "stderr", text: msg })
      return { ok: true }
    }
    return { ok: false }
  }

  function runCommand(sessionId, command) {
    const s = ensureSession(sessionId)
    const cmd = String(command || "").trim()
    if (!cmd) throw new Error("Empty command.")
    const started = Date.now()

    // Support persistent cd within session
    const cdMatch = cmd.match(/^cd\s+(.+)$/i)
    if (cdMatch) {
      const targetDir = cdMatch[1].trim().replace(/^["']|["']$/g, "")
      const path = require("path")
      const fs = require("fs")
      const nextDir = path.resolve(s.cwd, targetDir)
      if (fs.existsSync(nextDir) && fs.statSync(nextDir).isDirectory()) {
        s.cwd = nextDir
        const line = `\n$ ${cmd}\nMoved to ${nextDir}\n`
        s.output += line
        s.history.push(cmd)
        s.lastExitCode = 0
        onChunk?.({ sessionId: s.id, stream: "stdout", text: line })
        return Promise.resolve({
          sessionId: s.id,
          command: cmd,
          cwd: s.cwd,
          stdout: `Moved to ${nextDir}`,
          stderr: "",
          exitCode: 0,
          durationMs: Date.now() - started,
          errorHint: null,
          risk: classifyCommand(cmd),
        })
      }
    }

    const header = `\n$ ${cmd}\n`
    s.output += header
    s.history.push(cmd)
    s.running = true
    onChunk?.({ sessionId: s.id, stream: "stdout", text: header })

    return new Promise((resolve) => {
      const isWin = process.platform === "win32"
      const bin = isWin ? "powershell.exe" : "/bin/sh"
      const args = isWin ? ["-NoProfile", "-NonInteractive", "-Command", cmd] : ["-lc", cmd]

      const proc = spawn(bin, args, { cwd: s.cwd, windowsHide: true })
      s.proc = proc
      let stdout = ""
      let stderr = ""

      const handleText = (stream, chunk) => {
        const clean = redactSecrets(chunk.toString("utf8"))
        if (stream === "stdout") stdout += clean
        else stderr += clean
        s.output = (s.output + clean).slice(-50000)
        onChunk?.({ sessionId: s.id, stream, text: clean })

        const foundUrl = detectDevServerUrl(clean)
        if (foundUrl && foundUrl !== s.detectedUrl) {
          s.detectedUrl = foundUrl
          onServerDetected?.({ sessionId: s.id, url: foundUrl })
        }
      }

      proc.stdout.on("data", (chunk) => handleText("stdout", chunk))
      proc.stderr.on("data", (chunk) => handleText("stderr", chunk))

      const finish = (code, errMsg) => {
        if (errMsg) handleText("stderr", errMsg)
        s.proc = null
        s.running = false
        s.lastExitCode = code
        const durationMs = Date.now() - started
        const footer = `[exit ${code ?? "?"} in ${durationMs}ms]\n`
        s.output += footer
        onChunk?.({ sessionId: s.id, stream: code === 0 ? "stdout" : "stderr", text: footer })
        const errorHint = code !== 0 ? analyzeErrorOutput(`${stderr}\n${stdout}`) : null
        resolve({
          sessionId: s.id,
          command: cmd,
          cwd: s.cwd,
          stdout,
          stderr,
          exitCode: code,
          durationMs,
          errorHint,
          risk: classifyCommand(cmd),
        })
      }

      proc.on("close", (code) => finish(code))
      proc.on("error", (err) => finish(1, err.message))
    })
  }

  function clearSession(sessionId) {
    const s = sessions.get(sessionId)
    if (s) s.output = ""
    return listSessions()
  }

  function setCwd(dir) {
    if (!dir) return
    for (const s of sessions.values()) {
      if (!s.running) s.cwd = dir
    }
  }

  function killAll() {
    for (const s of sessions.values()) {
      if (s.proc) {
        try {
          s.proc.kill()
        } catch {}
      }
    }
  }

  return {
    createSession,
    listSessions,
    closeSession,
    killSession,
    clearSession,
    runCommand,
    setCwd,
    killAll,
  }
}

module.exports = {
  createTerminalManager,
  detectDevServerUrl,
  analyzeErrorOutput,
  stripAnsi,
}
