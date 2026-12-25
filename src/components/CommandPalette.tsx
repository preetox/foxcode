import React, { useEffect, useMemo, useState } from "react"
import { IconSearch } from "./Icons"

export interface CommandAction {
  id: string
  label: string
  category: string
  shortcut?: string
  run: () => void
}

interface CommandPaletteProps {
  open: boolean
  onClose: () => void
  actions: CommandAction[]
}

export function CommandPalette({ open, onClose, actions }: CommandPaletteProps) {
  const [query, setQuery] = useState("")
  const [selectedIndex, setSelectedIndex] = useState(0)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return actions
    return actions.filter(
      (a) => a.label.toLowerCase().includes(q) || a.category.toLowerCase().includes(q)
    )
  }, [actions, query])

  useEffect(() => {
    if (open) {
      setQuery("")
      setSelectedIndex(0)
    }
  }, [open])

  if (!open) return null

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      onClose()
    } else if (e.key === "ArrowDown") {
      e.preventDefault()
      setSelectedIndex((i) => (filtered.length ? (i + 1) % filtered.length : 0))
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      setSelectedIndex((i) => (filtered.length ? (i - 1 + filtered.length) % filtered.length : 0))
    } else if (e.key === "Enter" && filtered[selectedIndex]) {
      e.preventDefault()
      filtered[selectedIndex].run()
      onClose()
    }
  }

  return (
    <div className="fc-modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="Command Palette">
      <div className="fc-modal" onClick={(e) => e.stopPropagation()}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: "12px 14px",
            borderBottom: "1px solid var(--border)",
          }}
        >
          <IconSearch size={16} />
          <input
            autoFocus
            className="fc-input"
            style={{ border: "none", background: "transparent", padding: 0, boxShadow: "none" }}
            placeholder="Type a command or jump to a panel..."
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setSelectedIndex(0)
            }}
            onKeyDown={handleKeyDown}
          />
          <span className="fc-kbd">ESC</span>
        </div>

        <div style={{ maxHeight: 340, overflowY: "auto", padding: 8 }}>
          {filtered.length === 0 ? (
            <div style={{ padding: 20, textAlign: "center", color: "var(--text-muted)" }}>
              No matching commands.
            </div>
          ) : (
            filtered.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  item.run()
                  onClose()
                }}
                onMouseEnter={() => setSelectedIndex(idx)}
                style={{
                  width: "100%",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "9px 12px",
                  borderRadius: 8,
                  border: "none",
                  background: idx === selectedIndex ? "rgba(255, 107, 26, 0.16)" : "transparent",
                  color: idx === selectedIndex ? "var(--fox-soft)" : "var(--text)",
                  cursor: "pointer",
                  fontSize: 13,
                  textAlign: "left",
                }}
              >
                <span>
                  <span style={{ color: "var(--text-muted)", marginRight: 8, fontSize: 11 }}>
                    {item.category}
                  </span>
                  {item.label}
                </span>
                {item.shortcut && <span className="fc-kbd">{item.shortcut}</span>}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  )
}
