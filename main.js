const { app, BrowserWindow, ipcMain, dialog, shell } = require("electron")
const path = require("path")
const fs = require("fs")

let mainWindow = null
let activeProjectRoot = null
const localSettings = {
  autonomyMode: "manual",
  theme: "dark",
}
const localProviders = []

function resolveSafeProjectPath(targetPath) {
  if (!activeProjectRoot) {
    throw new Error("No project folder selected")
  }
  const resolved = path.resolve(activeProjectRoot, targetPath)
  const rel = path.relative(activeProjectRoot, resolved)
  if (rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new Error("Access denied: path outside active project directory")
  }
  return resolved
}

const createWindow = () => {
  const iconPath = path.join(__dirname, "assets", "icon.png")

  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 960,
    minHeight: 640,
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      preload: path.join(__dirname, "src", "preload.js"),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
    backgroundColor: "#0a0a0f",
    show: false,
  })

  mainWindow.once("ready-to-show", () => {
    mainWindow.show()
  })

  // Restrict external navigation inside the app window
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://") || url.startsWith("http://")) {
      shell.openExternal(url)
    }
    return { action: "deny" }
  })

  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (!url.startsWith("file://")) {
      event.preventDefault()
    }
  })

  mainWindow.loadFile(path.join(__dirname, "dist", "index.html"))
}

// IPC handlers
ipcMain.handle("fs:open-project", async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ["openDirectory"],
    title: "Select Project Folder",
  })
  if (result.canceled || result.filePaths.length === 0) {
    return { canceled: true, path: activeProjectRoot }
  }
  activeProjectRoot = result.filePaths[0]
  return { canceled: false, path: activeProjectRoot }
})

ipcMain.handle("fs:read", async (_event, filePath) => {
  const safePath = resolveSafeProjectPath(String(filePath || ""))
  return fs.promises.readFile(safePath, "utf8")
})

ipcMain.handle("fs:write", async (_event, filePath, content) => {
  const safePath = resolveSafeProjectPath(String(filePath || ""))
  await fs.promises.writeFile(safePath, String(content ?? ""), "utf8")
  return { ok: true, path: safePath }
})

ipcMain.handle("providers:get", async () => localProviders)

ipcMain.handle("providers:add", async (_event, provider) => {
  if (!provider || typeof provider.name !== "string") {
    throw new Error("Invalid provider configuration")
  }
  const entry = {
    id: `prov_${Date.now()}`,
    name: provider.name,
    endpoint: typeof provider.endpoint === "string" ? provider.endpoint : undefined,
  }
  localProviders.push(entry)
  return entry
})

ipcMain.handle("providers:remove", async (_event, id) => {
  const idx = localProviders.findIndex((p) => p.id === id)
  if (idx !== -1) localProviders.splice(idx, 1)
  return { ok: true }
})

ipcMain.handle("settings:get", async () => localSettings)

ipcMain.handle("settings:update", async (_event, patch) => {
  if (patch && typeof patch === "object") {
    if (["manual", "controlled", "high"].includes(patch.autonomyMode)) {
      localSettings.autonomyMode = patch.autonomyMode
    }
    if (["dark", "light"].includes(patch.theme)) {
      localSettings.theme = patch.theme
    }
  }
  return localSettings
})

app.whenReady().then(createWindow)

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit()
  }
})

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow()
  }
})
