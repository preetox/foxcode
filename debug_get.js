const pkg = require("@electron/get/package.json");
console.log(JSON.stringify(pkg, null, 2).substring(0, 2000));