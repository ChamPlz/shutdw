/**
 * ShutDW — Renderer Script (Desktop)
 * Usa shared/api.js para funções compartilhadas
 */


// ============================================================================
// CONSTANTS
// ============================================================================
const API_URL = "";

// ============================================================================
// DOM ELEMENTS
// ============================================================================
const el = {};

// ============================================================================
// POLLING CLEANUP
// ============================================================================
let statusPollingCleanup = null;

// ============================================================================
// INITIALIZATION
// ============================================================================
function init() {
  cacheElements();
  setupAutoStart();
  setupIPv6Settings();
  setupAbout();
  loadQRCode(API_URL, el.qr, el.link, (url) => window.api?.openExternal(url));
  checkPinConfigured();
  statusPollingCleanup = startStatusPolling(API_URL, el.timerToast, null);
  attachEventListeners(); // CSP-compliant event binding

  // Cleanup ao fechar janela
  window.addEventListener("beforeunload", () => {
    if (statusPollingCleanup) {
      statusPollingCleanup();
    }
  });
}

function cacheElements() {
  const $ = (id) => document.getElementById(id);
  el.pinInput = $("pin");
  el.timerToast = $("timerToast");
  el.pinModal = $("pinModal");
  el.firstPin = $("firstPin");
  el.firstPinConfirm = $("firstPinConfirm");
  el.pinModalMsg = $("pinModalMsg");
  el.timePicker = $("timePicker");
  el.currentPin = $("currentPin");
  el.newPin = $("newPin");
  el.ipv6Message = $("ipv6Message");
  el.ipv6Toggle = $("ipv6Toggle");
  el.ipv6ToggleContainer = $("ipv6ToggleContainer");
  el.ipv6StatusText = $("ipv6StatusText");
  el.qrLocalBtn = $("qrLocalBtn");
  el.qrRemotoBtn = $("qrRemotoBtn");
  el.qrLocalContent = $("qrLocalContent");
  el.qrRemotoContent = $("qrRemotoContent");
  el.qr = $("qr");
  el.qrIpv6 = $("qr-ipv6");
  el.link = $("link");
  el.ipv6Link = $("ipv6Link");
  // About / Updates
  el.appVersion = $("appVersion");
  el.updateMessage = $("updateMessage");
  el.updateProgress = $("updateProgress");
  el.updateProgressBar = $("updateProgressBar");
  el.updatePercent = $("updatePercent");
  el.btnCheckUpdate = $("btnCheckUpdate");
  el.btnInstallUpdate = $("btnInstallUpdate");

  // Configurar validação e proteção de inputs de PIN
  const pinInputs = [el.pinInput, el.firstPin, el.firstPinConfirm, el.currentPin, el.newPin];
  pinInputs.forEach(setupPinValidation);
}

// ============================================================================
// STATUS HELPERS (delegam para shared/api.js)
// ============================================================================
function displayStatus(message, isError = false) {
  showToast(message, isError);
}

// ============================================================================
// ACTION HANDLERS
// ============================================================================
function send(route) {
  sendAction(API_URL, route, el.pinInput.value, displayStatus);
}

function handleScheduleExact() {
  scheduleExactTime(API_URL, el.timePicker, el.pinInput.value, displayStatus);
}

function handleSavePin() {
  savePinChange(API_URL, el.currentPin, el.newPin, displayStatus);
}

async function handleCreateFirstPin() {
  if (el.firstPin.value !== el.firstPinConfirm.value || !isValidPin(el.firstPin.value)) {
    el.pinModalMsg.textContent = "Digite e confirme um PIN de 4 a 20 dígitos.";
    return;
  }
  try {
    const result = await window.api.createPin(el.firstPin.value);
    if (result.error) { el.pinModalMsg.textContent = result.error; return; }
    el.firstPin.value = el.firstPinConfirm.value = "";
    el.pinModal.classList.add("hidden");
  } catch {
    el.pinModalMsg.textContent = "Falha ao salvar. Verifique as permissões do arquivo de configuração.";
  }
}

async function resetPinDesktop() {
  const newPin = el.newPin?.value;
  if (!newPin || newPin.length < 4) {
    showToast("Novo PIN precisa ter ao menos 4 caracteres", true);
    return;
  }
  if (!window.api?.resetPin) {
    showToast("Funcionalidade disponível somente no cliente desktop", true);
    return;
  }
  try {
    const result = await window.api.resetPin(newPin);
    showToast(result.error || result.status || "PIN redefinido com sucesso", !!result.error);
    if (!result.error) {
      if (el.currentPin) el.currentPin.value = "";
      if (el.newPin) el.newPin.value = "";
    }
  } catch {
    showToast("Erro ao redefinir PIN", true);
  }
}

