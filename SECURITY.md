# Security Policy

FOXCODE is designed with a local-first, least-privilege desktop security architecture.

## Security Guarantees

- **Renderer Isolation:** `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`. The renderer communicates exclusively through a narrow `contextBridge` API (`src/preload.js`).
- **Credential Vaulting:** API keys and GitHub tokens are encrypted locally using Electron `safeStorage` (Windows DPAPI, macOS Keychain, Linux Secret Service). If an OS vault is unavailable, storage explicitly flags fallback mode rather than claiming encryption. Secrets are never written to `localStorage`, exported settings, logs, or source control.
- **Strict TLS Verification:** All HTTPS connections enforce standard certificate validation. FOXCODE never disables `rejectUnauthorized` or installs untrusted root certificates. Remote non-localhost `http://` endpoints are rejected.
- **Workspace Confinement:** File reads, writes, searches, and deletions are confined to the active project root using `path.relative` checks and `fs.realpathSync` symlink guards. Sensitive files (`.env*`, `*.pem`, `*.key`, `credentials*.json`, etc.) are blocked unless explicitly enabled in Settings.
- **Command Risk Guards:** Potentially destructive or publishing shell commands (`rm -rf`, `Remove-Item -Recurse -Force`, `git push --force`, `npm publish`, piped remote scripts, etc.) require explicit user confirmation regardless of autonomy mode.
- **Secret Redaction:** Common API key and token formats (`sk-*`, `sk-ant-*`, `AIza*`, `ghp_*`, `github_pat_*`, `Bearer` tokens, `?key=` query strings) are redacted from terminal logs, task history, and project memory.
- **Atomic Persistence & Backups:** Application state is written atomically (`.tmp` then rename), and file overwrites/deletions create local backup snapshots before modifying disk.
- **Zero Telemetry:** FOXCODE collects no analytics or telemetry and never uploads project files to FOXCODE-owned servers. External AI requests go solely to the endpoint the user configured.

## Reporting a Vulnerability

If you discover a security vulnerability in FOXCODE, please open a private security advisory on GitHub at:
https://github.com/preetox/foxcode/security/advisories

Please do not disclose secrets, tokens, or active exploit payloads in public issues.
