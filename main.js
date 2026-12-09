const { app, BrowserWindow, Tray, Menu, dialog, ipcMain, shell, Notification } = require("electron");
const { autoUpdater } = require("electron-updater");
const { openConfig } = require("./server/config");
const { createPins } = require("./server/pins");
const { createScheduler } = require("./server/shutdown");
const { powerOff } = require("./server/platform");
const { createApp } = require("./server/webServer");
const { startServer, closeServer } = require("./server/listener");
const { PORT } = require("./shared/constants");
const overlay = require("./overlay/overlayWindow");
const { createLogger } = require("./logger");
const path = require("path");

// Logger com contexto "main"
const logger = createLogger("main");

// Ícone correto por plataforma (.ico para Windows, .png para Linux/macOS)
const iconExt = process.platform === "win32" ? "ico" : "png";
const appIcon = path.join(__dirname, `build/icon.${iconExt}`);
const trayIcon = process.platform === "win32"
  ? path.join(__dirname, "icon.ico")
  : path.join(__dirname, "build/icon.png");

// ============================================================================
// STATE
// ============================================================================
let win = null;
let tray = null;
let allowQuit = false;
let store, pins, scheduler, server;
const desktopUrl = `http://127.0.0.1:${PORT}/desktop/index.html`;

// ============================================================================
// HELPERS
// ============================================================================

/**
 * Restaura a janela garantindo visibilidade correta na taskbar.
 * Resolve o bug de ícone invisível em janelas transparent+frameless.
 */
function restoreWindow() {
  if (!win) return;

  if (win.isMinimized()) {
    win.restore();
  }

  if (!win.isVisible()) {
    win.show();
  }

  win.setSkipTaskbar(false);
  // Nota: show() e restore() ja ativam/focam a janela;
  // focus() redundante causava flash duplo em janelas transparentes (issue #8)
}

/**
 * Exibe uma notificação nativa do sistema
 */
function showNotification(title, body) {
  if (!Notification.isSupported()) return;

  const notif = new Notification({
    title,
    body,
    icon: appIcon,
    silent: false,
  });

  notif.on("click", () => {
    restoreWindow();
  });

  notif.show();
}

