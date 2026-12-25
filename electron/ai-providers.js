const { validateEndpointUrl, redactSecrets } = require("./security")

const PROVIDER_METADATA = {
  openai: { label: "OpenAI", defaultBaseUrl: "https://api.openai.com/v1", authScheme: "bearer", defaultModel: "gpt-4o-mini" },
  anthropic: { label: "Anthropic (Claude)", defaultBaseUrl: "https://api.anthropic.com/v1", authScheme: "x-api-key", defaultModel: "claude-sonnet-4-20250514" },
  gemini: { label: "Google Gemini", defaultBaseUrl: "https://generativelanguage.googleapis.com/v1beta", authScheme: "query-key", defaultModel: "gemini-2.0-flash" },
  openrouter: { label: "OpenRouter", defaultBaseUrl: "https://openrouter.ai/api/v1", authScheme: "bearer", defaultModel: "openai/gpt-4o-mini" },
  groq: { label: "Groq", defaultBaseUrl: "https://api.groq.com/openai/v1", authScheme: "bearer", defaultModel: "llama-3.3-70b-versatile" },
  deepseek: { label: "DeepSeek", defaultBaseUrl: "https://api.deepseek.com/v1", authScheme: "bearer", defaultModel: "deepseek-chat" },
  ollama: { label: "Ollama (Local)", defaultBaseUrl: "http://localhost:11434", authScheme: "none", defaultModel: "llama3.2" },
  lmstudio: { label: "LM Studio (Local)", defaultBaseUrl: "http://localhost:1234/v1", authScheme: "none", defaultModel: "local-model" },
  openai_compatible: { label: "OpenAI-Compatible API", defaultBaseUrl: "https://api.openai.com/v1", authScheme: "bearer", defaultModel: "" },
}

function getCapabilities(kind, modelId = "") {
  const m = String(modelId || "").toLowerCase()
  const contextWindow = m.includes("claude")
    ? 200000
    : m.includes("gemini-2") || m.includes("gemini-1.5")
    ? 1000000
    : m.includes("gpt-4.1")
    ? 1000000
    : m.includes("gpt-4o") || m.includes("o3") || m.includes("o4")
    ? 128000
    : m.includes("llama-3.3")
    ? 128000
    : kind === "ollama"
    ? 32768
    : 64000

  return {
    supportsStreaming: kind !== "gemini",
    supportsTools: kind === "openai" || kind === "anthropic" || kind === "openrouter" || kind === "groq" || kind === "deepseek" || kind === "openai_compatible" || kind === "lmstudio",
    contextWindow,
  }
}

function detectProviderFromInput(rawBaseUrl, rawApiKey) {
  const urlStr = String(rawBaseUrl || "").trim().toLowerCase()
  const keyStr = String(rawApiKey || "").trim()

  if (!urlStr) {
    if (keyStr.startsWith("sk-ant-")) return { kind: "anthropic", ...PROVIDER_METADATA.anthropic }
    if (keyStr.startsWith("sk-or-")) return { kind: "openrouter", ...PROVIDER_METADATA.openrouter }
    if (keyStr.startsWith("AIza")) return { kind: "gemini", ...PROVIDER_METADATA.gemini }
    if (keyStr.startsWith("gsk_")) return { kind: "groq", ...PROVIDER_METADATA.groq }
    return { kind: "openai", ...PROVIDER_METADATA.openai }
  }

  if (urlStr.includes("anthropic.com")) return { kind: "anthropic", ...PROVIDER_METADATA.anthropic }
  if (urlStr.includes("generativelanguage.googleapis.com")) return { kind: "gemini", ...PROVIDER_METADATA.gemini }
  if (urlStr.includes("openrouter.ai")) return { kind: "openrouter", ...PROVIDER_METADATA.openrouter }
  if (urlStr.includes("api.groq.com")) return { kind: "groq", ...PROVIDER_METADATA.groq }
  if (urlStr.includes("api.deepseek.com")) return { kind: "deepseek", ...PROVIDER_METADATA.deepseek }
  if (urlStr.includes(":11434") || urlStr.includes("ollama")) return { kind: "ollama", ...PROVIDER_METADATA.ollama }
  if (urlStr.includes(":1234")) return { kind: "lmstudio", ...PROVIDER_METADATA.lmstudio }
  if (urlStr.includes("api.openai.com")) return { kind: "openai", ...PROVIDER_METADATA.openai }
  return { kind: "openai_compatible", ...PROVIDER_METADATA.openai_compatible }
}

