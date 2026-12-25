import React, { useMemo, useState } from "react"
import FoxBuddy from "./FoxBuddy"
import { IconCheck, IconClose, IconPlay, IconSend } from "./Icons"
import type { AgentPhase, AgentTaskRecord, CheckpointRecord, FoxMood, SlashCommandDef } from "../types"

const PIPELINE_PHASES: AgentPhase[] = [
  "UNDERSTAND",
  "PLAN",
  "INSPECT",
  "EXECUTE",
  "OBSERVE",
  "VERIFY",
  "FIX",
  "COMPLETE",
]

interface AgentModeViewProps {
  tasks: AgentTaskRecord[]
  checkpoints: CheckpointRecord[]
  commands: SlashCommandDef[]
  streamText: string
  mood: FoxMood
  statusText: string
  hasProvider: boolean
  onRunPrompt: (input: string, agentId?: string) => Promise<void>
  onCancel: (taskId: string) => Promise<void>
  onResume: (taskId: string) => Promise<void>
  onReviewChange: (checkpointId: string, relPath: string, decision: "accept" | "reject") => Promise<void>
  onRewind: (checkpointId: string) => Promise<void>
  onOpenWizard: () => void
  onOpenApproval: (approval: NonNullable<AgentTaskRecord["pendingApproval"]>) => void
}

