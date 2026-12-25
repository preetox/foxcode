import React, { useState } from "react"
import { IconPlay, IconTrash } from "./Icons"
import type {
  BrainSearchHit,
  BrainStats,
  CheckpointRecord,
  McpServerItem,
  OrchestratorSnapshot,
} from "../types"

interface ManagerModeViewProps {
  orchestrator: OrchestratorSnapshot | null
  brainStats: BrainStats | null
  brainSummary: string
  brainHits: BrainSearchHit[]
  checkpoints: CheckpointRecord[]
  mcpServers: McpServerItem[]
  mcpStatuses: Array<{ id: string; connected: boolean; tools: Array<{ name: string; description?: string }>; logs: string[] }>
  onDispatchParallel: (jobs: Array<{ agentId: string; prompt: string }>) => Promise<void>
  onIndexBrain: () => Promise<void>
  onSearchBrain: (q: string) => Promise<void>
  onRewindCheckpoint: (id: string) => Promise<void>
  onSaveMcp: (srv: McpServerItem) => Promise<void>
  onDeleteMcp: (id: string) => Promise<void>
  onConnectMcp: (id: string) => Promise<void>
  onDisconnectMcp: (id: string) => Promise<void>
}

export function ManagerModeView({
  orchestrator,
  brainStats,
  brainSummary,
  brainHits,
  checkpoints,
  mcpServers,
  mcpStatuses,
  onDispatchParallel,
  onIndexBrain,
  onSearchBrain,
  onRewindCheckpoint,
  onSaveMcp,
  onDeleteMcp,
  onConnectMcp,
  onDisconnectMcp,
}: ManagerModeViewProps) {
  const [brainQuery, setBrainQuery] = useState("")
  const [jobA, setJobA] = useState("Summarize the architecture and key modules")
  const [jobB, setJobB] = useState("Audit security risks and secret handling")
  const [mcpName, setMcpName] = useState("")
  const [mcpCmd, setMcpCmd] = useState("")

  return (
    <div className="fc-scroll">
      <div className="fc-page">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
          <div>
            <h2 style={{ margin: 0 }}>Manager Mode</h2>
            <p style={{ margin: "4px 0 0", color: "var(--text-muted)" }}>
              Multi-agent orchestration, file write locks, Project Brain index, checkpoints, and MCP server connections.
            </p>
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            <span className="fc-badge fc-badge--fox">Active: {orchestrator?.activeCount ?? 0}</span>
            <span className="fc-badge">Queued: {orchestrator?.queuedCount ?? 0}</span>
            <span className="fc-badge">Locks: {orchestrator?.locks.length ?? 0}</span>
          </div>
        </div>

        {/* Multi-Agent Grid */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10 }}>
          {(orchestrator?.agents || []).map((a) => (
            <div key={a.id} className="fc-card" style={{ display: "grid", gap: 6 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <strong>{a.name}</strong>
                <span className={`fc-badge ${a.status === "completed" ? "fc-badge--ok" : a.status === "running" ? "fc-badge--fox" : a.status === "error" ? "fc-badge--warn" : ""}`}>
                  {a.status}
                </span>
              </div>
              <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>{a.description}</div>
              {a.assignedTask && (
                <div style={{ fontSize: 11, background: "var(--bg)", padding: 6, borderRadius: 6, border: "1px solid var(--border)" }}>
                  {a.assignedTask}
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Parallel Dispatch */}
        <div className="fc-card" style={{ display: "grid", gap: 8 }}>
          <div className="fc-section-label">Launch Parallel Agents (Conflict-Safe File Locks Enabled)</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr auto", gap: 8 }}>
            <input className="fc-input" value={jobA} onChange={(e) => setJobA(e.target.value)} placeholder="Research agent prompt..." />
            <input className="fc-input" value={jobB} onChange={(e) => setJobB(e.target.value)} placeholder="Security agent prompt..." />
            <button
              type="button"
              className="fc-btn fc-btn--primary"
              onClick={() =>
                void onDispatchParallel([
                  { agentId: "research", prompt: jobA },
                  { agentId: "security", prompt: jobB },
                ])
              }
            >
              <IconPlay size={12} /> Dispatch Pair
            </button>
          </div>
          {orchestrator && orchestrator.locks.length > 0 && (
            <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
              Active file locks: {orchestrator.locks.map((l) => `${l.path} (${l.owner})`).join(", ")}
            </div>
          )}
        </div>

        {/* Project Brain */}
        <div className="fc-card" style={{ display: "grid", gap: 10 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span className="fc-section-label" style={{ margin: 0 }}>
              Project Brain ({brainStats?.totalFiles ?? 0} files • {brainStats?.symbolsCount ?? 0} symbols)
            </span>
            <button type="button" className="fc-btn fc-btn--sm" onClick={() => void onIndexBrain()}>
              Re-Index Incrementally
            </button>
          </div>
          {brainSummary && (
            <div style={{ fontSize: 12, color: "var(--text-muted)", whiteSpace: "pre-wrap" }}>{brainSummary}</div>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void onSearchBrain(brainQuery)
            }}
            style={{ display: "flex", gap: 8 }}
          >
            <input className="fc-input" placeholder="Semantic relevance search (symbols, modules, flows)..." value={brainQuery} onChange={(e) => setBrainQuery(e.target.value)} />
            <button type="submit" className="fc-btn fc-btn--sm fc-btn--primary">
              Search
            </button>
          </form>
          {brainHits.length > 0 && (
            <div style={{ display: "grid", gap: 4, fontSize: 12 }}>
              {brainHits.map((h) => (
                <div key={h.path} style={{ display: "flex", justifyContent: "space-between", background: "var(--bg)", padding: "6px 8px", borderRadius: 6 }}>
                  <span>
                    <strong>{h.path}</strong> <span style={{ color: "var(--text-muted)" }}>{h.symbols.slice(0, 4).join(", ")}</span>
                  </span>
                  <span className="fc-badge">score {h.score}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Checkpoints */}
        <div className="fc-card" style={{ display: "grid", gap: 8 }}>
          <div className="fc-section-label">Checkpoints & Recovery ({checkpoints.length})</div>
          {checkpoints.length === 0 ? (
            <div style={{ color: "var(--text-muted)", fontSize: 12 }}>Checkpoints are recorded automatically before every agent run.</div>
          ) : (
            checkpoints.slice(0, 8).map((c) => (
              <div key={c.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12 }}>
                <span>
                  <strong>{c.label}</strong> <span style={{ color: "var(--text-muted)" }}>({c.changes.length} change(s))</span>
                </span>
                <button type="button" className="fc-btn fc-btn--sm" onClick={() => void onRewindCheckpoint(c.id)}>
                  Rewind
                </button>
              </div>
            ))
          )}
        </div>

        {/* MCP Servers */}
        <div className="fc-card" style={{ display: "grid", gap: 8 }}>
          <div className="fc-section-label">MCP Servers (Untrusted until explicitly approved)</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 2fr auto", gap: 8 }}>
            <input className="fc-input" placeholder="Server name" value={mcpName} onChange={(e) => setMcpName(e.target.value)} />
            <input className="fc-input" placeholder="stdio command or HTTP URL" value={mcpCmd} onChange={(e) => setMcpCmd(e.target.value)} />
            <button
              type="button"
              className="fc-btn fc-btn--primary"
              onClick={() => {
                if (!mcpName.trim() || !mcpCmd.trim()) return
                void onSaveMcp({
                  id: `mcp_${Date.now()}`,
                  name: mcpName.trim(),
                  transport: mcpCmd.trim().startsWith("http") ? "http" : "stdio",
                  commandOrUrl: mcpCmd.trim(),
                  enabled: false,
                  trusted: false,
                  status: "configured",
                })
                setMcpName("")
                setMcpCmd("")
              }}
            >
              Add MCP
            </button>
          </div>
          {mcpServers.map((srv) => {
            const st = mcpStatuses.find((x) => x.id === srv.id)
            return (
              <div key={srv.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, fontSize: 12 }}>
                <div>
                  <strong>{srv.name}</strong> <span className="fc-badge">{srv.transport}</span>{" "}
                  <span className={`fc-badge ${st?.connected ? "fc-badge--ok" : ""}`}>{st?.connected ? `${st.tools.length} tool(s)` : "disconnected"}</span>
                  <div style={{ color: "var(--text-muted)", fontSize: 11 }}>{srv.commandOrUrl}</div>
                </div>
                <div style={{ display: "flex", gap: 6 }}>
                  <button
                    type="button"
                    className="fc-btn fc-btn--sm"
                    onClick={() => void onSaveMcp({ ...srv, trusted: !srv.trusted })}
                  >
                    {srv.trusted ? "Trusted" : "Approve Trust"}
                  </button>
                  <button
                    type="button"
                    className="fc-btn fc-btn--sm"
                    onClick={() => void (st?.connected ? onDisconnectMcp(srv.id) : onConnectMcp(srv.id))}
                  >
                    {st?.connected ? "Disconnect" : "Connect"}
                  </button>
                  <button type="button" className="fc-btn fc-btn--sm fc-btn--danger" onClick={() => void onDeleteMcp(srv.id)}>
                    <IconTrash size={12} />
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

export default ManagerModeView
