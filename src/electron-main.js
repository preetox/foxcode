// Electron main process for FOXCODE
// This runs in the Node.js environment with full privileges
// Preload script will bridge to renderer safely

const { app, BrowserWindow, ipcMain } = require("electron")
const path = require("path")

// Handle creating/removing platform-specific startup shortcuts
if (require("electron-squirrel-startup")) {
  app.quit()
}

const createWindow = () => {
  const mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
    },
    titleBarStyle: "hiddenInset",
    backgroundColor: "#0d0d0d",
  })

  mainWindow.loadFile(path.join(__dirname, "dist", "index.html"))
}

app.whenReady().then(createWindow)

// Quit when all windows are closed (except on macOS)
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