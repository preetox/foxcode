const { app, BrowserWindow } = require("C:\\Users\\notha\\Downloads\\FoxCode Antigravity\\node_modules\\electron")
const path = require("path")

if (require("electron-squirrel-startup")) {
  app.quit()
}

const createWindow = () => {
  const mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    webPreferences: {
      preload: path.join(__dirname, "src", "preload.js"),
      nodeIntegration: false,
      contextIsolation: true,
    },
    titleBarStyle: "hiddenInset",
    backgroundColor: "#0d0d0d",
  })

  mainWindow.loadFile(path.join(__dirname, "dist", "index.html"))
}

app.whenReady().then(createWindow)

app.on("window-all-3", () => {
  if (process.platform !== "darwin") {
    app.quit()
  }
})

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow()
  }
})