function normalizeBaseUrl(rawUrl, kind) {
  const clean = validateEndpointUrl(rawUrl || PROVIDER_METADATA[kind]?.defaultBaseUrl)
  if (kind === "openai" || kind === "openrouter" || kind === "groq" || kind === "deepseek" || kind === "lmstudio") {
    if (!/\/v\d+$/.test(clean) && !clean.includes("/api/v")) return `${clean}/v1`
  }
  if (kind === "anthropic" && !clean.endsWith("/v1")) return `${clean}/v1`
  if (kind === "ollama") return clean.replace(/\/v1$/, "")
  return clean
}

function pickBestModel(kind, modelIds) {
  if (!Array.isArray(modelIds) || modelIds.length === 0) {
    return PROVIDER_METADATA[kind]?.defaultModel || ""
  }
  const preferredOrder = {
    anthropic: ["claude-sonnet-4", "claude-3-7-sonnet", "claude-3-5-sonnet", "claude-3-5-haiku"],
    openai: ["gpt-4.1", "gpt-4o", "gpt-4o-mini", "o4-mini", "o3-mini"],
    gemini: ["gemini-2.5-pro", "gemini-2.5-flash", "gemini-2.0-flash", "gemini-1.5-pro"],
    openrouter: ["anthropic/claude-sonnet-4", "anthropic/claude-3.5-sonnet", "openai/gpt-4o", "openai/gpt-4o-mini"],
    groq: ["llama-3.3-70b-versatile", "qwen-2.5-coder", "llama-3.1-8b-instant"],
    deepseek: ["deepseek-chat", "deepseek-coder", "deepseek-reasoner"],
    ollama: ["qwen2.5-coder", "deepseek-coder", "codellama", "llama3.2", "llama3.1"],
    lmstudio: [],
    openai_compatible: ["gpt-4o", "gpt-4o-mini", "claude-3-5-sonnet", "qwen", "coder", "llama"],
  }
  const ignore = ["embedding", "whisper", "tts", "dall-e", "image", "moderation", "audio", "realtime", "babbage", "davinci"]
  const usable = modelIds.filter((id) => !ignore.some((bad) => id.toLowerCase().includes(bad)))
  const pool = usable.length > 0 ? usable : modelIds
  const prefs = preferredOrder[kind] || []
  for (const token of prefs) {
    const t = token.toLowerCase()
    const exact = pool.find((id) => id.toLowerCase() === t)
    if (exact) return exact
    const hit = pool.find((id) => {
      const lower = id.toLowerCase()
      return lower.includes(t) && (t.includes("mini") || !lower.includes("-mini"))
    })
    if (hit) return hit
  }
  return pool[0]
}

function friendlyFetchError(err, status, bodyText) {
  const code = err?.cause?.code || err?.code || ""
  const msg = redactSecrets(err?.message || bodyText || "")

  if (/CERT|SSL|TLS|UNABLE_TO_VERIFY|SELF_SIGNED/i.test(`${code} ${msg}`)) {
    return "TLS/SSL certificate verification failed. FOXCODE never disables certificate verification. Check your system clock, proxy, or trusted root CA."
  }
  if (code === "ENOTFOUND" || /getaddrinfo/i.test(msg)) {
    return "Host could not be found. Double-check the API Endpoint / Base URL and your internet connection."
  }
  if (code === "ECONNREFUSED") {
    return "Connection refused. If using a local server (Ollama/LM Studio), make sure it is running first."
  }
  if (err?.name === "AbortError") {
    return "Request was cancelled."
  }
  if (err?.name === "TimeoutError" || /timeout/i.test(msg)) {
    return "The endpoint timed out before responding. Check connectivity or try again."
  }
  if (status === 401) {
    return "Authentication failed (401). Your API key was rejected — double-check the key and try again."
  }
  if (status === 403) {
    return "Access denied (403). Your key may lack permission or the endpoint blocked this request."
  }
  if (status === 404) {
    return "Endpoint path not found (404). Make sure the Base URL points to the API root (for example https://api.openai.com/v1)."
  }
  if (status === 429) {
    return "Rate limit or quota reached (429). Wait a moment or check billing/limits with your provider."
  }
  if (status >= 500) {
    return `The provider returned a server error (HTTP ${status}). Try again shortly.`
  }
  return msg ? `Connection error: ${msg.slice(0, 180)}` : "Could not connect to the AI provider."
}

