const path = require("path")
const fs = require("fs")
const { isSensitiveFile } = require("./security")

const IGNORED_DIRS = new Set([
  "node_modules",
  ".git",
  "dist",
  "build",
  "release",
  ".next",
  ".nuxt",
  ".svelte-kit",
  "target",
  "__pycache__",
  ".venv",
  "venv",
  "coverage",
])

function readGitignorePatterns(rootDir) {
  const file = path.join(rootDir, ".gitignore")
  if (!fs.existsSync(file)) return []
  try {
    return fs
      .readFileSync(file, "utf8")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith("#") && !l.startsWith("!"))
      .map((l) => l.replace(/\/$/, ""))
  } catch {
    return []
  }
}

function shouldIgnore(name, rel, ignoreList) {
  if (IGNORED_DIRS.has(name)) return true
  if (ignoreList.includes(name) || ignoreList.includes(rel)) return true
  return false
}

function scanProjectTree(rootDir, maxDepth = 5, maxEntries = 600) {
  const ignoreList = readGitignorePatterns(rootDir)
  let count = 0

  function walk(dir, depth) {
    if (depth > maxDepth || count >= maxEntries) return []
    let entries = []
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      return []
    }
    entries.sort((a, b) => {
      if (a.isDirectory() !== b.isDirectory()) return a.isDirectory() ? -1 : 1
      return a.name.localeCompare(b.name)
    })
    const out = []
    for (const entry of entries) {
      if (count >= maxEntries) break
      const full = path.join(dir, entry.name)
      const rel = path.relative(rootDir, full).replace(/\\/g, "/")
      if (shouldIgnore(entry.name, rel, ignoreList)) continue
      count++
      if (entry.isDirectory()) {
        out.push({
          name: entry.name,
          path: full,
          relativePath: rel,
          type: "dir",
          children: walk(full, depth + 1),
        })
      } else {
        let size = 0
        try {
          size = fs.statSync(full).size
        } catch {}
        out.push({
          name: entry.name,
          path: full,
          relativePath: rel,
          type: "file",
          size,
          sensitive: isSensitiveFile(entry.name),
        })
      }
    }
    return out
  }

  return { tree: walk(rootDir, 0), count }
}

function inspectProject(rootDir) {
  if (!rootDir || !fs.existsSync(rootDir)) {
    return { project: null, tree: [] }
  }
  const { tree, count } = scanProjectTree(rootDir)
  let framework = "Generic"
  let packageManager
  let dependencies = []
  let scripts = {}
  let devCommand = null

  const pkgPath = path.join(rootDir, "package.json")
  if (fs.existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"))
      const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) }
      dependencies = Object.keys(deps)
      scripts = pkg.scripts || {}
      if (deps.next) framework = "Next.js"
      else if (deps.electron && deps.react) framework = "Electron + React"
      else if (deps.electron) framework = "Electron"
      else if (deps.react && deps.vite) framework = "React + Vite"
      else if (deps.react) framework = "React"
      else if (deps.vue) framework = "Vue"
      else if (deps.svelte) framework = "Svelte"
      else if (deps.express || deps.fastify || deps.hono) framework = "Node.js API"
      else framework = "Node.js"

      if (fs.existsSync(path.join(rootDir, "pnpm-lock.yaml"))) packageManager = "pnpm"
      else if (fs.existsSync(path.join(rootDir, "yarn.lock"))) packageManager = "yarn"
      else packageManager = "npm"

      if (scripts.dev) devCommand = `${packageManager} run dev`
      else if (scripts.start) devCommand = `${packageManager} run start`
    } catch {}
  } else if (fs.existsSync(path.join(rootDir, "Cargo.toml"))) {
    framework = "Rust"
  } else if (fs.existsSync(path.join(rootDir, "go.mod"))) {
    framework = "Go"
  } else if (fs.existsSync(path.join(rootDir, "pyproject.toml")) || fs.existsSync(path.join(rootDir, "requirements.txt"))) {
    framework = "Python"
  } else if (fs.existsSync(path.join(rootDir, "index.html"))) {
    framework = "Static Web"
  }

  return {
    project: {
      path: rootDir,
      name: path.basename(rootDir),
      framework,
      fileCount: count,
      hasGit: fs.existsSync(path.join(rootDir, ".git")),
      packageManager,
      dependencies: dependencies.slice(0, 40),
      scripts,
      devCommand,
    },
    tree,
  }
}