// ============================================================================
// PIN CHECK
// ============================================================================
let pinCheckPromise = null;

function checkPinConfigured() {
  if (!pinCheckPromise) {
    pinCheckPromise = apiRequest(API_URL, "/config/pin")
      .then(data => {
        if (!data.configured) {
          if (data.recovery) el.pinModalMsg.textContent = "Configuração ilegível. Defina um PIN para recuperá-la.";
          el.pinModal?.classList.remove("hidden");
          const closeBtn = document.querySelector(".close-btn");
          if (closeBtn) {
            closeBtn.disabled = true;
            closeBtn.style.opacity = "0.5";
            closeBtn.style.cursor = "not-allowed";
          }
        } else {
          if (el.pinModal) el.pinModal.style.display = "none";
        }
      })
      .catch(() => {})
      .finally(() => {
        const closeBtn = document.querySelector(".close-btn");
        if (closeBtn) {
          closeBtn.disabled = false;
          closeBtn.style.opacity = "1";
          closeBtn.style.cursor = "pointer";
        }
        pinCheckPromise = null;
      });
  }
  return pinCheckPromise;
}

// ============================================================================
// AUTO-START
// ============================================================================
function setupAutoStart() {
  window.api?.checkAutoStart().then(isEnabled => {
    const checkbox = document.getElementById("cb3-8");
    if (checkbox) checkbox.checked = isEnabled;
  });
}

// ============================================================================
// IPv6 SETTINGS
// ============================================================================
function setupIPv6Settings() {
  apiRequest(API_URL, "/config/ipv6-available")
    .then(data => {
      if (!el.ipv6Message) return;

      if (data.status === "external") {
        el.ipv6Message.textContent = "Conectividade IPv6 externa confirmada (saída)";
        el.ipv6Message.style.color = "#27ae60";
        el.ipv6ToggleContainer?.style.setProperty("display", "flex");
        if (el.ipv6Toggle) el.ipv6Toggle.checked = data.enabled;
        if (el.ipv6StatusText) {
          el.ipv6StatusText.textContent = data.enabled
            ? "✓ IPv6 habilitado - conectividade externa confirmada"
            : "IPv6 desabilitado - sem conectividade externa";
        }
        if (data.enabled) loadIPv6Link();
      } else if (data.status === "local") {
        el.ipv6Message.textContent = "IPv6 disponível apenas na rede local";
        el.ipv6Message.style.color = "#e67e22";
        el.ipv6ToggleContainer?.style.setProperty("display", "flex");
        if (el.ipv6Toggle) el.ipv6Toggle.checked = data.enabled;
        if (el.ipv6StatusText) {
          el.ipv6StatusText.textContent = "Acesso remoto externo não confirmado - apenas IPv6 local";
        }
        if (data.enabled) loadIPv6Link();
      } else {
        el.ipv6Message.textContent = "IPv6 não está disponível";
        el.ipv6Message.style.color = "#e74c3c";
        if (el.ipv6ToggleContainer) el.ipv6ToggleContainer.style.display = "none";
        if (el.ipv6StatusText) el.ipv6StatusText.textContent = "Sem conectividade IPv6";
      }
    })
    .catch(() => {
      if (el.ipv6Message) {
        el.ipv6Message.textContent = "Erro ao verificar IPv6";
        el.ipv6Message.style.color = "#e74c3c";
      }
    });
}

function toggleIPv6(enabled) {
  apiRequest(API_URL, "/config/ipv6", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-pin": el.pinInput?.value },
    body: JSON.stringify({ useIPv6: enabled }),
  })
    .then(data => {
      if (data.error) {
        if (el.ipv6Toggle) el.ipv6Toggle.checked = !enabled;
        if (el.ipv6StatusText) {
          el.ipv6StatusText.textContent = "Erro ao atualizar preferência de IPv6";
          el.ipv6StatusText.style.color = "#e74c3c";
        }
      } else {
        if (el.ipv6StatusText) {
          el.ipv6StatusText.textContent = data.useIPv6
            ? "✓ IPv6 habilitado"
            : "IPv6 desabilitado - sem conectividade externa";
          el.ipv6StatusText.style.color = "#27ae60";
        }
        if (data.useIPv6) {
          loadIPv6Link();
        } else {
          if (el.qrRemotoBtn) el.qrRemotoBtn.style.display = "none";
          showQRCode("local");
        }
      }
    })
    .catch(err => {
      if (el.ipv6Toggle) el.ipv6Toggle.checked = !enabled;
      if (el.ipv6StatusText) {
        el.ipv6StatusText.textContent = getErrorMessage(err);
        el.ipv6StatusText.style.color = "#e74c3c";
      }
    });
}

