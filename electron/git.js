const { execFile } = require("child_process")
const path = require("path")
const fs = require("fs")
const { isSafeExternalUrl } = require("./security")

function runGit(cwd, args, timeoutMs = 20000) {
  if (!cwd) {
    return Promise.resolve({ ok: false, stdout: "", stderr: "No project folder selected." })
  }
  return new Promise((resolve) => {
    execFile("git", args, { cwd, timeout: timeoutMs }, (err, stdout, stderr) => {
      resolve({
        ok: !err,
        stdout: String(stdout || ""),
        stderr: String(stderr || (err ? err.message : "")),
      })
    })
  })
}

async function getStatus(cwd) {
  if (!cwd || !fs.existsSync(path.join(cwd, ".git"))) {
    return { isRepo: false, branch: "", ahead: 0, behind: 0, files: [] }
  }
  const res = await runGit(cwd, ["status", "--porcelain=v1", "-b"])
  if (!res.ok) {
    return { isRepo: true, branch: "", ahead: 0, behind: 0, files: [], error: res.stderr }
  }
  const lines = res.stdout.split(/\r?\n/).filter(Boolean)
  let branch = "HEAD"
  let ahead = 0
  let behind = 0
  const files = []
  for (const line of lines) {
    if (line.startsWith("## ")) {
      const meta = line.slice(3)
      branch = meta.split("...")[0].trim()
      const aMatch = meta.match(/ahead\s+(\d+)/)
      const bMatch = meta.match(/behind\s+(\d+)/)
      if (aMatch) ahead = Number(aMatch[1])
      if (bMatch) behind = Number(bMatch[1])
    } else if (line.length >= 4) {
      files.push({
        indexStatus: line[0],
        workTreeStatus: line[1],
        path: line.slice(3).trim(),
      })
    }
  }
  return { isRepo: true, branch, ahead, behind, files }
}

async function getDiff(cwd, relPath, staged = false) {
  const args = ["diff"]
  if (staged) args.push("--staged")
  if (relPath) args.push("--", relPath)
  const res = await runGit(cwd, args)
  return { diff: res.stdout || res.stderr || "No changes." }
}

async function getBranches(cwd) {
  const res = await runGit(cwd, ["branch", "--list"])
  if (!res.ok) return { current: "", branches: [] }
  let current = ""
  const branches = res.stdout
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      if (l.startsWith("* ")) {
        current = l.slice(2).trim()
        return current
      }
      return l
    })
  return { current, branches }
}

async function getLog(cwd, limit = 12) {
  const res = await runGit(cwd, ["log", `-n`, String(limit), "--pretty=format:%h|%s|%an|%ar"])
  if (!res.ok) return []
  return res.stdout
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const [hash, subject, author, relative] = line.split("|")
      return { hash, subject, author, relative }
    })
}

// ---------- GitHub REST API (requires real PAT stored in OS vault) ----------

async function verifyGitHubToken(token) {
  const clean = String(token || "").trim()
  if (!clean) return { ok: false, error: "Please enter a GitHub Personal Access Token." }
  try {
    const res = await fetch("https://api.github.com/user", {
      headers: {
        Authorization: `Bearer ${clean}`,
        Accept: "application/vnd.github+json",
        "User-Agent": "FOXCODE-Desktop",
      },
      signal: AbortSignal.timeout(10000),
    })
    if (!res.ok) {
      return { ok: false, error: res.status === 401 ? "Invalid GitHub token (401)." : `GitHub returned HTTP ${res.status}.` }
    }
    const data = await res.json()
    return {
      ok: true,
      account: {
        login: data.login,
        name: data.name || data.login,
        avatarUrl: data.avatar_url,
        htmlUrl: data.html_url,
      },
    }
  } catch (err) {
    return { ok: false, error: `Could not reach GitHub API: ${err.message}` }
  }
}

async function listGitHubRepos(token) {
  const res = await fetch("https://api.github.com/user/repos?sort=updated&per_page=30", {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "FOXCODE-Desktop",
    },
    signal: AbortSignal.timeout(10000),
  })
  if (!res.ok) return { ok: false, error: `GitHub API HTTP ${res.status}`, repos: [] }
  const data = await res.json()
  return {
    ok: true,
    repos: data.map((r) => ({
      id: r.id,
      name: r.name,
      fullName: r.full_name,
      description: r.description || "",
      private: Boolean(r.private),
      cloneUrl: r.clone_url,
      htmlUrl: r.html_url,
      defaultBranch: r.default_branch,
      updatedAt: r.updated_at,
    })),
  }
}

function cloneRepository(cloneUrl, parentDir) {
  if (!isSafeExternalUrl(cloneUrl)) {
    return Promise.resolve({ ok: false, output: "Invalid repository URL." })
  }
  return new Promise((resolve) => {
    execFile("git", ["clone", cloneUrl], { cwd: parentDir, timeout: 60000 }, (err, stdout, stderr) => {
      const repoName = path.basename(cloneUrl, ".git")
      resolve({
        ok: !err,
        output: String(stdout || stderr || (err ? err.message : "")),
        path: path.join(parentDir, repoName),
      })
    })
  })
}

async function detectConflicts(cwd) {
  if (!cwd) return []
  const res = await runGit(cwd, ["diff", "--name-only", "--diff-filter=U"])
  if (!res.ok) return []
  return res.stdout.split(/\r?\n/).map((s) => s.trim()).filter(Boolean)
}

module.exports = {
  runGit,
  getStatus,
  getDiff,
  getBranches,
  getLog,
  detectConflicts,
  verifyGitHubToken,
  listGitHubRepos,
  cloneRepository,
}
