const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const directory = path.resolve(process.argv[2] || "dist");
const names = fs.readdirSync(directory);
const binaries = [];
for (const folder of names) {
  let executable;
  if (process.platform === "win32" && /^win.*-unpacked$/.test(folder)) executable = "ShutDW.exe";
  if (process.platform === "linux" && /^linux.*-unpacked$/.test(folder)) executable = "shutdw";
  if (process.platform === "darwin" && /^mac(?:-universal)?$/.test(folder)) executable = "ShutDW.app/Contents/MacOS/ShutDW";
  if (executable) binaries.push(path.join(directory, folder, executable));
}
if (!binaries.length) throw new Error("Aplicativo empacotado ausente");
for (const binary of binaries) {
  const result = spawnSync(binary, ["--shutdw-package-check"], { stdio: "inherit", timeout: 60000, windowsHide: true });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error("Falha no teste do pacote " + binary);
}