export function AgentModeView({
  tasks,
  checkpoints,
  commands,
  streamText,
  mood,
  statusText,
  hasProvider,
  onRunPrompt,
  onCancel,
  onResume,
  onReviewChange,
  onRewind,
  onOpenWizard,
  onOpenApproval,
}: AgentModeViewProps) {
  const [input, setInput] = useState("")
  const [agentId, setAgentId] = useState("coding")
  const [busy, setBusy] = useState(false)
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null)

  const activeTask = useMemo(
    () => tasks.find((t) => t.id === selectedTaskId) || tasks[0] || null,
    [tasks, selectedTaskId]
  )
  const activeCheckpoint = useMemo(
    () => (activeTask ? checkpoints.find((c) => c.id === activeTask.checkpointId) : checkpoints[0]) || null,
    [activeTask, checkpoints]
  )

  const filteredCommands = useMemo(() => {
    if (!input.startsWith("/")) return []
    const q = input.split(/\s+/)[0].toLowerCase()
    return commands.filter((c) => c.command.startsWith(q))
  }, [input, commands])

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault()
    const val = input.trim()
    if (!val || busy) return
    if (!hasProvider && !val.startsWith("/undo") && !val.startsWith("/compact") && !val.startsWith("/test")) {
      onOpenWizard()
      return
    }
    setInput("")
    setBusy(true)
    try {
      await onRunPrompt(val, agentId)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fc-mode-agent">
      {/* Left: Task History */}
      <aside className="fc-agent-sidebar">
        <div className="fc-pane__head">
          <span>Agent Tasks</span>
          <span className="fc-badge">{tasks.length}</span>
        </div>
        <div className="fc-scroll" style={{ display: "grid", gap: 6, alignContent: "start" }}>
          {tasks.length === 0 ? (
            <div style={{ color: "var(--text-muted)", fontSize: 12 }}>
              No tasks yet. Type a goal or slash command like <code>/plan</code> or <code>/code</code>.
            </div>
          ) : (
            tasks.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`fc-task-item ${activeTask?.id === t.id ? "fc-task-item--active" : ""}`}
                onClick={() => setSelectedTaskId(t.id)}
              >
                <div style={{ display: "flex", justifyContent: "space-between", gap: 6, width: "100%" }}>
                  <strong style={{ fontSize: 11.5 }}>{t.agentRole}</strong>
                  <span className={`fc-badge ${t.status === "completed" ? "fc-badge--ok" : t.status === "failed" ? "fc-badge--warn" : "fc-badge--fox"}`}>
                    {t.status}
                  </span>
                </div>
                <div style={{ fontSize: 11.5, color: "var(--text-muted)", textAlign: "left", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {t.prompt}
                </div>
              </button>
            ))
          )}
        </div>
      </aside>

      {/* Center: Pipeline, Timeline, Prompt */}
      <section className="fc-agent-main">
        <div className="fc-agent-header">
          <FoxBuddy mood={mood} size={46} statusText={statusText} />
          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <select className="fc-select" style={{ width: 155 }} value={agentId} onChange={(e) => setAgentId(e.target.value)}>
              <option value="coding">Coding Agent</option>
              <option value="debugging">Debugging Agent</option>
              <option value="research">Research Agent</option>
              <option value="testing">Testing Agent</option>
              <option value="security">Security Agent</option>
              <option value="browser">Browser Agent</option>
            </select>
            {activeTask && (activeTask.status === "running" || activeTask.status === "awaiting_approval") && (
              <button type="button" className="fc-btn fc-btn--sm fc-btn--danger" onClick={() => void onCancel(activeTask.id)}>
                Stop
              </button>
            )}
            {activeTask && (activeTask.status === "cancelled" || activeTask.status === "failed") && (
              <button type="button" className="fc-btn fc-btn--sm" onClick={() => void onResume(activeTask.id)}>
                <IconPlay size={11} /> Resume
              </button>
            )}
          </div>
        </div>

        {/* 8-Phase Autonomous Loop Bar */}
        <div className="fc-phase-bar">
          {PIPELINE_PHASES.map((p) => {
            const currentIdx = activeTask ? PIPELINE_PHASES.indexOf(activeTask.phase) : -1
            const idx = PIPELINE_PHASES.indexOf(p)
            const active = activeTask?.phase === p
            const done = currentIdx > idx || activeTask?.status === "completed"
            return (
              <span
                key={p}
                className={`fc-phase-pill ${active ? "fc-phase-pill--active" : done ? "fc-phase-pill--done" : ""}`}
              >
                {p}
              </span>
            )
          })}
        </div>

        {/* Pending Approval Banner */}
        {activeTask?.pendingApproval && (
          <div className="fc-alert fc-alert--error" style={{ margin: "10px 14px 0", justifyContent: "space-between" }}>
            <span>
              <strong>Approval needed:</strong> {activeTask.pendingApproval.title}
            </span>
            <button type="button" className="fc-btn fc-btn--sm fc-btn--primary" onClick={() => onOpenApproval(activeTask.pendingApproval!)}>
              Review & Approve
            </button>
          </div>
        )}

        {/* Execution Timeline & Stream */}
        <div className="fc-scroll" style={{ display: "grid", gap: 10, alignContent: "start" }}>
          {!activeTask ? (
            <div className="fc-empty-center">
              <FoxBuddy mood="idle" size={76} compact />
              <h2 style={{ margin: 0, fontSize: 20 }}>Agent Mode</h2>
              <p style={{ margin: 0, color: "var(--text-muted)", maxWidth: 420 }}>
                Give Fox a real engineering goal or run slash commands (<code>/plan</code>, <code>/code</code>, <code>/fix</code>, <code>/test</code>, <code>/review</code>, <code>/audit</code>, <code>/undo</code>).
              </p>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, justifyContent: "center", marginTop: 8 }}>
                {["/plan ", "/code ", "/audit", "/compact", "/test"].map((c) => (
                  <button key={c} type="button" className="fc-pill" onClick={() => setInput(c)}>
                    {c.trim()}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              <div className="fc-card">
                <div className="fc-section-label">Task Goal</div>
                <div style={{ fontWeight: 600 }}>{activeTask.prompt}</div>
              </div>

              {activeTask.timeline.map((step, i) => (
                <div key={i} className="fc-card" style={{ padding: "10px 12px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10.5, color: "var(--text-muted)", marginBottom: 4 }}>
                    <span className="fc-badge fc-badge--fox">{step.phase}</span>
                    <span>{new Date(step.at).toLocaleTimeString()}</span>
                  </div>
                  <div style={{ whiteSpace: "pre-wrap", fontSize: 12.2, lineHeight: 1.5 }}>{step.message}</div>
                </div>
              ))}

              {streamText && busy && (
                <div className="fc-card" style={{ borderColor: "var(--accent)" }}>
                  <div className="fc-section-label">Live Stream</div>
                  <div style={{ whiteSpace: "pre-wrap", fontSize: 12.2 }}>{streamText}</div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Slash Command Autocomplete */}
        {filteredCommands.length > 0 && (
          <div className="fc-slash-menu">
            {filteredCommands.map((cmd) => (
              <button
                key={cmd.command}
                type="button"
                className="fc-slash-item"
                onClick={() => setInput(`${cmd.command} `)}
              >
                <strong style={{ color: "var(--fox-soft)" }}>{cmd.command}</strong>
                <span style={{ color: "var(--text-muted)" }}>{cmd.description}</span>
              </button>
            ))}
          </div>
        )}

        <form onSubmit={submit} style={{ display: "flex", gap: 8, padding: 12, borderTop: "1px solid var(--border)", background: "var(--bg-elevated)" }}>
          <input
            className="fc-input"
            placeholder="Describe a task or type / for commands (/plan, /code, /fix, /test, /audit, /undo)..."
            value={input}
            onChange={(e) => setInput(e.target.value)}
          />
          <button type="submit" className="fc-btn fc-btn--primary" disabled={busy || !input.trim()}>
            <IconSend size={14} /> Run
          </button>
        </form>
      </section>

      {/* Right: Change Review & Checkpoint Rewind */}
      <aside className="fc-agent-review">
        <div className="fc-pane__head">
          <span>Changes & Review</span>
          {activeCheckpoint && (
            <button type="button" className="fc-btn fc-btn--sm" onClick={() => void onRewind(activeCheckpoint.id)}>
              Rewind All
            </button>
          )}
        </div>
        <div className="fc-scroll" style={{ display: "grid", gap: 8, alignContent: "start" }}>
          {!activeCheckpoint || activeCheckpoint.changes.length === 0 ? (
            <div style={{ color: "var(--text-muted)", fontSize: 12 }}>
              File diffs created by the agent appear here for Accept / Reject review.
            </div>
          ) : (
            activeCheckpoint.changes.map((ch) => (
              <div key={ch.path} className="fc-card" style={{ padding: 10, display: "grid", gap: 6 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                  <strong style={{ fontSize: 11.5, overflow: "hidden", textOverflow: "ellipsis" }}>{ch.path}</strong>
                  <span className={`fc-badge ${ch.status === "accepted" ? "fc-badge--ok" : ch.status === "rejected" ? "fc-badge--warn" : ""}`}>
                    {ch.status}
                  </span>
                </div>
                <pre className="fc-diff-mini">{ch.diff.slice(0, 700)}</pre>
                {ch.status === "applied" && (
                  <div style={{ display: "flex", gap: 6 }}>
                    <button type="button" className="fc-btn fc-btn--sm fc-btn--primary" onClick={() => void onReviewChange(activeCheckpoint.id, ch.path, "accept")}>
                      <IconCheck size={11} /> Accept
                    </button>
                    <button type="button" className="fc-btn fc-btn--sm fc-btn--danger" onClick={() => void onReviewChange(activeCheckpoint.id, ch.path, "reject")}>
                      <IconClose size={11} /> Reject
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </aside>
    </div>
  )
}

export default AgentModeView