// ============================================================================
// WINDOW MANAGEMENT
// ============================================================================
function createWindow() {
  win = new BrowserWindow({
    width: 800,
    height: 500,
    minWidth: 800,
    minHeight: 500,
    maxWidth: 800,
    maxHeight: 500,
    frame: false,
    icon: appIcon,
    autoHideMenuBar: true,
    resizable: false,
    transparent: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (event, url) => {
    if (url !== desktopUrl) event.preventDefault();
  });
  win.loadURL(desktopUrl);

  win.on("close", (e) => {
    if (!allowQuit) {
      e.preventDefault();
      win.setSkipTaskbar(true);
      win.minimize();
    }
  });
}

// ============================================================================
// TRAY
// ============================================================================
function createTray() {
  tray = new Tray(trayIcon);
  tray.setToolTip("ShutDW - Desligamento automático");

  const contextMenu = Menu.buildFromTemplate([
    { label: "Abrir ShutDW", click: () => restoreWindow() },
    { type: "separator" },
    {
      label: "Desligar em...",
      submenu: [
        { label: "10 minutos", click: () => triggerShutdown(10) },
        { label: "30 minutos", click: () => triggerShutdown(30) },
        { label: "60 minutos", click: () => triggerShutdown(60) },
      ],
    },
    { label: "Cancelar Agendamento", click: () => triggerCancel() },
    { type: "separator" },
    {
      label: "Sair",
      click: () => {
        allowQuit = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(contextMenu);
  tray.on("click", () => restoreWindow());
}

/**
 * Dispara agendamento de shutdown direto pelo módulo (sem HTTP, sem PIN)
 */
function triggerShutdown(minutes) {
  try {
    scheduler.scheduleShutdown(Date.now() + minutes * 60000);
  } catch (error) {
    reportPowerError(error);
  }
}

/**
 * Cancela o agendamento direto pelo módulo (sem HTTP, sem PIN)
 */
function reportPowerError(error) {
  logger.error("Falha na ação de energia", { error: error.message });
  showNotification("ShutDW", "Falha ao concluir a ação de energia. Consulte o log.");
}

function triggerCancel() {
  try {
    scheduler.cancelShutdown();
  } catch (error) {
    reportPowerError(error);
  }
}

// ============================================================================
// AUTO-UPDATER
// ============================================================================

/**
 * Envia evento de atualização para o renderer
 */
function sendUpdateEvent(event, data = {}) {
  if (win && !win.isDestroyed()) {
    win.webContents.send("update-event", { event, ...data });
  }
}

function setupAutoUpdater() {
  if (!app.isPackaged) {
    logger.info("Auto-updates disabled in development");
    return;
  }

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on("checking-for-update", () => {
    sendUpdateEvent("checking");
  });

  autoUpdater.on("update-available", (info) => {
    sendUpdateEvent("available", { version: info.version });
    showNotification(
      "ShutDW - Atualização Disponível",
      `Nova versão ${info.version} encontrada! Baixando...`
    );
  });

  autoUpdater.on("update-not-available", (info) => {
    sendUpdateEvent("not-available", { version: info.version });
  });

  autoUpdater.on("download-progress", (progress) => {
    sendUpdateEvent("progress", { percent: Math.round(progress.percent) });
  });

  autoUpdater.on("update-downloaded", (info) => {
    sendUpdateEvent("downloaded", { version: info.version });
    showNotification(
      "ShutDW - Atualização Pronta",
      `Versão ${info.version} baixada! Clique aqui para instalar.`
    );
  });

  autoUpdater.on("error", (err) => {
    logger.error("AutoUpdater error", { error: err.message, stack: err.stack });
    sendUpdateEvent("error", { message: err.message });
  });

  // Verificação automática ao iniciar (com delay para não bloquear startup)
  setTimeout(() => {
    autoUpdater.checkForUpdates().catch(() => {});
  }, 3000);
}

// ============================================================================
// IPC HANDLERS
// ============================================================================
function setupIpcHandlers() {
  function handle(channel, handler) {
    ipcMain.handle(channel, (event, ...args) => {
      if (!win || event.sender !== win.webContents || !event.senderFrame ||
          event.senderFrame !== win.webContents.mainFrame || event.senderFrame.url !== desktopUrl) {
        throw new Error("Janela não autorizada");
      }
      return handler(event, ...args);
    });
  }

  handle("create-pin", async (_event, newPin) => {
    if (store.read().pin) return { error: "O PIN já foi configurado" };
    const recovery = store.state() === "unreadable";
    if (recovery) {
      const { response } = await dialog.showMessageBox(win, {
        type: "warning", buttons: ["Voltar", "Recuperar"], defaultId: 0, cancelId: 0,
        message: "Recuperar a configuração?",
        detail: "O arquivo original será preservado. O agendamento e as preferências serão reiniciados.",
      });
      if (response !== 1) return { error: "Recuperação cancelada" };
    }
    return pins.setPin(newPin, null, recovery);
  });
  handle("reset-pin", (_event, newPin) => pins.setPin(newPin, store.read().pin));

  handle("close-app", () => {
    if (!win) return;
    allowQuit = false;
    win.close();
  });

  handle("set-auto-start", (_event, enable) => {
    if (typeof enable !== "boolean") return;
    app.setLoginItemSettings({ openAtLogin: enable });
    store.updateConfig({ autoStart: enable });
  });

  handle("check-auto-start", () => {
    return app.getLoginItemSettings().openAtLogin;
  });

  handle("open-external", async (_event, url) => {
    try {
      if (typeof url !== "string") {
        return { error: "URL inválida" };
      }

      const parsedUrl = new URL(url);
      if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
        return { error: "Protocolo não permitido" };
      }

      await shell.openExternal(parsedUrl.toString());
      logger.info("Link externo aberto", { url: parsedUrl.toString() });
      return { success: true };
    } catch (err) {
      logger.error("Erro ao abrir link externo", { error: err.message, stack: err.stack });
      return { error: "URL inválida" };
    }
  });

  handle("get-app-version", () => {
    return app.getVersion();
  });

  handle("check-for-updates", async () => {
    if (!app.isPackaged) {
      return { status: "dev", message: "Atualizações desabilitadas em desenvolvimento" };
    }
    try {
      const result = await autoUpdater.checkForUpdates();
      return { status: "ok", version: result?.updateInfo?.version };
    } catch (err) {
      return { status: "error", message: err.message };
    }
  });

  handle("install-update", () => {
    allowQuit = true;
    setTimeout(() => autoUpdater.quitAndInstall(), 1000);
  });
}

// ============================================================================
// SINGLE INSTANCE LOCK
// ============================================================================
const gotTheLock = app.requestSingleInstanceLock();

if (!gotTheLock) {
  app.exit();
} else {
  app.on("second-instance", () => {
    restoreWindow();
  });
}

// ============================================================================
// APP START
// ============================================================================
if (gotTheLock) app.whenReady().then(async () => {
  logger.info("ShutDW iniciando", { version: app.getVersion(), platform: process.platform });
  store = openConfig(path.join(app.getPath("userData"), "config"), logger);
  pins = createPins(store);
  scheduler = createScheduler({ store, overlay, powerOff, onError: reportPowerError });
  const localOnly = process.env.SHUTDW_LOCAL_ONLY === "1";
  server = await startServer(createApp({ store, scheduler, pins, logger, localOnly }), localOnly);
  logger.info("Servidor HTTP iniciado", server.address());
  overlay.bindCancel(triggerCancel);
  scheduler.restorePendingShutdown();
  Menu.setApplicationMenu(null);
  setupIpcHandlers();
  createWindow();
  createTray();
  setupAutoUpdater();
  logger.info("ShutDW iniciado com sucesso");
}).catch(error => {
  logger.error("Erro ao iniciar", { error: error.message });
  dialog.showErrorBox("ShutDW", "Falha ao iniciar o aplicativo. " + error.message);
  app.exit(1);
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    logger.info("Todas as janelas fechadas, app continuando em background");
  }
});

let draining = false;
app.on("before-quit", event => {
  allowQuit = true;
  if (!server) return;
  event.preventDefault();
  if (draining) return;
  draining = true;
  closeServer(server).then(() => {
    scheduler.stop();
    server = null;
    app.quit();
  });
});
for (const signal of ["SIGTERM", "SIGINT"]) process.once(signal, () => app.quit());

// ============================================================================
// GLOBAL ERROR HANDLERS
// ============================================================================
// Captura exceções não tratadas e rejeições de promises
process.on("uncaughtException", (err) => {
  logger.error("Exceção não capturada (uncaughtException)", {
    error: err.message,
    stack: err.stack
  });
  // Aguarda um momento para logar antes de encerrar
  setTimeout(() => process.exit(1), 100);
});

process.on("unhandledRejection", (reason, promise) => {
  logger.error("Promise rejeitada sem tratamento (unhandledRejection)", {
    reason: reason?.message || reason,
    stack: reason?.stack,
    promise: String(promise)
  });
  // Aguarda um momento para logar antes de encerrar
  setTimeout(() => process.exit(1), 100);
});