function loadIPv6Link() {
  apiRequest(API_URL, "/ip6")
    .then(data => {
      if (!el.qrRemotoBtn) return;
      if (!data.url) {
        el.qrRemotoBtn.style.display = "none";
        return;
      }
      const url = data.url;
      el.qrRemotoBtn.style.display = "inline-block";
      if (el.qrIpv6) {
        el.qrIpv6.src = data.qr;
      }
      if (el.ipv6Link) {
        el.ipv6Link.href = "#";
        el.ipv6Link.textContent = url;
        el.ipv6Link.style.cursor = "pointer";
        el.ipv6Link.addEventListener("click", (e) => {
          e.preventDefault();
          window.api?.openExternal(url);
        });
      }
    })
    .catch(() => {
      if (el.qrRemotoBtn) el.qrRemotoBtn.style.display = "none";
    });
}

// ============================================================================
// QR TOGGLE
// ============================================================================
function showQRCode(mode) {
  if (mode === "local") {
    el.qrLocalBtn?.classList.add("active");
    el.qrRemotoBtn?.classList.remove("active");
    if (el.qrLocalContent) el.qrLocalContent.style.display = "flex";
    if (el.qrRemotoContent) el.qrRemotoContent.style.display = "none";
  } else if (mode === "remoto") {
    el.qrLocalBtn?.classList.remove("active");
    el.qrRemotoBtn?.classList.add("active");
    if (el.qrLocalContent) el.qrLocalContent.style.display = "none";
    if (el.qrRemotoContent) el.qrRemotoContent.style.display = "flex";
  }
}

// ============================================================================
// ABOUT / UPDATES
// ============================================================================
function setupAbout() {
  // Exibir versão
  window.api?.getVersion().then(version => {
    if (el.appVersion) el.appVersion.textContent = `v${version}`;
  });

  // Listener de eventos de atualização
  window.api?.onUpdateEvent((data) => {
    switch (data.event) {
      case "checking":
        setUpdateMessage("Verificando atualizações...");
        if (el.btnCheckUpdate) el.btnCheckUpdate.disabled = true;
        break;

      case "available":
        setUpdateMessage(`Nova versão ${data.version} encontrada! Baixando...`);
        showProgress(true);
        break;

      case "not-available":
        setUpdateMessage("✓ Você está na versão mais recente!");
        if (el.btnCheckUpdate) el.btnCheckUpdate.disabled = false;
        break;

      case "progress":
        updateProgress(data.percent);
        break;

      case "downloaded":
        setUpdateMessage(`Versão ${data.version} baixada e pronta para instalar!`);
        showProgress(false);
        if (el.btnCheckUpdate) el.btnCheckUpdate.style.display = "none";
        if (el.btnInstallUpdate) el.btnInstallUpdate.style.display = "inline-flex";
        break;

      case "error":
        setUpdateMessage(`Erro ao verificar: ${data.message}`);
        if (el.btnCheckUpdate) el.btnCheckUpdate.disabled = false;
        showProgress(false);
        break;
    }
  });
}

function setUpdateMessage(msg) {
  if (el.updateMessage) el.updateMessage.textContent = msg;
}

function showProgress(show) {
  if (el.updateProgress) el.updateProgress.style.display = show ? "block" : "none";
}

function updateProgress(percent) {
  if (el.updateProgressBar) el.updateProgressBar.style.width = `${percent}%`;
  if (el.updatePercent) el.updatePercent.textContent = `${percent}%`;
}

function checkForUpdates() {
  if (!window.api?.checkForUpdates) {
    setUpdateMessage("Indisponível neste ambiente");
    return;
  }
  window.api.checkForUpdates().then(result => {
    if (result.status === "dev") {
      setUpdateMessage(result.message);
    }
  });
}

function installUpdate() {
  setUpdateMessage("Instalando e reiniciando...");
  window.api?.installUpdate();
}