async function fetchWithRetry(url, options, { retries = 2, signal } = {}) {
  let attempt = 0
  while (true) {
    const res = await fetch(url, { ...options, signal: signal || options.signal })
    if ((res.status === 429 || res.status >= 500) && attempt < retries && !signal?.aborted) {
      attempt++
      const retryAfter = Number(res.headers.get("retry-after") || 0)
      const waitMs = retryAfter > 0 ? Math.min(retryAfter * 1000, 4000) : 350 * Math.pow(2, attempt)
      await new Promise((r) => setTimeout(r, waitMs))
      continue
    }
    return res
  }
}

async function listAvailableModels(kind, baseUrl, apiKey, timeoutMs = 10000) {
  const headers = { "Content-Type": "application/json" }
  if (kind === "anthropic") {
    if (apiKey) headers["x-api-key"] = apiKey
    headers["anthropic-version"] = "2023-06-01"
    const res = await fetch(`${baseUrl}/models`, { headers, signal: AbortSignal.timeout(timeoutMs) })
    const text = await res.text()
    if (!res.ok) return { ok: false, status: res.status, text, models: [] }
    const data = JSON.parse(text)
    return { ok: true, status: res.status, models: (data.data || []).map((m) => m.id).filter(Boolean) }
  }
  if (kind === "gemini") {
    const res = await fetch(`${baseUrl}/models?key=${encodeURIComponent(apiKey)}`, {
      signal: AbortSignal.timeout(timeoutMs),
    })
    const text = await res.text()
    if (!res.ok) return { ok: false, status: res.status, text, models: [] }
    const data = JSON.parse(text)
    const models = (data.models || [])
      .filter((m) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes("generateContent"))
      .map((m) => String(m.name || "").replace(/^models\//, ""))
      .filter(Boolean)
    return { ok: true, status: res.status, models }
  }
  if (kind === "ollama") {
    const res = await fetch(`${baseUrl}/api/tags`, { signal: AbortSignal.timeout(timeoutMs) })
    const text = await res.text()
    if (!res.ok) return { ok: false, status: res.status, text, models: [] }
    const data = JSON.parse(text)
    return { ok: true, status: res.status, models: (data.models || []).map((m) => m.name).filter(Boolean) }
  }
  if (apiKey) headers["Authorization"] = `Bearer ${apiKey}`
  const res = await fetch(`${baseUrl}/models`, { headers, signal: AbortSignal.timeout(timeoutMs) })
  const text = await res.text()
  if (!res.ok) return { ok: false, status: res.status, text, models: [] }
  const data = JSON.parse(text)
  const list = Array.isArray(data.data) ? data.data : Array.isArray(data.models) ? data.models : []
  return { ok: true, status: res.status, models: list.map((m) => m.id || m.name).filter(Boolean) }
}

async function validateAndConfigureProvider({ baseUrl, apiKey, customName }) {
  const key = String(apiKey || "").trim()
  const detected = detectProviderFromInput(baseUrl, key)
  if (detected.authScheme !== "none" && !key) {
    return { ok: false, error: `Please enter your ${detected.label} API key.` }
  }

  let normalizedUrl
  try {
    normalizedUrl = normalizeBaseUrl(baseUrl || detected.defaultBaseUrl, detected.kind)
  } catch (err) {
    return { ok: false, error: err.message }
  }

  try {
    let modelResult
    try {
      modelResult = await listAvailableModels(detected.kind, normalizedUrl, key, 10000)
    } catch (err) {
      return { ok: false, error: friendlyFetchError(err) }
    }

    if (!modelResult.ok && (modelResult.status === 401 || modelResult.status === 403)) {
      return { ok: false, error: friendlyFetchError(null, modelResult.status, modelResult.text) }
    }

    const models = modelResult.models || []
    const selectedModel = pickBestModel(detected.kind, models)
    if (!selectedModel) {
      return {
        ok: false,
        error:
          detected.kind === "ollama"
            ? "Ollama is running, but no models are installed yet. Run 'ollama pull qwen2.5-coder' first."
            : "No compatible chat model was reported by this endpoint.",
      }
    }

    const ping = await sendChat({
      profile: {
        kind: detected.kind,
        baseUrl: normalizedUrl,
        modelId: selectedModel,
        authScheme: detected.authScheme,
      },
      apiKey: key,
      messages: [{ role: "user", content: "Reply with OK." }],
      maxTokens: 16,
      timeoutMs: 15000,
    })

    if (!ping.ok) return { ok: false, error: ping.error }

    const capabilities = getCapabilities(detected.kind, selectedModel)
    return {
      ok: true,
      provider: {
        name: customName || detected.label,
        kind: detected.kind,
        baseUrl: normalizedUrl,
        modelId: selectedModel,
        authScheme: detected.authScheme,
        availableModels: models.slice(0, 25),
        capabilities,
        status: "healthy",
      },
      message: `Connected to ${detected.label} using ${selectedModel}.`,
    }
  } catch (err) {
    return { ok: false, error: friendlyFetchError(err) }
  }
}

async function sendChat({ profile, apiKey, messages, tools, maxTokens = 2048, timeoutMs = 45000, signal, onToken, retries = 2 }) {
  const baseUrl = String(profile.baseUrl || PROVIDER_METADATA[profile.kind]?.defaultBaseUrl || "").replace(/\/+$/, "")
  const headers = {
    "Content-Type": "application/json",
    ...(profile.customHeaders || {}),
  }

  const combinedSignal = signal
    ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)])
    : AbortSignal.timeout(timeoutMs)

  try {
    if (profile.kind === "anthropic") {
      if (apiKey) headers["x-api-key"] = apiKey
      headers["anthropic-version"] = "2023-06-01"
      const systemMsg = messages.find((m) => m.role === "system")?.content
      const body = {
        model: profile.modelId,
        max_tokens: maxTokens,
        ...(systemMsg ? { system: systemMsg } : {}),
        messages: messages
          .filter((m) => m.role !== "system")
          .map((m) => ({
            role: m.role === "assistant" ? "assistant" : "user",
            content: m.content,
          })),
      }
      if (Array.isArray(tools) && tools.length > 0) {
        body.tools = tools.map((t) => ({
          name: t.name,
          description: t.description,
          input_schema: t.parameters,
        }))
      }
      const res = await fetchWithRetry(
        `${baseUrl}/messages`,
        { method: "POST", headers, body: JSON.stringify(body) },
        { retries, signal: combinedSignal }
      )
      const text = await res.text()
      if (!res.ok) return { ok: false, error: friendlyFetchError(null, res.status, text) }
      const data = JSON.parse(text)
      const textParts = []
      const toolCalls = []
      for (const block of data.content || []) {
        if (block.type === "text" && block.text) {
          textParts.push(block.text)
          onToken?.(block.text)
        }
        if (block.type === "tool_use") {
          toolCalls.push({ id: block.id, name: block.name, args: block.input || {} })
        }
      }
      return { ok: true, reply: textParts.join("\n"), toolCalls, model: data.model || profile.modelId, usage: data.usage }
    }

    if (profile.kind === "gemini") {
      const endpoint = `${baseUrl}/models/${encodeURIComponent(profile.modelId)}:generateContent?key=${encodeURIComponent(apiKey)}`
      const systemText = messages.find((m) => m.role === "system")?.content
      const body = {
        ...(systemText ? { systemInstruction: { parts: [{ text: systemText }] } } : {}),
        contents: messages
          .filter((m) => m.role !== "system")
          .map((m) => ({
            role: m.role === "assistant" ? "model" : "user",
            parts: [{ text: typeof m.content === "string" ? m.content : JSON.stringify(m.content) }],
          })),
      }
      const res = await fetchWithRetry(
        endpoint,
        { method: "POST", headers, body: JSON.stringify(body) },
        { retries, signal: combinedSignal }
      )
      const text = await res.text()
      if (!res.ok) return { ok: false, error: friendlyFetchError(null, res.status, text) }
      const data = JSON.parse(text)
      const reply = data.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || ""
      if (reply) onToken?.(reply)
      return { ok: true, reply, toolCalls: [], model: profile.modelId }
    }

    if (profile.kind === "ollama") {
      const useStream = typeof onToken === "function" && (!tools || tools.length === 0)
      const res = await fetchWithRetry(
        `${baseUrl}/api/chat`,
        {
          method: "POST",
          headers,
          body: JSON.stringify({ model: profile.modelId, messages, stream: useStream }),
        },
        { retries, signal: combinedSignal }
      )
      if (!res.ok) {
        return { ok: false, error: friendlyFetchError(null, res.status, await res.text()) }
      }
      if (useStream && res.body) {
        let reply = ""
        const reader = res.body.getReader()
        const decoder = new TextDecoder()
        let buf = ""
        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          buf += decoder.decode(value, { stream: true })
          const lines = buf.split("\n")
          buf = lines.pop() || ""
          for (const line of lines) {
            if (!line.trim()) continue
            try {
              const obj = JSON.parse(line)
              const delta = obj.message?.content || ""
              if (delta) {
                reply += delta
                onToken(delta)
              }
            } catch {}
          }
        }
        return { ok: true, reply, toolCalls: [], model: profile.modelId }
      }
      const data = JSON.parse(await res.text())
      return { ok: true, reply: data.message?.content || "", toolCalls: [], model: data.model || profile.modelId }
    }

    // OpenAI / OpenRouter / Groq / DeepSeek / LM Studio / OpenAI-compatible
    if (apiKey && profile.authScheme !== "none") {
      headers["Authorization"] = `Bearer ${apiKey}`
    }
    const useStream = typeof onToken === "function" && (!tools || tools.length === 0)
    const body = {
      model: profile.modelId,
      messages,
      max_tokens: maxTokens,
      temperature: 0.2,
      ...(useStream ? { stream: true } : {}),
    }
    if (Array.isArray(tools) && tools.length > 0) {
      body.tools = tools.map((t) => ({
        type: "function",
        function: { name: t.name, description: t.description, parameters: t.parameters },
      }))
    }
    const res = await fetchWithRetry(
      `${baseUrl}/chat/completions`,
      { method: "POST", headers, body: JSON.stringify(body) },
      { retries, signal: combinedSignal }
    )
    if (!res.ok) {
      return { ok: false, error: friendlyFetchError(null, res.status, await res.text()) }
    }
    if (useStream && res.body && (res.headers.get("content-type") || "").includes("text/event-stream")) {
      let reply = ""
      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buf = ""
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buf += decoder.decode(value, { stream: true })
        const lines = buf.split("\n")
        buf = lines.pop() || ""
        for (const rawLine of lines) {
          const line = rawLine.trim()
          if (!line.startsWith("data:")) continue
          const payload = line.slice(5).trim()
          if (payload === "[DONE]") continue
          try {
            const parsed = JSON.parse(payload)
            const delta = parsed.choices?.[0]?.delta?.content || ""
            if (delta) {
              reply += delta
              onToken(delta)
            }
          } catch {}
        }
      }
      return { ok: true, reply, toolCalls: [], model: profile.modelId }
    }
    const data = JSON.parse(await res.text())
    const msg = data.choices?.[0]?.message || {}
    const toolCalls = (msg.tool_calls || []).map((tc) => {
      let args = {}
      try {
        args = JSON.parse(tc.function?.arguments || "{}")
      } catch {}
      return { id: tc.id, name: tc.function?.name || "", args }
    })
    if (msg.content && onToken) onToken(msg.content)
    return {
      ok: true,
      reply: msg.content || "",
      toolCalls,
      model: data.model || profile.modelId,
      usage: data.usage,
    }
  } catch (err) {
    return { ok: false, error: friendlyFetchError(err) }
  }
}

async function detectLocalServers() {
  const out = {
    ollama: { running: false, models: [] },
    lmstudio: { running: false, models: [] },
  }
  try {
    const res = await listAvailableModels("ollama", "http://localhost:11434", "", 1800)
    if (res.ok) out.ollama = { running: true, models: res.models }
  } catch {}
  try {
    const res = await listAvailableModels("lmstudio", "http://localhost:1234/v1", "", 1800)
    if (res.ok) out.lmstudio = { running: true, models: res.models }
  } catch {}
  return out
}

module.exports = {
  PROVIDER_METADATA,
  getCapabilities,
  detectProviderFromInput,
  normalizeBaseUrl,
  pickBestModel,
  friendlyFetchError,
  listAvailableModels,
  validateAndConfigureProvider,
  sendChat,
  detectLocalServers,
}
