const fs = require("fs")
const path = require("path")
const crypto = require("crypto")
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

const CODE_EXTS = new Set([
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".ts",
  ".tsx",
  ".py",
  ".rs",
  ".go",
  ".java",
  ".kt",
  ".c",
  ".cpp",
  ".h",
  ".css",
  ".scss",
  ".html",
  ".json",
  ".md",
  ".yaml",
  ".yml",
  ".sql",
])

function sha1(text) {
  return crypto.createHash("sha1").update(text).digest("hex")
}

function tokenize(text) {
  return String(text || "")
    .toLowerCase()
    .split(/[^a-z0-9_]+/)
    .filter((t) => t.length >= 2)
}

function extractSymbolsAndImports(content, ext) {
  const symbols = []
  const imports = []

  // JS/TS imports & requires
  const esImport = /\b(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/g
  let m
  while ((m = esImport.exec(content))) imports.push(m[1])

  const cjsReq = /\brequire\(\s*['"]([^'"]+)['"]\s*\)/g
  while ((m = cjsReq.exec(content))) imports.push(m[1])

  if (ext === ".py") {
    const pyImp = /^\s*(?:from\s+([\w.]+)\s+import|import\s+([\w.]+))/gm
    while ((m = pyImp.exec(content))) imports.push(m[1] || m[2])
  }

  // Exported / top-level symbols
  const patterns = [
    /\bexport\s+(?:default\s+)?(?:async\s+)?(?:function|class|const|let|interface|type|enum)\s+([A-Za-z_$][A-Za-z0-9_$]*)/g,
    /^\s*(?:async\s+)?function\s+([A-Za-z_$][A-Za-z0-9_$]*)/gm,
    /^\s*class\s+([A-Za-z_$][A-Za-z0-9_$]*)/gm,
    /^\s*def\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/gm,
    /ipcMain\.handle\(\s*['"]([^'"]+)['"]/g,
    /module\.exports\s*=\s*\{([^}]+)\}/g,
  ]

  for (let i = 0; i < patterns.length; i++) {
    const re = patterns[i]
    while ((m = re.exec(content))) {
      if (i === 5) {
        m[1]
          .split(",")
          .map((s) => s.trim().split(":")[0].trim())
          .filter(Boolean)
          .forEach((s) => symbols.push(s))
      } else if (m[1]) {
        symbols.push(m[1])
      }
    }
  }

  return {
    symbols: [...new Set(symbols)].slice(0, 60),
    imports: [...new Set(imports)].slice(0, 40),
  }
}

function readGitignoreNames(rootDir) {
  const f = path.join(rootDir, ".gitignore")
  if (!fs.existsSync(f)) return []
  try {
    return fs
      .readFileSync(f, "utf8")
      .split(/\r?\n/)
      .map((l) => l.trim().replace(/\/$/, ""))
      .filter((l) => l && !l.startsWith("#") && !l.startsWith("!"))
  } catch {
    return []
  }
}

function createProjectBrain({ cacheDir }) {
  // Map: projectRoot -> { files: { [relPath]: { mtimeMs, size, hash, symbols, imports, tokenFreq, snippet, lines } }, updatedAt }
  const memoryIndexes = new Map()

  function cacheFileFor(rootDir) {
    const id = sha1(path.resolve(rootDir)).slice(0, 16)
    return path.join(cacheDir, `brain-${id}.json`)
  }

  function loadIndex(rootDir) {
    if (memoryIndexes.has(rootDir)) return memoryIndexes.get(rootDir)
    const fp = cacheFileFor(rootDir)
    let idx = { rootDir, updatedAt: null, files: {} }
    try {
      if (fs.existsSync(fp)) idx = JSON.parse(fs.readFileSync(fp, "utf8"))
    } catch {}
    memoryIndexes.set(rootDir, idx)
    return idx
  }

  function persistIndex(rootDir, idx) {
    if (!cacheDir) return
    try {
      fs.mkdirSync(cacheDir, { recursive: true })
      const fp = cacheFileFor(rootDir)
      const tmp = `${fp}.tmp`
      fs.writeFileSync(tmp, JSON.stringify(idx), "utf8")
      fs.renameSync(tmp, fp)
    } catch {}
  }

  function indexProject(rootDir, options = {}) {
    if (!rootDir || !fs.existsSync(rootDir)) {
      return { totalFiles: 0, indexedFiles: 0, skippedUnchanged: 0, symbolsCount: 0, summary: "No project open." }
    }
    const maxFiles = options.maxFiles || 800
    const ignoreNames = readGitignoreNames(rootDir)
    const prev = loadIndex(rootDir)
    const nextFiles = {}
    let indexedFiles = 0
    let skippedUnchanged = 0
    let seen = 0

    function walk(dir, depth) {
      if (depth > 6 || seen >= maxFiles) return
      let entries = []
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true })
      } catch {
        return
      }
      for (const entry of entries) {
        if (seen >= maxFiles) break
        if (IGNORED_DIRS.has(entry.name)) continue
        const full = path.join(dir, entry.name)
        const rel = path.relative(rootDir, full).replace(/\\/g, "/")
        if (ignoreNames.includes(entry.name) || ignoreNames.includes(rel)) continue
        if (entry.isDirectory()) {
          walk(full, depth + 1)
          continue
        }
        if (isSensitiveFile(entry.name)) continue
        const ext = path.extname(entry.name).toLowerCase()
        if (!CODE_EXTS.has(ext)) continue
        seen++

        let stat
        try {
          stat = fs.statSync(full)
        } catch {
          continue
        }
        if (stat.size > 256 * 1024) continue

        const existing = prev.files?.[rel]
        if (existing && existing.mtimeMs === stat.mtimeMs && existing.size === stat.size) {
          nextFiles[rel] = existing
          skippedUnchanged++
          continue
        }

        let content = ""
        try {
          content = fs.readFileSync(full, "utf8")
        } catch {
          continue
        }
        const hash = sha1(content)
        if (existing && existing.hash === hash) {
          nextFiles[rel] = { ...existing, mtimeMs: stat.mtimeMs, size: stat.size }
          skippedUnchanged++
          continue
        }

        const { symbols, imports } = extractSymbolsAndImports(content, ext)
        const tokens = tokenize(`${rel} ${symbols.join(" ")} ${content.slice(0, 8000)}`)
        const tokenFreq = {}
        for (const tok of tokens) tokenFreq[tok] = (tokenFreq[tok] || 0) + 1

        nextFiles[rel] = {
          mtimeMs: stat.mtimeMs,
          size: stat.size,
          hash,
          lines: content.split(/\r?\n/).length,
          symbols,
          imports,
          tokenFreq,
          snippet: content.slice(0, 320),
        }
        indexedFiles++
      }
    }

    walk(rootDir, 0)
    const idx = { rootDir, updatedAt: new Date().toISOString(), files: nextFiles }
    memoryIndexes.set(rootDir, idx)
    persistIndex(rootDir, idx)

    const stats = getStats(rootDir)
    return {
      totalFiles: stats.totalFiles,
      indexedFiles,
      skippedUnchanged,
      symbolsCount: stats.symbolsCount,
      updatedAt: idx.updatedAt,
      summary: buildArchitectureSummary(rootDir),
    }
  }

  function getStats(rootDir) {
    const idx = loadIndex(rootDir)
    const entries = Object.entries(idx.files || {})
    let symbolsCount = 0
    let importsCount = 0
    for (const [, info] of entries) {
      symbolsCount += info.symbols?.length || 0
      importsCount += info.imports?.length || 0
    }
    return {
      totalFiles: entries.length,
      symbolsCount,
      importsCount,
      updatedAt: idx.updatedAt,
    }
  }

  // BM25-inspired relevance search across indexed files, symbols, and paths
  function retrieveRelevant(rootDir, query, limit = 8) {
    const idx = loadIndex(rootDir)
    const files = Object.entries(idx.files || {})
    if (files.length === 0) return []
    const qTokens = tokenize(query)
    if (qTokens.length === 0) {
      return files.slice(0, limit).map(([rel, info]) => ({
        path: rel,
        score: 1,
        symbols: info.symbols || [],
        imports: info.imports || [],
        lines: info.lines || 0,
      }))
    }

    const N = files.length
    const df = {}
    for (const q of qTokens) {
      let count = 0
      for (const [, info] of files) {
        if (info.tokenFreq?.[q]) count++
      }
      df[q] = count
    }

    const scored = []
    for (const [rel, info] of files) {
      let score = 0
      const lowerRel = rel.toLowerCase()
      const symLower = (info.symbols || []).map((s) => s.toLowerCase())
      for (const q of qTokens) {
        const tf = info.tokenFreq?.[q] || 0
        if (tf > 0) {
          const idf = Math.log(1 + (N - df[q] + 0.5) / (df[q] + 0.5))
          score += idf * ((tf * 2.2) / (tf + 1.2))
        }
        if (lowerRel.includes(q)) score += 2.6
        if (symLower.some((s) => s.includes(q))) score += 2.2
      }
      if (score > 0) {
        scored.push({
          path: rel,
          score: Number(score.toFixed(2)),
          symbols: (info.symbols || []).slice(0, 12),
          imports: (info.imports || []).slice(0, 10),
          lines: info.lines || 0,
        })
      }
    }

    return scored.sort((a, b) => b.score - a.score).slice(0, limit)
  }

  function findSymbol(rootDir, symbolQuery) {
    const idx = loadIndex(rootDir)
    const q = String(symbolQuery || "").trim().toLowerCase()
    if (!q) return []
    const hits = []
    for (const [rel, info] of Object.entries(idx.files || {})) {
      for (const sym of info.symbols || []) {
        if (sym.toLowerCase().includes(q)) {
          hits.push({ path: rel, symbol: sym })
        }
      }
    }
    return hits.slice(0, 40)
  }

  function buildContextBundle(rootDir, query, maxChars = 12000) {
    const ranked = retrieveRelevant(rootDir, query, 8)
    let used = 0
    const chunks = []
    for (const item of ranked) {
      const full = path.join(rootDir, item.path)
      if (!fs.existsSync(full)) continue
      try {
        const text = fs.readFileSync(full, "utf8")
        const excerpt = text.slice(0, Math.min(2800, maxChars - used))
        if (!excerpt) break
        const block = `### ${item.path} (score ${item.score}, symbols: ${item.symbols.join(", ") || "none"})\n\`\`\`\n${excerpt}\n\`\`\``
        chunks.push(block)
        used += block.length
        if (used >= maxChars) break
      } catch {}
    }
    return { files: ranked, contextText: chunks.join("\n\n") }
  }

  function buildArchitectureSummary(rootDir) {
    const idx = loadIndex(rootDir)
    const files = Object.entries(idx.files || {})
    if (files.length === 0) return "Project has not been indexed yet."

    const dirCounts = {}
    const topImports = {}
    const entryPoints = []
    for (const [rel, info] of files) {
      const topDir = rel.includes("/") ? rel.split("/")[0] : "(root)"
      dirCounts[topDir] = (dirCounts[topDir] || 0) + 1
      for (const imp of info.imports || []) {
        if (!imp.startsWith(".")) topImports[imp] = (topImports[imp] || 0) + 1
      }
      if (/^(main|index|app|server)\.(js|ts|tsx|py|go|rs)$/i.test(path.basename(rel))) {
        entryPoints.push(rel)
      }
    }

    const dirsLine = Object.entries(dirCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([d, c]) => `${d} (${c})`)
      .join(", ")

    const depsLine = Object.entries(topImports)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([d]) => d)
      .join(", ")

    return [
      `Indexed ${files.length} code files across: ${dirsLine}.`,
      entryPoints.length ? `Key entry points: ${entryPoints.slice(0, 8).join(", ")}.` : "",
      depsLine ? `Most referenced packages/modules: ${depsLine}.` : "",
    ]
      .filter(Boolean)
      .join("\n")
  }

  return {
    indexProject,
    getStats,
    retrieveRelevant,
    findSymbol,
    buildContextBundle,
    buildArchitectureSummary,
  }
}

module.exports = { createProjectBrain, extractSymbolsAndImports }
