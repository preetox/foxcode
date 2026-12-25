const { spawn } = require("child_process")

function createMcpClient({ onLog }) {
  // Map: serverId -> { config, proc, buffer, pending, nextId, tools, connected, logs }
  const connections = new Map()

  function log(serverId, message) {
    const line = `[${new Date().toLocaleTimeString()}] ${message}`
    onLog?.({ serverId, line })
    const conn = connections.get(serverId)
    if (conn) conn.logs = [...conn.logs.slice(-60), line]
  }

  async function connectServer(serverConfig) {
    disconnectServer(serverConfig.id)
    const conn = {
      config: serverConfig,
      proc: null,
      buffer: "",
      pending: new Map(),
      nextId: 1,
      tools: [],
      connected: false,
      logs: [],
    }
    connections.set(serverConfig.id, conn)

    if (serverConfig.transport === "http") {
      try {
        const res = await fetch(serverConfig.commandOrUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
          signal: AbortSignal.timeout(8000),
        })
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const data = await res.json()
        conn.tools = (data.result?.tools || []).map((t) => ({ ...t, enabled: true }))
        conn.connected = true
        log(serverConfig.id, `Connected via HTTP. Discovered ${conn.tools.length} tool(s).`)
        return { ok: true, tools: conn.tools }
      } catch (err) {
        log(serverConfig.id, `HTTP connection failed: ${err.message}`)
        return { ok: false, error: err.message, tools: [] }
      }
    }

    // stdio JSON-RPC MCP transport
    const parts = String(serverConfig.commandOrUrl || "").trim().split(/\s+/).filter(Boolean)
    if (parts.length === 0) return { ok: false, error: "Empty MCP stdio command." }
    const [cmd, ...args] = parts

    return new Promise((resolve) => {
      let settled = false
      const done = (payload) => {
        if (settled) return
        settled = true
        resolve(payload)
      }

      try {
        const proc = spawn(cmd, args, { windowsHide: true, env: { ...process.env, ...(serverConfig.env || {}) } })
        conn.proc = proc

        proc.stdout.on("data", (chunk) => {
          conn.buffer += chunk.toString("utf8")
          const lines = conn.buffer.split(/\r?\n/)
          conn.buffer = lines.pop() || ""
          for (const line of lines) {
            if (!line.trim()) continue
            try {
              const msg = JSON.parse(line)
              if (msg.id !== undefined && conn.pending.has(msg.id)) {
                const cb = conn.pending.get(msg.id)
                conn.pending.delete(msg.id)
                cb(msg)
              }
            } catch {}
          }
        })

        proc.stderr.on("data", (chunk) => log(serverConfig.id, chunk.toString("utf8").trim()))
        proc.on("error", (err) => {
          log(serverConfig.id, `Spawn error: ${err.message}`)
          done({ ok: false, error: err.message, tools: [] })
        })
        proc.on("close", (code) => {
          conn.connected = false
          log(serverConfig.id, `Server exited (code ${code}).`)
        })

        const rpc = (method, params = {}) =>
          new Promise((resRpc, rejRpc) => {
            const id = conn.nextId++
            const timer = setTimeout(() => {
              conn.pending.delete(id)
              rejRpc(new Error(`MCP timeout calling ${method}`))
            }, 6000)
            conn.pending.set(id, (msg) => {
              clearTimeout(timer)
              if (msg.error) rejRpc(new Error(msg.error.message || "MCP error"))
              else resRpc(msg.result)
            })
            proc.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`)
          })

        rpc("initialize", { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "FOXCODE", version: "3.0.0" } })
          .then(() => rpc("tools/list", {}))
          .then((result) => {
            conn.tools = (result?.tools || []).map((t) => ({ ...t, enabled: true }))
            conn.connected = true
            log(serverConfig.id, `Connected. Discovered ${conn.tools.length} tool(s).`)
            done({ ok: true, tools: conn.tools })
          })
          .catch((err) => {
            log(serverConfig.id, `Handshake failed: ${err.message}`)
            done({ ok: false, error: err.message, tools: [] })
          })
      } catch (err) {
        done({ ok: false, error: err.message, tools: [] })
      }
    })
  }

  function disconnectServer(serverId) {
    const conn = connections.get(serverId)
    if (!conn) return { ok: true }
    if (conn.proc) {
      try {
        conn.proc.kill()
      } catch {}
    }
    connections.delete(serverId)
    return { ok: true }
  }

  async function callTool(serverId, toolName, args) {
    const conn = connections.get(serverId)
    if (!conn || !conn.connected) throw new Error(`MCP server "${serverId}" is not connected.`)
    if (!conn.config.trusted) {
      throw new Error(`MCP server "${conn.config.name}" is untrusted. Approve it in Settings before executing tools.`)
    }
    if (conn.config.transport === "http") {
      const res = await fetch(conn.config.commandOrUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: Date.now(), method: "tools/call", params: { name: toolName, arguments: args } }),
      })
      const data = await res.json()
      if (data.error) throw new Error(data.error.message || "MCP call error")
      return data.result
    }
    return new Promise((resolve, reject) => {
      const id = conn.nextId++
      const timer = setTimeout(() => {
        conn.pending.delete(id)
        reject(new Error(`MCP tool "${toolName}" timed out`))
      }, 15000)
      conn.pending.set(id, (msg) => {
        clearTimeout(timer)
        if (msg.error) reject(new Error(msg.error.message || "MCP error"))
        else resolve(msg.result)
      })
      conn.proc.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method: "tools/call", params: { name: toolName, arguments: args } })}\n`)
    })
  }

  function getEnabledToolDefinitions() {
    const defs = []
    for (const [serverId, conn] of connections.entries()) {
      if (!conn.connected || !conn.config.trusted) continue
      for (const tool of conn.tools) {
        if (!tool.enabled) continue
        defs.push({
          name: `mcp__${serverId}__${tool.name}`,
          description: `[MCP ${conn.config.name}] ${tool.description || tool.name}`,
          parameters: tool.inputSchema || { type: "object", properties: {} },
        })
      }
    }
    return defs
  }

  function listStatus() {
    return Array.from(connections.entries()).map(([id, c]) => ({
      id,
      connected: c.connected,
      tools: c.tools,
      logs: c.logs,
    }))
  }

  return { connectServer, disconnectServer, callTool, getEnabledToolDefinitions, listStatus }
}

module.exports = { createMcpClient }
