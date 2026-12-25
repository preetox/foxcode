<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/foxcode-banner-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="./assets/foxcode-banner-light.svg" />
  <img src="./assets/foxcode-banner-dark.svg" alt="FOXCODE — Your AI. Your Machine. Your Rules." width="100%" />
</picture>

<br />

<p>A free, open-source, local-first AI coding desktop environment featuring <strong>Fox</strong> — your animated coding buddy.</p>

[![License: MIT](https://img.shields.io/badge/License-MIT-ff6b1a.svg?style=for-the-badge)](./LICENSE)
[![Release](https://img.shields.io/github/v/release/preetox/foxcode?style=for-the-badge&color=ff6b1a&label=Download)](https://github.com/preetox/foxcode/releases/latest)
[![Electron](https://img.shields.io/badge/Electron-32-47848F?style=for-the-badge&logo=electron&logoColor=white)](https://www.electronjs.org/)
[![React](https://img.shields.io/badge/React-18-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Monaco Editor](https://img.shields.io/badge/Editor-Monaco-007ACC?style=for-the-badge&logo=visualstudiocode&logoColor=white)](https://microsoft.github.io/monaco-editor/)

</div>

---

## Why FOXCODE?

**No mandatory account. No cloud lock-in. No telemetry.**

FOXCODE runs directly on your machine with a calm, minimal desktop interface built around **Fox**, an animated coding assistant that helps you write, explain, debug, and verify code while keeping you in complete control.

<div align="center">

| Dark Icon | Light Icon | Animated Fox Mark |
| :---: | :---: | :---: |
| <img src="./assets/foxcode-icon.svg" alt="FOXCODE Dark Icon" width="84" height="84" /> | <img src="./assets/foxcode-icon-light.svg" alt="FOXCODE Light Icon" width="84" height="84" /> | <img src="./assets/foxcode-mark.svg" alt="FOXCODE Animated Mark" width="84" height="84" /> |

</div>

---

## Three Primary Modes

- **Agent Mode** — Autonomous development loop (`UNDERSTAND → PLAN → INSPECT → EXECUTE → OBSERVE → VERIFY → FIX → COMPLETE`) with streaming responses, live Fox companion, approval gates, 12 slash commands (`/plan`, `/code`, `/fix`, `/debug`, `/test`, `/review`, `/explain`, `/refactor`, `/audit`, `/deploy`, `/undo`, `/compact`), and file-level **Accept / Reject** diff review + checkpoint rewind.
- **Editor Mode** — Offline Monaco Editor with tabs, Split Editor (`Ctrl+\`), Explorer, autosave, Fox coding buddy sidebar, multi-session terminal, and Live Preview.
- **Manager Mode** — Multi-agent orchestration across 6 specialized agents (`Coding`, `Debugging`, `Research`, `Testing`, `Security`, `Browser`) with conflict-safe file write locks, **Project Brain** incremental indexing & symbol search, checkpoint history, and live **MCP server** connections (stdio JSON-RPC & HTTP).

## Features

- **First-Launch AI Setup Wizard** — Enter your **API Endpoint / Base URL** and **API Key**. FOXCODE automatically detects OpenAI, Claude (Anthropic), Gemini, OpenRouter, Groq, DeepSeek, Ollama, LM Studio, or OpenAI-compatible servers, validates authentication and TLS connectivity, and automatically picks the best compatible model.
- **Animated AI Coding Buddy (Fox)** — Reacts live to idle, thinking, working, success, error, and tip states. Understands your active project, explains errors in plain English, and runs safe tool-assisted workflows (`list_files`, `read_file`, `write_file`, `search_files`, `run_command`, `git_status`).
- **Offline Monaco Code Editor** — Full syntax highlighting, autocomplete, tabs, **split editor** (`Ctrl+\`), Find & Replace, undo/redo, and debounced **autosave** with crash-safe atomic writes and automatic backups.
- **Multi-Session Terminal** — Run multiple PowerShell / shell sessions, stream output live, stop runaway processes, detect dev-server URLs automatically, and get instant plain-English error explanations with **Ask Fox**.
- **Built-In Live Browser Preview** — Start your dev server directly inside FOXCODE, auto-load `http://localhost:<port>`, refresh, or pop open in your system browser.
- **Git & GitHub Integration** — Inspect status & diffs, create branches, commit safely with confirmations, pull/push, or connect a GitHub Personal Access Token (encrypted in your OS vault) to browse and clone repositories in one click.
- **Project Templates & Recovery** — Create starter apps (Static Web, Node.js API, Python), restore previous file snapshots from automatic backups, save project memory notes, and export/import redacted settings.
- **Dark & Light Themes** — Minimal, distraction-free UI with resizable panels and full `prefers-reduced-motion` support.

---

## Installation

### Download Prebuilt Installers

Grab the latest release from [**GitHub Releases**](https://github.com/preetox/foxcode/releases/latest):

| Platform | File | Notes |
| :--- | :--- | :--- |
| **Windows (Installer)** | `FOXCODE.Setup.<version>.exe` | Includes install directory picker & Desktop/Start Menu shortcuts |
| **Windows (Portable)** | `FOXCODE.<version>.exe` | Run directly without installing |
| **macOS** | `FOXCODE-<version>.dmg` / `.zip` | Drag to Applications (Apple Silicon / Intel via GitHub runner) |
| **Linux** | `FOXCODE-<version>.AppImage` / `.deb` | Built automatically in CI |

> **First-Launch OS Prompt (Unsigned Community Release):**  
> Open-source builds are not yet signed with a paid EV / Apple Developer certificate:
> - **Windows SmartScreen:** Click **More info** → **Run anyway**
> - **macOS Gatekeeper:** Right-click the app → **Open** → **Open**

### Build From Source

```bash
git clone https://github.com/preetox/foxcode.git
cd foxcode
npm install
npm run verify      # runs typecheck, unit/integration tests, and production build
npm run electron    # launches the desktop app
```

---

## First-Time AI Setup

On first launch, FOXCODE opens **Connect your AI provider**:

1. Pick a quick preset (**OpenAI**, **Claude**, **Gemini**, **OpenRouter**, or **Ollama Local**) or paste any compatible **Base URL**.
2. Paste your **API Key** (not required for local Ollama / LM Studio).
3. Click **Validate & Connect**. FOXCODE verifies authentication over strict TLS, discovers available models, automatically selects a compatible model, and encrypts your key in your OS credential vault (**Windows DPAPI**, **macOS Keychain**, or **Linux Secret Service**).

You can test, remove, or change credentials anytime inside **Settings**.

---

## Terminal & Live Preview

- Open the **Terminal** tab at the bottom, type any command, and click **+ Session** to open additional terminals.
- When you run a dev server (for example `npm run dev`), FOXCODE detects the `http://localhost:<port>` URL automatically and loads it in **Live Preview**.
- If a command exits with an error, Fox highlights a plain-English hint and offers a one-click **Ask Fox** fix prompt.

---

## GitHub & Claude Support

- **Claude / Anthropic:** Uses Anthropic's native `/v1/messages` API with `x-api-key` authentication, `/v1/models` validation, and native tool calling.
- **GitHub:** Connect a Personal Access Token in **Git & GitHub** (stored encrypted in your OS vault) to list your repositories and clone them directly into your workspace. Destructive Git actions and remote pushes always ask for confirmation.

---

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Ctrl+K` / `Cmd+K` | Open Command Palette |
| `Ctrl+S` / `Cmd+S` | Save active file immediately |
| `Ctrl+\` / `Cmd+\` | Toggle Split Editor |
| `Ctrl+J` / `Cmd+J` | Toggle Terminal / Bottom Panel |
| `Ctrl+F` / `Ctrl+H` | Find / Replace inside Monaco Editor |

---

## Troubleshooting

- **Invalid API key (401):** Re-check the key in **Settings → Add / Update Provider** with no extra spaces.
- **TLS / Certificate error:** FOXCODE strictly enforces TLS certificate verification and never disables it. Verify your system date/time and corporate proxy root CA setup.
- **Ollama not connecting:** Ensure Ollama is running locally (`http://localhost:11434`) and at least one model is pulled (for example `ollama pull qwen2.5-coder`).
- **Accidentally overwrote a file:** Open **Projects → Automatic File Backups** and click **Restore**.

---

## Security & Privacy

See [SECURITY.md](./SECURITY.md) for the complete security architecture and vulnerability reporting policy.

- **Local-first:** Zero FOXCODE cloud backend, zero mandatory account, zero telemetry.
- **Strict isolation:** `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`, restrictive CSP, and workspace path-traversal + symlink guards.
- **No leaked secrets:** API keys are encrypted via Electron `safeStorage`, redacted from logs/output, and excluded from settings exports.
- **TLS enforced:** Certificate verification is never disabled.

---

## Contributing

1. Fork the repository
2. Create a branch: `git checkout -b feat/my-change`
3. Run verification: `npm run verify`
4. Push and open a Pull Request

---

## License

Licensed under the **MIT License** — see [LICENSE](./LICENSE).  
Copyright © 2026 **Harshu**.
