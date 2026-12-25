try {
  const download = require("@electron/get").download;
  download({
    version: "32.0.0",
    artifactName: "electron",
    cacheRoot: "C:\\Users\\notha\\AppData\\Local\\electron_cache"
  }).then(() => console.log("Electron downloaded successfully")).catch(e => console.error("Download error:", e.message));
} catch(e) {
  console.error("Error:", e.message);
}