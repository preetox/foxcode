const fs = require("fs")
const path = require("path")
const crypto = require("crypto")
const { resolveSafeProjectPath } = require("./security")

function sha256(text) {
  return crypto.createHash("sha256").update(String(text ?? ""), "utf8").digest("hex")
}

// Minimal readable unified line diff for UI review
function computeUnifiedDiff(relPath, beforeText, afterText) {
  const aLines = String(beforeText ?? "").split(/\r?\n/)
  const bLines = String(afterText ?? "").split(/\r?\n/)
  const out = [`--- a/${relPath}`, `+++ b/${relPath}`]

  let start = 0
  while (start < aLines.length && start < bLines.length && aLines[start] === bLines[start]) start++
  let endA = aLines.length - 1
  let endB = bLines.length - 1
  while (endA >= start && endB >= start && aLines[endA] === bLines[endB]) {
    endA--
    endB--
  }

  const ctxStart = Math.max(0, start - 2)
  const ctxEndA = Math.min(aLines.length - 1, endA + 2)
  const ctxEndB = Math.min(bLines.length - 1, endB + 2)
  out.push(`@@ -${ctxStart + 1},${Math.max(0, ctxEndA - ctxStart + 1)} +${ctxStart + 1},${Math.max(0, ctxEndB - ctxStart + 1)} @@`)

  for (let i = ctxStart; i < start; i++) out.push(` ${aLines[i]}`)
  for (let i = start; i <= endA; i++) out.push(`-${aLines[i]}`)
  for (let i = start; i <= endB; i++) out.push(`+${bLines[i]}`)
  for (let i = endA + 1; i <= ctxEndA; i++) out.push(` ${aLines[i]}`)

  return out.join("\n")
}

