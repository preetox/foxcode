try {
  const electron = require("electron");
  console.log("Electron OK, resolved at:", electron);
} catch(e) {
  console.log("Electron not found:", e.code);
}