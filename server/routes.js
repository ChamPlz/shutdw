const { Router } = require("express");
const QRCode = require("qrcode");
const { getOutboundIp, getIPv6StatusCached, isIPv6 } = require("./network");
const {
  QR_CACHE_TTL,
  PORT,
} = require("../shared/constants");

// ============================================================================
// HELPERS
// ============================================================================

/**
 * Normaliza o IP para lidar com endereços dual-stack (IPv4-mapped IPv6).
 * Ex: "::ffff:127.0.0.1" → "127.0.0.1"
 * @param {string} ip
 * @returns {string}
 */
function normalizeIp(ip) {
  return ip && ip.startsWith("::ffff:") ? ip.slice(7) : ip;
}

/**
 * Valida um horário no formato HH:MM (24h)
 * @param {string} time
 * @returns {boolean}
 */
function isValidTime(time) {
  return typeof time === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(time);
}

// ============================================================================
// QR CODE CACHE
// ============================================================================
function createRoutes({ store, pins, scheduler, localOnly }) {
  const qrCache = new Map();
  async function cachedAddress(key, discover) {
    const cached = qrCache.get(key);
    if (cached && Date.now() - cached.at < QR_CACHE_TTL) return cached.data;
    const data = await discover();
    if (data) {
      data.qr = await QRCode.toDataURL(data.url, { width: 150 });
      qrCache.set(key, { at: Date.now(), data });
    }
    return data;
  }
  // Express 4 precisa encaminhar rejeições assíncronas ao middleware de erros.
  const handle = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
  const router = Router();

  // ==========================================================================
  // MIDDLEWARE — Bloqueio de IPv6
  // ==========================================================================
  router.use((req, res, next) => {
    const ip = normalizeIp(req.ip);
    if (ip === '::1') return next();
    if (!store.read().useIPv6 && isIPv6(req.ip)) {
      return res.status(403).json({ error: "Acesso via IPv6 desabilitado" });
    }
    next();
  });

  // ==========================================================================
  // ROTAS PÚBLICAS (sem autenticação)
  // ==========================================================================

  router.get('/config/pin', (req, res) => {
    res.json({ configured: !!store.read().pin, recovery: store.state() === "unreadable" });
  });

  router.get('/config/ipv6-available', handle(async (req, res) => {
    if (localOnly) return res.json({ status: "unavailable", enabled: false });
    const status = await getIPv6StatusCached();
    res.json({ ...status, enabled: store.read().useIPv6 });
  }));

  // ==========================================================================
  // MIDDLEWARE — Autenticação por PIN
  // ==========================================================================
  router.use(handle(async (req, res, next) => {
    if (req.method === "GET" || req.method === "HEAD") return next();
    if (!store.read().pin) return res.status(401).json({ error: "Configure o PIN no aplicativo desktop." });
    req.authenticatedPin = await pins.authenticate(req.get("x-pin"));
    if (!req.authenticatedPin) return res.status(401).json({ error: "PIN inválido" });
    next();
  }));

  // ==========================================================================
  // ROTAS — Status
  // ==========================================================================

  router.get("/status", (req, res) => {
    res.json(scheduler.status());
  });

  // ==========================================================================
  // ROTAS — Rede
  // ==========================================================================

  router.get("/ip", handle(async (req, res) => {
    const data = await cachedAddress("ipv4", async () => {
      const ip = localOnly ? "127.0.0.1" : await getOutboundIp();
      return { ip, url: `http://${ip}:${PORT}`, ipVersion: "IPv4" };
    });
    res.json(data);
  }));

  router.get("/ip6", handle(async (req, res) => {
    if (localOnly || !store.read().useIPv6) return res.status(403).json({ error: "Acesso IPv6 desabilitado" });
    const data = await cachedAddress("ipv6", async () => {
      const status = await getIPv6StatusCached();
      const ipv6 = status.publicIp || status.ipv6;
      return ipv6 && { ipv6, url: `http://[${ipv6}]:${PORT}`, enabled: true, external: status.status === "external" };
    });
    if (!data) return res.status(404).json({ error: "IPv6 não disponível" });
    res.json(data);
  }));

  // ==========================================================================
  // ROTAS — Configurações
  // ==========================================================================

  router.post('/config/ipv6', (req, res) => {
    if (localOnly) return res.status(403).json({ error: "Modo exclusivo do desktop" });
    const { useIPv6 } = req.body;
    if (typeof useIPv6 !== 'boolean') {
      return res.status(400).json({ error: "Valor inválido" });
    }
    store.updateConfig({ useIPv6 });
    res.json({ status: "Preferência de IPv6 atualizada", useIPv6 });
  });

  router.post("/config/pin", handle(async (req, res) => {
    const result = await pins.setPin(req.body.newPin, req.authenticatedPin);
    res.status(result.code || 200).json(result);
  }));

  // ==========================================================================
  // ROTAS — Shutdown
  // ==========================================================================

  function schedule(res, timestamp, message) {
    if (!scheduler.scheduleShutdown(timestamp)) {
      return res.status(400).json({ error: "Agendamento indisponível ou horário inválido" });
    }
    res.json({ status: message });
  }

  router.post("/shutdown", (req, res) => {
    schedule(res, Date.now() + 15000, "Desligamento agendado para daqui a 15 segundos");
  });

  router.post("/shutdown/:minutes", (req, res) => {
    const minutes = Number(req.params.minutes);
    const timestamp = Date.now() + minutes * 60000;
    if (!Number.isFinite(minutes) || minutes <= 0 || !Number.isFinite(timestamp)) {
      return res.status(400).json({ error: "Minutos inválidos" });
    }
    schedule(res, timestamp, `Desligamento em ${minutes} minutos`);
  });

  router.post("/schedule", (req, res) => {
    const { time } = req.body;
    if (!isValidTime(time)) {
      return res.status(400).json({ error: "Horário inválido (use HH:MM)" });
    }

    const [h, m] = time.split(":").map(Number);

    const date = new Date();
    date.setHours(h, m, 0, 0);
    if (date < new Date()) date.setDate(date.getDate() + 1);

    schedule(res, date.getTime(), `Desligamento agendado para ${time}`);
  });

  router.post("/cancel", (req, res) => {
    scheduler.cancelShutdown();
    res.json({ status: "Agendamento cancelado" });
  });

  return router;
}

module.exports = { createRoutes, PORT };
