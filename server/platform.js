const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { EXEC_TIMEOUT } = require("../shared/constants");

async function powerOff(platform = process.platform, execute = promisify(execFile)) {
  const commands = {
    win32: ["shutdown.exe", ["/s", "/t", "0"]],
    linux: ["shutdown", ["-h", "now"]],
    darwin: ["osascript", ["-e", 'tell app "System Events" to shut down']],
  };
  const command = commands[platform];
  if (!command) throw new Error("Plataforma sem suporte");
  await execute(...command, { timeout: EXEC_TIMEOUT });
}

module.exports = { powerOff };
