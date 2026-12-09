if (process.argv.includes("--shutdw-package-check")) {
  const { app } = require("electron");
  const fs = require("node:fs");
  const allowed = new Set(["bootstrap.js", "main.js", "preload.js", "logger.js", "icon.ico", "build",
    "server", "renderer", "overlay", "web", "shared", "package.json", "node_modules"]);
  async function check() {
    const extra = fs.readdirSync(app.getAppPath()).filter(name => !allowed.has(name));
    if (extra.length) throw new Error("Arquivos inesperados no pacote: " + extra.join(", "));
    const { hashPin, verifyPin } = require("./server/auth");
    if (!await verifyPin(await hashPin("0000"), "0000")) throw new Error("Argon2 indisponível");
  }
  app.whenReady().then(check).then(() => app.exit(0)).catch(error => {
    console.error(error);
    app.exit(1);
  });
} else {
  require("./main");
}