const PROJECT_TEMPLATES = {
  "static-web": {
    label: "Static Web App (HTML/CSS/JS)",
    description: "Zero-dependency responsive web page with dark theme and interactive counter.",
    files: {
      "index.html": `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>My FOXCODE App</title>
  <link rel="stylesheet" href="style.css" />
</head>
<body>
  <main class="card">
    <h1>Hello from FOXCODE</h1>
    <p>Edit <code>index.html</code>, <code>style.css</code>, or <code>app.js</code> to build your app.</p>
    <button id="btn">Clicked 0 times</button>
  </main>
  <script src="app.js"></script>
</body>
</html>
`,
      "style.css": `body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #0d0e14; color: #f3f4f6; font-family: system-ui, sans-serif; }
.card { padding: 2rem; border-radius: 14px; background: #161822; border: 1px solid #2b2d3c; text-align: center; }
button { margin-top: 1rem; padding: 0.6rem 1.2rem; border: none; border-radius: 8px; background: #ff6b1a; color: #fff; font-weight: 600; cursor: pointer; }
`,
      "app.js": `let count = 0;
const btn = document.getElementById("btn");
btn.addEventListener("click", () => {
  count += 1;
  btn.textContent = \`Clicked \${count} time\${count === 1 ? "" : "s"}\`;
});
`,
    },
  },
  "node-api": {
    label: "Node.js HTTP API",
    description: "Zero-dependency Node.js JSON REST API with health endpoint.",
    files: {
      "package.json": `{
  "name": "foxcode-node-api",
  "version": "1.0.0",
  "scripts": { "start": "node server.js", "dev": "node --watch server.js" }
}
`,
      "server.js": `const http = require("http");

const server = http.createServer((req, res) => {
  res.setHeader("Content-Type", "application/json");
  if (req.url === "/health") {
    res.writeHead(200);
    res.end(JSON.stringify({ ok: true, time: new Date().toISOString() }));
    return;
  }
  res.writeHead(200);
  res.end(JSON.stringify({ message: "FOXCODE Node API running" }));
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(\`API listening on http://localhost:\${PORT}\`));
`,
    },
  },
  "python-starter": {
    label: "Python Starter App",
    description: "Clean Python project with entry script and README.",
    files: {
      "main.py": `def greet(name: str) -> str:
    return f"Hello from FOXCODE, {name}!"

if __name__ == "__main__":
    print(greet("developer"))
`,
      "README.md": `# Python Starter\n\nRun with:\n\n\`\`\`bash\npython main.py\n\`\`\`\n`,
    },
  },
}

function createProjectFromTemplate(parentDir, folderName, templateId) {
  const tpl = PROJECT_TEMPLATES[templateId]
  if (!tpl) throw new Error(`Unknown template: ${templateId}`)
  const safeName = String(folderName || "").trim().replace(/[<>:"/\\|?*]+/g, "-")
  if (!safeName) throw new Error("Please enter a project folder name.")
  const targetDir = path.join(parentDir, safeName)
  if (fs.existsSync(targetDir) && fs.readdirSync(targetDir).length > 0) {
    throw new Error(`Folder "${safeName}" already exists and is not empty.`)
  }
  fs.mkdirSync(targetDir, { recursive: true })
  for (const [rel, content] of Object.entries(tpl.files)) {
    const full = path.join(targetDir, rel)
    fs.mkdirSync(path.dirname(full), { recursive: true })
    fs.writeFileSync(full, content, "utf8")
  }
  return targetDir
}

function searchInWorkspace(rootDir, query, maxResults = 100) {
  const q = String(query || "").trim().toLowerCase()
  if (!rootDir || !q) return []
  const ignoreList = readGitignorePatterns(rootDir)
  const hits = []

  function walk(dir, depth) {
    if (depth > 5 || hits.length >= maxResults) return
    let entries = []
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (hits.length >= maxResults) break
      const full = path.join(dir, entry.name)
      const rel = path.relative(rootDir, full).replace(/\\/g, "/")
      if (shouldIgnore(entry.name, rel, ignoreList) || isSensitiveFile(entry.name)) continue
      if (entry.isDirectory()) {
        walk(full, depth + 1)
      } else {
        try {
          const stat = fs.statSync(full)
          if (stat.size > 300 * 1024) continue
          const lines = fs.readFileSync(full, "utf8").split(/\r?\n/)
          for (let i = 0; i < lines.length; i++) {
            if (lines[i].toLowerCase().includes(q)) {
              hits.push({
                path: rel,
                line: i + 1,
                text: lines[i].trim().slice(0, 160),
              })
              if (hits.length >= maxResults) break
            }
          }
        } catch {}
      }
    }
  }

  walk(rootDir, 0)
  return hits
}

function listTemplates() {
  return Object.entries(PROJECT_TEMPLATES).map(([id, t]) => ({
    id,
    label: t.label,
    description: t.description,
  }))
}

module.exports = {
  scanProjectTree,
  inspectProject,
  searchInWorkspace,
  createProjectFromTemplate,
  listTemplates,
}