// ============================================================================
// CSP-COMPLIANT EVENT LISTENERS (injeta listeners após DOM carregar)
// ============================================================================
function attachEventListeners() {
  const tabControl = document.getElementById("navControl");
  const tabConfig = document.getElementById("navConfig");
  const tabAbout = document.getElementById("navAbout");

  if (tabControl) tabControl.addEventListener("click", () => showTab("control"));
  if (tabConfig) tabConfig.addEventListener("click", () => showTab("config"));
  if (tabAbout) tabAbout.addEventListener("click", () => showTab("about"));

  const btnClose = document.getElementById("btnClose");
  if (btnClose) btnClose.addEventListener("click", () => window.api.close());

  const btnCreateFirstPin = document.getElementById("btnCreateFirstPin");
  if (btnCreateFirstPin) btnCreateFirstPin.addEventListener("click", handleCreateFirstPin);

  const btnShutdownNow = document.getElementById("btnShutdownNow");
  if (btnShutdownNow) btnShutdownNow.addEventListener("click", () => send("/shutdown"));

  const btnShutdown10 = document.getElementById("btnShutdown10");
  if (btnShutdown10) btnShutdown10.addEventListener("click", () => send("/shutdown/10"));

  const btnShutdown30 = document.getElementById("btnShutdown30");
  if (btnShutdown30) btnShutdown30.addEventListener("click", () => send("/shutdown/30"));

  const btnShutdown60 = document.getElementById("btnShutdown60");
  if (btnShutdown60) btnShutdown60.addEventListener("click", () => send("/shutdown/60"));

  const btnCancel = document.getElementById("btnCancel");
  if (btnCancel) btnCancel.addEventListener("click", () => send("/cancel"));

  const btnScheduleExact = document.getElementById("btnScheduleExact");
  if (btnScheduleExact) btnScheduleExact.addEventListener("click", handleScheduleExact);

  const qrLocalBtn = document.getElementById("qrLocalBtn");
  const qrRemotoBtn = document.getElementById("qrRemotoBtn");

  if (qrLocalBtn) qrLocalBtn.addEventListener("click", () => showQRCode("local"));
  if (qrRemotoBtn) {
    qrRemotoBtn.addEventListener("click", () => {
      showQRCode("remoto");
      qrLocalBtn.classList.remove("active");
      qrRemotoBtn.classList.add("active");
    });
    qrLocalBtn.addEventListener("click", () => {
      showQRCode("local");
      qrRemotoBtn.classList.remove("active");
      qrLocalBtn.classList.add("active");
    });
  }

  const btnSavePin = document.getElementById("btnSavePin");
  if (btnSavePin) btnSavePin.addEventListener("click", handleSavePin);

  const btnResetPinDesktop = document.getElementById("btnResetPinDesktop");
  if (btnResetPinDesktop) btnResetPinDesktop.addEventListener("click", resetPinDesktop);

  const cbAutoStart = document.getElementById("cb3-8");
  if (cbAutoStart) {
    cbAutoStart.addEventListener("change", (e) => {
      window.api.autoStart(e.target.checked);
    });
  }

  const ipv6Toggle = document.getElementById("ipv6Toggle");
  if (ipv6Toggle) ipv6Toggle.addEventListener("change", (e) => toggleIPv6(e.target.checked));

  // --- About tab event listeners ---
  const btnCheckUpdate = document.getElementById("btnCheckUpdate");
  if (btnCheckUpdate) btnCheckUpdate.addEventListener("click", checkForUpdates);

  const btnInstallUpdate = document.getElementById("btnInstallUpdate");
  if (btnInstallUpdate) btnInstallUpdate.addEventListener("click", installUpdate);

  const btnBackToControl = document.getElementById("btnBackToControl");
  if (btnBackToControl) btnBackToControl.addEventListener("click", () => showTab("control"));

  const ghLink = document.getElementById("ghLink");
  if (ghLink) ghLink.addEventListener("click", (e) => {
    e.preventDefault();
    window.api?.openExternal('https://github.com/ChamPlz/shutdw');
  });
}

// ============================================================================
// GLOBAL EXPORTS (para onclick no HTML — mantido para compatibilidade)
// ============================================================================
window.showTab = (tabName) => {
  // Tratar aba About (usa display flex para centralizar)
  const aboutPanel = document.getElementById("about");
  if (aboutPanel) {
    aboutPanel.style.display = tabName === "about" ? "flex" : "none";
  }
  switchTab(tabName, ".nav-item");
};
window.send = send;
window.scheduleExact = handleScheduleExact;
window.savePin = handleSavePin;
window.resetPinDesktop = resetPinDesktop;
window.createFirstPin = handleCreateFirstPin;
window.showQRCode = showQRCode;
window.toggleIPv6 = toggleIPv6;
window.checkForUpdates = checkForUpdates;
window.installUpdate = installUpdate;

// ============================================================================
// START — CSP-compliant bootstrap
// ============================================================================
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  // DOM já está pronto — init() chamado imediatamente
  init();
}
