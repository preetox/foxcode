import { describe, expect, it } from "vitest"
import path from "path"
import os from "os"
import fs from "fs"
import storageMod from "../electron/storage.js"
import projectMod from "../electron/project.js"

const { createStorage } = storageMod
const { createProjectFromTemplate, inspectProject, searchInWorkspace } = projectMod

describe("electron/storage and electron/project", () => {
  it("persists state atomically, manages backups, and strips secrets on export", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "foxcode-store-"))
    const proj = path.join(tmp, "proj")
    fs.mkdirSync(proj, { recursive: true })
    const file = path.join(proj, "app.js")
    fs.writeFileSync(file, "console.log('v1')", "utf8")

    try {
      const store = createStorage({ userDataDir: tmp, safeStorage: null })
      store.setSecret("provider:p1", "sk-super-secret-value-123456")
      expect(store.getSecret("provider:p1")).toBe("sk-super-secret-value-123456")

      const st = store.getState()
      st.providers.push({ id: "p1", name: "OpenAI", kind: "openai", baseUrl: "https://api.openai.com/v1", modelId: "gpt-4o", authScheme: "bearer" })
      store.saveState(st)

      const exported = JSON.stringify(store.exportRedactedSettings())
      expect(exported).not.toContain("sk-super-secret-value-123456")

      const backupPath = store.createBackup(proj, file, "app.js")
      expect(backupPath).toBeTruthy()
      const backups = store.listBackups(proj)
      expect(backups.length).toBe(1)
      expect(store.readBackup(proj, backups[0].id)).toBe("console.log('v1')")
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true })
    }
  })

  it("scaffolds project templates, detects framework, and searches files safely", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "foxcode-tpl-"))
    try {
      const created = createProjectFromTemplate(tmp, "demo-api", "node-api")
      const info = inspectProject(created)
      expect(info.project?.name).toBe("demo-api")
      expect(info.project?.framework).toBe("Node.js")

      fs.writeFileSync(path.join(created, ".env"), "SECRET=should-never-appear", "utf8")
      const hits = searchInWorkspace(created, "FOXCODE")
      expect(hits.length).toBeGreaterThan(0)
      expect(searchInWorkspace(created, "should-never-appear")).toEqual([])
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true })
    }
  })
})
