// O processo pai remove o perfil de teste depois que o Chromium libera os arquivos.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

if (!process.versions.electron) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "shutdw-ui-"));
  try {
    const result = require("node:child_process").spawnSync(require("electron"), [__filename], {
      env: { ...process.env, SHUTDW_TEST_PROFILE: directory, SHUTDW_LOCAL_ONLY: "1" },
      stdio: "inherit", timeout: 45000, windowsHide: true,
    });
    if (result.error) throw result.error;
    process.exitCode = result.status ?? 1;
  } finally {
    fs.rmSync(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
} else {
  const { app, BrowserWindow } = require("electron");
  const assert = require("node:assert/strict");
  const { setTimeout: delay } = require("node:timers/promises");
  app.setPath("userData", process.env.SHUTDW_TEST_PROFILE);
  require("../server/platform").powerOff = () => { throw new Error("Executor simulado"); };
  require("../main");

  async function until(check) {
    for (let i = 0; i < 100; i++) {
      const result = await check();
      if (result) return result;
      await delay(100);
    }
    throw new Error("Tempo esgotado: " + check);
  }

  async function run() {
    const desktop = await until(() => BrowserWindow.getAllWindows().find(w => w.webContents.getURL().endsWith("/desktop/index.html")));
    const evaluate = script => desktop.webContents.executeJavaScript(script);
    await until(() => evaluate('document.querySelector("#pinModal")?.classList.contains("hidden") === false'));
    const web = new BrowserWindow({ show: false });
    await web.loadURL("http://127.0.0.1:3333/");
    assert.equal(await web.webContents.executeJavaScript("typeof window.api"), "undefined");
    await until(() => web.webContents.executeJavaScript('!document.querySelector("#pinModal").classList.contains("hidden")'));
    await evaluate('document.querySelector("#firstPin").value = document.querySelector("#firstPinConfirm").value = "1234"; document.querySelector("#btnCreateFirstPin").click()');
    await until(() => evaluate('document.querySelector("#pinModal").classList.contains("hidden")'));
    await until(() => evaluate('document.querySelector("#qr").naturalWidth > 0'));

    async function openOverlay() {
      await evaluate('document.querySelector("#pin").value = "1234"; document.querySelector("#btnShutdown60").click()');
      return until(() => BrowserWindow.getAllWindows().find(w => w.webContents.getURL().endsWith("/overlay.html") && !w.webContents.isLoading()));
    }
    const first = await openOverlay();
    await first.webContents.executeJavaScript('document.querySelector("#btnClose").click()').catch(error => { if (!first.isDestroyed()) throw error; });
    await until(() => first.isDestroyed());
    const status = async () => (await fetch("http://127.0.0.1:3333/status")).json();
    assert.ok((await status()).remaining > 0);
    const second = await openOverlay();
    await second.webContents.executeJavaScript('document.querySelector("#btnCancel").click()').catch(error => { if (!second.isDestroyed()) throw error; });
    await until(async () => (await status()).remaining === null);
    web.destroy();
  }

  run().then(() => { console.log("Desktop, web, QR, PIN e overlay verificados"); app.exit(0); })
    .catch(error => { console.error(error); app.exit(1); });
}
