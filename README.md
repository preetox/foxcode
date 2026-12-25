<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/foxcode-banner-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="./assets/foxcode-banner-light.svg" />
  <img src="./assets/foxcode-banner-dark.svg" alt="FOXCODE — Your AI. Your Machine. Your Rules." width="100%" />
</picture>

<br />

<p>A free, open-source, local-first autonomous AI development environment built with Electron, React, TypeScript, and Vite.</p>

[![License: MIT](https://img.shields.io/badge/License-MIT-ff6b1a.svg?style=for-the-badge)](./LICENSE)
[![Release](https://img.shields.io/github/v/release/preetox/foxcode?style=for-the-badge&color=ff6b1a&label=Download)](https://github.com/preetox/foxcode/releases/latest)
[![Electron](https://img.shields.io/badge/Electron-32.0-47848F?style=for-the-badge&logo=electron&logoColor=white)](https://www.electronjs.org/)
[![React](https://img.shields.io/badge/React-18.3-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.4-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-5.4-646CFF?style=for-the-badge&logo=vite&logoColor=white)](https://vitejs.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind-3.4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)

</div>

---

## 🎨 Brand Identity & SVG Icons

All FOXCODE icons and banners are crisp, scalable **inline/vector SVGs** with subtle, reduced-motion-friendly animations (floating `</>` brackets, gentle tail wag, and blinking terminal cursor).

<div align="center">

| Dark App Icon | Light App Icon | Animated Mark |
| :---: | :---: | :---: |
| <img src="./assets/foxcode-icon.svg" alt="FOXCODE Dark Icon" width="96" height="96" /> | <img src="./assets/foxcode-icon-light.svg" alt="FOXCODE Light Icon" width="96" height="96" /> | <img src="./assets/foxcode-mark.svg" alt="FOXCODE Animated Mark" width="96" height="96" /> |
| `assets/foxcode-icon.svg` | `assets/foxcode-icon-light.svg` | `assets/foxcode-mark.svg` |

</div>

---

## ✨ What is FOXCODE?

**FOXCODE** is a local-first desktop AI development environment designed around a simple philosophy: **no mandatory accounts, no centralized cloud backend, no proprietary API lock-in.**

> *"Why did the developer quit their job? Because they didn't get arrays."*  
> *Good news: FOXCODE doesn't judge your coding jokes or your late-night `console.log("here 47")` commits.*

---

## 🚀 Key Highlights

| Area | Details |
| :--- | :--- |
| **Desktop Shell** | Electron main process with `contextIsolation: true` and a narrow `contextBridge` preload API (`window.foxcode`) |
| **Frontend UI** | React 18 + TypeScript + Vite with a deep-charcoal, fox-orange & midnight-purple dark theme (`#0a0a0f` / `#ff6b1a` / `#8b5cf6`) |
| **SVG Branding** | Custom vector app icon, light icon, animated mark, dark/light animated README banners, and reusable `<FoxCodeLogo />` component |
| **Workspace Layout** | Collapsible sidebar with animated brand mark, command palette (`Ctrl+K`), project inspector, and bottom panel |
| **Security-First IPC** | Renderer never gets direct Node.js access; all privileged actions go through validated preload IPC channels |
| **Local-First Design** | Zero telemetry by default, no mandatory login, `.gitignore` rules guarding `.env`, keys, certificates, and local databases |
| **Accessibility** | Respects `prefers-reduced-motion` across all CSS and SVG animations |

---

## 🧱 Project Structure

```text
foxcode/
├── assets/
│   ├── foxcode-icon.svg          # Dark rounded app icon (SVG)
│   ├── foxcode-icon-light.svg    # Light rounded app icon (SVG)
│   ├── foxcode-mark.svg          # Transparent animated fox + </> mark
│   ├── foxcode-banner-dark.svg   # Animated dark pill banner (README)
│   └── foxcode-banner-light.svg  # Animated light pill banner (README)
├── main.js                       # Electron main process entry point
├── index.html                    # Renderer HTML with SVG favicon & animated hero logo
├── package.json                  # Scripts, metadata, and dependencies
├── vite.config.ts                # Vite bundler configuration
├── tailwind.config.ts            # Custom design tokens & animations
├── LICENSE                       # MIT License (Copyright © 2026 Harshu)
├── .gitignore                    # Excludes node_modules, dist, .env, keys, DBs
├── ENGINEERING_REPORT.md         # Engineering progress & notes
├── FINAL_REPORT.md               # Release summary documentation
├── SECURITY_AUDIT.md             # Security architecture & audit notes
└── src/
    ├── App.tsx                   # Root React workspace component
    ├── FoxCodeLogo.tsx           # Reusable animated SVG React logo component
    ├── main.css                  # Design tokens, layout & component styles
    ├── electron-main.js          # Electron main process module
    ├── preload.js                # Narrow, validated IPC bridge (window.foxcode)
    ├── ReleaseNotes.tsx          # Release notes component
    └── worker.ts                 # Deployment worker placeholder
```

---

## 🛠️ Tech Stack

- **Desktop:** Electron 32
- **Frontend:** React 18, React Router 6, TypeScript 5
- **Build Tool:** Vite 5
- **Styling:** Tailwind CSS 3 + CSS custom properties
- **Graphics:** Pure scalable SVG with CSS keyframe animations
- **Packaging:** Electron Forge (Squirrel, ZIP, DEB, RPM makers configured)

---

## ⚡ Quick Start

### Prerequisites

- **Node.js** 18+ (tested with Node.js v22)
- **npm** 9+
- **Git**

### Download Prebuilt Installers

Grab the latest native installer from [**GitHub Releases**](https://github.com/preetox/foxcode/releases/latest):
- **Windows:** `FOXCODE.Setup.<version>.exe` (NSIS installer) or `FOXCODE.<version>.exe` (portable)
- **macOS:** `FOXCODE-<version>.dmg` or `FOXCODE-<version>-mac.zip`

> **First-Launch Security Prompt (Unsigned Open-Source Build):**  
> Because FOXCODE is free and open-source without a paid EV code-signing certificate yet, your OS may show a standard warning on the first launch:
> - **Windows SmartScreen:** Click **More info** → **Run anyway**
> - **macOS Gatekeeper:** Right-click the app → **Open** → **Open**

### Build From Source

```bash
# 1. Clone the repository
git clone https://github.com/preetox/foxcode.git
cd foxcode

# 2. Install dependencies
npm install

# 3. Build the renderer
npm run build

# 4. Launch the desktop app
npm run electron
```

### Development Mode

```bash
npm run dev
```

---

## 🔐 Security Model

FOXCODE separates privileged desktop access from the UI layer:

1. **Main Process (`main.js` / `src/electron-main.js`)** — owns window lifecycle and OS-level operations.
2. **Preload Bridge (`src/preload.js`)** — exposes only a narrow `window.foxcode` API via `contextBridge.exposeInMainWorld`.
3. **Renderer (`src/App.tsx` / `index.html`)** — runs with `contextIsolation: true` and `nodeIntegration: false`.
4. **Secret Hygiene** — `.gitignore` excludes `.env*`, `credential*`, `*.key`, `*.pem`, `*.sqlite`, `*.db`, `dist/`, and `node_modules/`. No secrets or API keys are committed to this repository.

---

## 🗺️ Roadmap & Current Status

FOXCODE is actively evolving. The desktop shell, animated SVG branding, dark-theme UI layout, preload IPC contract, and Vite build pipeline are in place in this repository.

Upcoming milestones being built out on top of this foundation:
- Full IPC handler wiring in the main process for providers, filesystem, terminal, and Git
- Bundled Monaco Editor & `xterm.js` + `node-pty` shell integration
- OS-native credential vaulting (Windows Credential Manager / macOS Keychain / Secret Service)
- Provider adapters (OpenAI, Anthropic, Gemini, OpenRouter, Ollama, LM Studio)
- Multi-step agent runtime with approval modes (Manual / Controlled / High Autonomy)
- Git, GitHub, Cloudflare, and Vercel deployment adapters
- Automated test suite (Vitest & Playwright) and Windows installer release artifacts

<details>
<summary>😄 Bonus Developer Joke (Click to expand)</summary>

A QA engineer walks into a bar.  
Orders a beer. Orders 0 beers. Orders 999999999 beers. Orders a lizard. Orders -1 beers. Orders a `ueicbksjdhd`.  
First real customer walks in and asks where the bathroom is.  
**The bar bursts into flames, killing everyone.**

</details>

---

## 🤝 Contributing

Contributions, issues, and feature requests are welcome!

1. Fork the repository
2. Create a feature branch: `git checkout -b feat/your-feature`
3. Commit your changes: `git commit -m "feat: add your feature"`
4. Push to your branch: `git push origin feat/your-feature`
5. Open a Pull Request

---

## 📄 License

This project is licensed under the **MIT License** — see the [LICENSE](./LICENSE) file for details.

Copyright © 2026 **Harshu**

---

<div align="center">

Made with 🧡 by [Harshu (@preetox)](https://github.com/preetox)

**FOXCODE — Your AI. Your Machine. Your Rules.**

</div>
