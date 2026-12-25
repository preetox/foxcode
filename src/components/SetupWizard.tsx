import React, { useEffect, useState } from "react"
import FoxBuddy from "./FoxBuddy"
import type { ProviderProfile } from "../types"
import { IconCheck, IconClose, IconShield } from "./Icons"

interface SetupWizardProps {
  open: boolean
  onClose: () => void
  onConnected: (provider: ProviderProfile, message: string) => void
  allowDismiss?: boolean
}

const QUICK_ENDPOINTS = [
  { label: "OpenAI", url: "https://api.openai.com/v1", needsKey: true },
  { label: "Claude", url: "https://api.anthropic.com/v1", needsKey: true },
  { label: "Gemini", url: "https://generativelanguage.googleapis.com/v1beta", needsKey: true },
  { label: "OpenRouter", url: "https://openrouter.ai/api/v1", needsKey: true },
  { label: "Ollama (Local)", url: "http://localhost:11434", needsKey: false },
]

export function SetupWizard({ open, onClose, onConnected, allowDismiss = true }: SetupWizardProps) {
  const api = window.foxcode
  const [baseUrl, setBaseUrl] = useState("https://api.openai.com/v1")
  const [apiKey, setApiKey] = useState("")
  const [detectedLabel, setDetectedLabel] = useState("OpenAI")
  const [validating, setValidating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    const u = baseUrl.toLowerCase()
    const k = apiKey.trim()
    const instant = u.includes("anthropic.com") || k.startsWith("sk-ant-")
      ? "Anthropic (Claude)"
      : u.includes("generativelanguage.googleapis.com") || k.startsWith("AIza")
      ? "Google Gemini"
      : u.includes("openrouter.ai") || k.startsWith("sk-or-")
      ? "OpenRouter"
      : u.includes("api.groq.com") || k.startsWith("gsk_")
      ? "Groq"
      : u.includes("api.deepseek.com")
      ? "DeepSeek"
      : u.includes(":11434") || u.includes("ollama")
      ? "Ollama (Local)"
      : u.includes(":1234")
      ? "LM Studio (Local)"
      : u.includes("api.openai.com")
      ? "OpenAI"
      : "OpenAI-Compatible API"
    setDetectedLabel(instant)

    if (!api) return
    let active = true
    const t = setTimeout(async () => {
      try {
        const meta = await api.detectProviderMeta(baseUrl, apiKey)
        if (active) setDetectedLabel(meta.label)
      } catch {}
    }, 180)
    return () => {
      active = false
      clearTimeout(t)
    }
  }, [baseUrl, apiKey, open, api])

  if (!open) return null

  const needsKey = !baseUrl.includes(":11434") && !baseUrl.includes(":1234")

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!api) {
      setError("Connect via the FOXCODE desktop app to validate and encrypt credentials securely.")
      return
    }
    setError(null)
    setSuccessMsg(null)
    setValidating(true)

    try {
      const res = await api.validateAndSaveProvider({ baseUrl, apiKey })
      setValidating(false)
      if (!res.ok || !res.provider) {
        setError(res.error || "Could not validate your credentials. Please double-check them.")
        return
      }
      setSuccessMsg(res.message || "Connected securely.")
      setApiKey("")
      setTimeout(() => {
        onConnected(res.provider!, res.message || "Provider connected.")
        onClose()
      }, 650)
    } catch (err) {
      setValidating(false)
      setError((err as Error).message || "Unexpected connection error.")
    }
  }

  return (
    <div className="fc-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="setup-wizard-title">
      <div className="fc-wizard-card" onClick={(e) => e.stopPropagation()}>
        <div className="fc-wizard-head">
          <FoxBuddy
            mood={validating ? "thinking" : error ? "error" : successMsg ? "happy" : "idle"}
            size={52}
            statusText={
              validating
                ? "Verifying endpoint, TLS & available models..."
                : successMsg
                ? "Ready to code together!"
                : `Auto-detected: ${detectedLabel}`
            }
          />
          {allowDismiss && (
            <button type="button" className="fc-icon-btn" onClick={onClose} aria-label="Close setup wizard">
              <IconClose size={16} />
            </button>
          )}
        </div>

        <h2 id="setup-wizard-title" className="fc-wizard-title">
          Connect your AI provider
        </h2>
        <p className="fc-wizard-sub">
          Enter your API endpoint and key. FOXCODE automatically detects the provider, picks the best available model, and stores your key in your OS vault.
        </p>

        <div className="fc-quick-pills" aria-label="Quick provider presets">
          {QUICK_ENDPOINTS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              className={`fc-pill ${baseUrl === preset.url ? "fc-pill--active" : ""}`}
              onClick={() => {
                setBaseUrl(preset.url)
                setError(null)
              }}
            >
              {preset.label}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="fc-wizard-form">
          <label className="fc-field">
            <span>API Endpoint / Base URL</span>
            <input
              type="url"
              className="fc-input"
              placeholder="https://api.openai.com/v1"
              value={baseUrl}
              onChange={(e) => {
                setBaseUrl(e.target.value)
                setError(null)
              }}
              required
            />
          </label>

          <label className="fc-field">
            <span>API Key {needsKey ? "" : "(Optional for local models)"}</span>
            <input
              type="password"
              className="fc-input"
              placeholder={needsKey ? "sk-..." : "Leave empty for Ollama / LM Studio"}
              value={apiKey}
              onChange={(e) => {
                setApiKey(e.target.value)
                setError(null)
              }}
              autoComplete="off"
              required={needsKey}
            />
          </label>

          <div className="fc-security-note">
            <IconShield size={14} />
            <span>
              Encrypted locally with your OS credential vault. TLS certificate verification is strictly enforced. Never uploaded or logged.
            </span>
          </div>

          {error && <div className="fc-alert fc-alert--error">{error}</div>}
          {successMsg && (
            <div className="fc-alert fc-alert--ok">
              <IconCheck size={14} /> {successMsg}
            </div>
          )}

          <div className="fc-wizard-actions">
            {allowDismiss && (
              <button type="button" className="fc-btn" onClick={onClose} disabled={validating}>
                Set up later
              </button>
            )}
            <button type="submit" className="fc-btn fc-btn--primary" disabled={validating}>
              {validating ? "Validating..." : "Validate & Connect"}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export default SetupWizard
