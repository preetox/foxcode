const path = require("path")
const fs = require("fs")

const SENSITIVE_PATTERNS = [
  /^\.env($|\.)/i,
  /\.pem$/i,
  /\.key$/i,
  /\.p12$/i,
  /\.pfx$/i,
  /\.jks$/i,
  /\.keystore$/i,
  /^id_rsa/i,
  /^id_ed25519/i,
  /credentials.*\.json$/i,
  /^\.npmrc$/i,
  /^\.pypirc$/i,
  /^\.git-credentials$/i,
]

const SECRET_REGEXES = [
  /\bsk-ant-[a-zA-Z0-9_-]{16,}\b/g,
  /\bsk-or-v1-[a-zA-Z0-9_-]{16,}\b/g,
  /\bsk-[a-zA-Z0-9_-]{20,}\b/g,
  /\bAIza[0-9A-Za-z_-]{30,}\b/g,
  /\bgh[pousr]_[A-Za-z0-9_]{20,}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /(Bearer\s+)[A-Za-z0-9._~+/=-]{16,}/gi,
  /([?&]key=)[^&\s"']{10,}/gi,
]

const HIGH_RISK_COMMANDS = [
  { pattern: /\brm\s+(-[a-zA-Z]*r[a-zA-Z]*f|-[a-zA-Z]*f[a-zA-Z]*r|--recursive)\b/i, reason: "Recursive forced deletion" },
  { pattern: /\bremove-item\b.*(-recurse|-force)/i, reason: "Recursive/forced PowerShell deletion" },
  { pattern: /\b(del|erase)\b.*\/[sq]/i, reason: "Silent/recursive Windows file deletion" },
  { pattern: /\b(rmdir|rd)\b.*\/s/i, reason: "Recursive directory deletion" },
  { pattern: /\bformat\s+[a-z]:/i, reason: "Disk formatting command" },
  { pattern: /\b(mkfs|dd\s+if=|shutdown|reboot|diskpart)\b/i, reason: "System/disk-level destructive command" },
  { pattern: /\bgit\s+push\b.*(--force|-f\b)/i, reason: "Force push rewrites remote history" },
  { pattern: /\bgit\s+reset\s+--hard\b/i, reason: "Hard reset discards uncommitted work" },
  { pattern: /\b(curl|wget|irm|iwr)\b.*\|\s*(sh|bash|zsh|pwsh|powershell|iex)\b/i, reason: "Piping remote script directly into shell" },
  { pattern: /\b(npm\s+publish|wrangler\s+deploy|vercel\s+--prod)\b/i, reason: "Public publishing / production deployment" },
  { pattern: /\b(cat|type|get-content)\b.*(\.env|id_rsa|\.pem|\.key|credentials)/i, reason: "Reads sensitive credential file" },
]

const MEDIUM_RISK_COMMANDS = [
  { pattern: /\b(npm|pnpm|yarn)\s+(install|add|uninstall|remove)\b/i, reason: "Modifies project dependencies" },
  { pattern: /\bgit\s+(commit|push|pull|merge|rebase|checkout\s+-b|branch\s+-D)\b/i, reason: "Modifies Git repository state" },
  { pattern: /\bpip\s+install\b/i, reason: "Installs Python packages" },
  { pattern: /\bcargo\s+(add|install)\b/i, reason: "Installs Rust dependencies" },
]

function isSensitiveFile(relPath) {
  const base = path.basename(String(relPath || ""))
  return SENSITIVE_PATTERNS.some((re) => re.test(base))
}

function resolveSafeProjectPath(rootDir, relPath) {
  if (!rootDir) {
    throw new Error("No project folder selected.")
  }
  const raw = String(relPath || "")
  if (raw.includes("\0")) {
    throw new Error("Invalid path containing null byte.")
  }
  const cleaned = raw.replace(/^[/\\]+/, "")
  const resolvedRoot = path.resolve(rootDir)
  const resolvedTarget = path.resolve(resolvedRoot, cleaned)
  const rel = path.relative(resolvedRoot, resolvedTarget)
  if (rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new Error("Access denied: path escapes the active project workspace.")
  }
  // Symlink escape guard when target already exists
  try {
    if (fs.existsSync(resolvedTarget)) {
      const realRoot = fs.realpathSync(resolvedRoot)
      const realTarget = fs.realpathSync(resolvedTarget)
      const realRel = path.relative(realRoot, realTarget)
      if (realRel.startsWith("..") || path.isAbsolute(realRel)) {
        throw new Error("Access denied: symlink target escapes the active project workspace.")
      }
    }
  } catch (err) {
    if (String(err.message).startsWith("Access denied:")) throw err
  }
  return { resolvedTarget, relativePath: rel.replace(/\\/g, "/") }
}

function redactSecrets(input) {
  let out = String(input ?? "")
  for (const re of SECRET_REGEXES) {
    out = out.replace(re, (_match, prefix) => {
      if (typeof prefix === "string" && (prefix.toLowerCase().startsWith("bearer") || prefix.includes("key="))) {
        return `${prefix}[REDACTED]`
      }
      return "[REDACTED]"
    })
  }
  return out
}

function classifyCommand(command) {
  const cmd = String(command || "").trim()
  for (const rule of HIGH_RISK_COMMANDS) {
    if (rule.pattern.test(cmd)) {
      return { risk: "high", reason: rule.reason }
    }
  }
  for (const rule of MEDIUM_RISK_COMMANDS) {
    if (rule.pattern.test(cmd)) {
      return { risk: "medium", reason: rule.reason }
    }
  }
  return { risk: "low", reason: "Standard local command" }
}

function validateEndpointUrl(rawUrl) {
  const trimmed = String(rawUrl || "").trim()
  if (!trimmed) {
    throw new Error("Please enter an API endpoint URL.")
  }
  let parsed
  try {
    parsed = new URL(trimmed)
  } catch {
    throw new Error("Invalid endpoint URL. Example: https://api.openai.com/v1")
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("Only http:// and https:// endpoints are allowed.")
  }
  if (parsed.username || parsed.password) {
    throw new Error("Do not embed credentials inside the URL. Use the API Key field instead.")
  }
  const isLoopback =
    parsed.hostname === "localhost" ||
    parsed.hostname === "127.0.0.1" ||
    parsed.hostname === "::1"
  if (parsed.protocol === "http:" && !isLoopback) {
    throw new Error("Remote endpoints must use HTTPS to protect your API key. HTTP is only allowed for localhost.")
  }
  return parsed.toString().replace(/\/+$/, "")
}

function isSafeExternalUrl(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || ""))
    return parsed.protocol === "https:" || parsed.protocol === "http:"
  } catch {
    return false
  }
}

function maskKey(key) {
  const k = String(key || "")
  if (!k) return ""
  if (k.length <= 8) return "••••••••"
  return `${k.slice(0, 4)}••••${k.slice(-4)}`
}

module.exports = {
  isSensitiveFile,
  resolveSafeProjectPath,
  redactSecrets,
  classifyCommand,
  validateEndpointUrl,
  isSafeExternalUrl,
  maskKey,
}
