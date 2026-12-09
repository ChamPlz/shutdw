/**
 * ShutDW — Web App Script
 * Usa shared/api.js para funções compartilhadas
 */


// ============================================================================
// CONSTANTS
// ============================================================================
const API_URL = ""; // Relative URL — servido pelo próprio Express

// ============================================================================
// DOM ELEMENTS
// ============================================================================
const el = {};

// ============================================================================
// INITIALIZATION
// ============================================================================
function init() {
  cacheElements();
  loadQRCode(API_URL, el.qr, el.link, (url) => window.open(url, "_blank"));
  checkPinConfigured();
  window._statusPollingCleanup = startStatusPolling(API_URL, el.timerToast, null);
  attachEventListeners(); // CSP-compliant event binding
}

// Cleanup ao fechar/recarregar a página
window.addEventListener("beforeunload", () => {
  if (window._statusPollingCleanup) {
    window._statusPollingCleanup();
  }
});

function cacheElements() {
  const $ = (id) => document.getElementById(id);
  el.pin = $("pin");
  el.timerToast = $("timerToast");
  el.pinModal = $("pinModal");
  el.timePicker = $("timePicker");
  el.currentPin = $("currentPin");
  el.newPin = $("newPin");
  el.qr = $("qr");
  el.link = $("link");
  el.btnShutdownNow = $("btnShutdownNow");
  el.btnShutdown10 = $("btnShutdown10");
  el.btnShutdown30 = $("btnShutdown30");
  el.btnShutdown60 = $("btnShutdown60");
  el.btnCancel = $("btnCancel");
  el.btnScheduleExact = $("btnScheduleExact");
  el.btnSavePin = $("btnSavePin");
  el.navControl = $("navControl");
  el.navConfig = $("navConfig");

  // Configurar validação e proteção de inputs de PIN
  const pinInputs = [el.pin, el.currentPin, el.newPin];
  pinInputs.forEach(setupPinValidation);
}

// ============================================================================
// CSP-COMPLIANT EVENT LISTENERS
// ============================================================================
function attachEventListeners() {
  if (el.navControl) el.navControl.addEventListener("click", () => showTab("control"));
  if (el.navConfig) el.navConfig.addEventListener("click", () => showTab("config"));

  if (el.btnShutdownNow) el.btnShutdownNow.addEventListener("click", () => send("/shutdown"));
  if (el.btnShutdown10) el.btnShutdown10.addEventListener("click", () => send("/shutdown/10"));
  if (el.btnShutdown30) el.btnShutdown30.addEventListener("click", () => send("/shutdown/30"));
  if (el.btnShutdown60) el.btnShutdown60.addEventListener("click", () => send("/shutdown/60"));
  if (el.btnCancel) el.btnCancel.addEventListener("click", () => send("/cancel"));
  if (el.btnScheduleExact) el.btnScheduleExact.addEventListener("click", handleScheduleExact);
  if (el.btnSavePin) el.btnSavePin.addEventListener("click", handleSavePin);
}

// ============================================================================
// STATUS HELPERS
// ============================================================================
function displayStatus(message, isError = false) {
  showToast(message, isError);
}

// ============================================================================
// ACTION HANDLERS
// ============================================================================
function send(route) {
  sendAction(API_URL, route, el.pin?.value, displayStatus);
}

function handleScheduleExact() {
  scheduleExactTime(API_URL, el.timePicker, el.pin?.value, displayStatus);
}

function handleSavePin() {
  savePinChange(API_URL, el.currentPin, el.newPin, displayStatus);
}


// ============================================================================
// PIN CHECK
// ============================================================================
function checkPinConfigured() {
  apiRequest(API_URL, `/config/pin?t=${Date.now()}`)
    .then(data => {
      if (!data.configured) {
        el.pinModal?.classList.remove("hidden");
      } else {
        el.pinModal?.classList.add("hidden");
      }
    })
    .catch(() => {
      el.pinModal?.classList.add("hidden");
    });
}

// ============================================================================
// GLOBAL EXPORTS
// ============================================================================
window.showTab = (tabName) => switchTab(tabName, ".tab");
window.send = send;
window.scheduleExact = handleScheduleExact;
window.savePin = handleSavePin;


// ============================================================================
// START — CSP-compliant bootstrap
// ============================================================================
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  // DOM já está pronto — init() chamado imediatamente
  init();
}