function createCheckpointManager({ storeDir }) {
  const indexPath = path.join(storeDir, "checkpoints.json")

  function loadAll() {
    try {
      return JSON.parse(fs.readFileSync(indexPath, "utf8"))
    } catch {
      return []
    }
  }

  function saveAll(list) {
    fs.mkdirSync(storeDir, { recursive: true })
    const tmp = `${indexPath}.tmp`
    fs.writeFileSync(tmp, JSON.stringify(list.slice(0, 50), null, 2), "utf8")
    fs.renameSync(tmp, indexPath)
  }

  function createCheckpoint({ projectRoot, label, taskId = null, files = [] }) {
    const id = `chk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
    const entries = {}

    for (const rel of files) {
      try {
        const { resolvedTarget, relativePath } = resolveSafeProjectPath(projectRoot, rel)
        if (fs.existsSync(resolvedTarget)) {
          const content = fs.readFileSync(resolvedTarget, "utf8")
          entries[relativePath] = { existed: true, content, hash: sha256(content) }
        } else {
          entries[relativePath] = { existed: false, content: "", hash: null }
        }
      } catch {}
    }

    const record = {
      id,
      projectRoot,
      taskId,
      label: label || "Agent checkpoint",
      createdAt: new Date().toISOString(),
      files: entries,
      // Proposed/applied file changes for review queue
      changes: [],
    }
    const list = loadAll()
    list.unshift(record)
    saveAll(list)
    return { id: record.id, label: record.label, createdAt: record.createdAt, fileCount: Object.keys(entries).length }
  }

  function recordFileChange({ checkpointId, projectRoot, relPath, beforeContent, afterContent, status = "applied" }) {
    const list = loadAll()
    let rec = list.find((c) => c.id === checkpointId)
    if (!rec) {
      rec = {
        id: checkpointId || `chk_${Date.now()}`,
        projectRoot,
        taskId: null,
        label: `Changes (${relPath})`,
        createdAt: new Date().toISOString(),
        files: {},
        changes: [],
      }
      list.unshift(rec)
    }
    const existed = beforeContent !== null && beforeContent !== undefined
    if (!rec.files[relPath]) {
      rec.files[relPath] = {
        existed,
        content: existed ? beforeContent : "",
        hash: existed ? sha256(beforeContent) : null,
      }
    }
    const diff = computeUnifiedDiff(relPath, existed ? beforeContent : "", afterContent)
    const afterHash = sha256(afterContent)
    const idx = rec.changes.findIndex((x) => x.path === relPath)
    const changeEntry = {
      path: relPath,
      diff,
      beforeExisted: existed,
      afterHash,
      status, // "applied" | "accepted" | "rejected"
      updatedAt: new Date().toISOString(),
    }
    if (idx >= 0) rec.changes[idx] = changeEntry
    else rec.changes.push(changeEntry)
    saveAll(list)
    return changeEntry
  }

  function listCheckpoints(projectRoot) {
    return loadAll()
      .filter((c) => !projectRoot || c.projectRoot === projectRoot)
      .map((c) => ({
        id: c.id,
        label: c.label,
        taskId: c.taskId,
        createdAt: c.createdAt,
        fileCount: Object.keys(c.files || {}).length,
        changes: c.changes || [],
      }))
  }

  function rewindCheckpoint(checkpointId, projectRoot) {
    const list = loadAll()
    const rec = list.find((c) => c.id === checkpointId)
    if (!rec) throw new Error("Checkpoint not found.")
    const root = projectRoot || rec.projectRoot
    const restored = []
    const deleted = []
    for (const [rel, snap] of Object.entries(rec.files || {})) {
      const { resolvedTarget } = resolveSafeProjectPath(root, rel)
      if (snap.existed) {
        fs.mkdirSync(path.dirname(resolvedTarget), { recursive: true })
        fs.writeFileSync(resolvedTarget, snap.content, "utf8")
        restored.push(rel)
      } else if (fs.existsSync(resolvedTarget)) {
        fs.unlinkSync(resolvedTarget)
        deleted.push(rel)
      }
    }
    rec.changes = (rec.changes || []).map((ch) => ({ ...ch, status: "rejected" }))
    saveAll(list)
    return { ok: true, restored, deleted, label: rec.label }
  }

  function reviewChange(checkpointId, relPath, decision, projectRoot) {
    const list = loadAll()
    const rec = list.find((c) => c.id === checkpointId)
    if (!rec) throw new Error("Checkpoint not found.")
    const ch = (rec.changes || []).find((x) => x.path === relPath)
    if (!ch) throw new Error("File change not found in checkpoint.")
    const root = projectRoot || rec.projectRoot

    if (decision === "reject") {
      const snap = rec.files?.[relPath]
      const { resolvedTarget } = resolveSafeProjectPath(root, relPath)
      if (snap?.existed) {
        fs.mkdirSync(path.dirname(resolvedTarget), { recursive: true })
        fs.writeFileSync(resolvedTarget, snap.content, "utf8")
      } else if (fs.existsSync(resolvedTarget)) {
        fs.unlinkSync(resolvedTarget)
      }
      ch.status = "rejected"
    } else {
      ch.status = "accepted"
    }
    saveAll(list)
    return { ok: true, change: ch }
  }

  function checkConflict(projectRoot, relPath, expectedHash) {
    if (!expectedHash) return { conflict: false }
    const { resolvedTarget } = resolveSafeProjectPath(projectRoot, relPath)
    if (!fs.existsSync(resolvedTarget)) return { conflict: true, reason: "File was deleted on disk." }
    const currentHash = sha256(fs.readFileSync(resolvedTarget, "utf8"))
    return currentHash !== expectedHash
      ? { conflict: true, reason: "File was modified externally since last read.", currentHash }
      : { conflict: false, currentHash }
  }

  return {
    createCheckpoint,
    recordFileChange,
    listCheckpoints,
    rewindCheckpoint,
    reviewChange,
    checkConflict,
    computeUnifiedDiff,
    sha256,
  }
}

module.exports = { createCheckpointManager, computeUnifiedDiff, sha256 }
