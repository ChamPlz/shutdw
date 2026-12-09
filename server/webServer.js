const express = require("express");
const { rateLimit } = require("express-rate-limit");
const path = require("path");

const { createRoutes } = require("./routes");
const { createCorsMiddleware } = require("./cors");
const { RATE_LIMIT_WINDOW_MS, RATE_LIMIT_READ_MAX, RATE_LIMIT_ACTION_MAX, RATE_LIMIT_AUTH_MAX, CORS_ALLOWED_ORIGINS } = require("../shared/constants");

function createApp({ store, scheduler, pins, logger, localOnly = false }) {
  const app = express();

  // ============================================================================
  // SECURITY HEADERS
  // ============================================================================
  // CSP: Content Security Policy — backup da meta tag no HTML
  app.use((req, res, next) => {
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data: blob:;"
    );
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-XSS-Protection", "1; mode=block");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("X-DNS-Prefetch-Control", "off");
    // Permissions-Policy: bloqueia APIs sensíveis (geolocation, microphone, camera, etc)
    res.setHeader("Permissions-Policy", "geolocation=(), microphone=(), camera=(), payment=(), usb=(), magnetometer=(), gyroscope=(), accelerometer=()");
    next();
  });

  app.use(createCorsMiddleware(CORS_ALLOWED_ORIGINS));

  app.use(express.json());

  // Logging middleware — log todas requisições (sem bodies por segurança)
  app.use((req, res, next) => {
    const start = Date.now();
    res.on("finish", () => {
      const duration = Date.now() - start;
      const logData = {
        method: req.method,
        path: req.path,
        status: res.statusCode,
        duration: `${duration}ms`,
        ip: req.ip,
      };
      if (res.statusCode >= 500) {
        logger.error("Request error", logData);
      } else if (res.statusCode >= 400) {
        logger.warn("Request warning", logData);
      } else {
        logger.info("Request handled", logData);
      }
    });
    next();
  });

  app.use("/desktop", (req, res, next) => {
    if (!["127.0.0.1", "::ffff:127.0.0.1", "::1"].includes(req.socket.remoteAddress)) return res.sendStatus(403);
    next();
  }, express.static(path.join(__dirname, "../renderer")));
  app.use("/shared", express.static(path.join(__dirname, "../shared")));
  app.use(express.static(path.join(__dirname, "../web")));
  app.use(express.static(path.join(__dirname, "../shared")));

  // Rate limits diferenciados por tipo de operação
  const readLimiter = rateLimit({
    windowMs: RATE_LIMIT_WINDOW_MS,
    limit: RATE_LIMIT_READ_MAX,
    message: { error: "Muitas requisições, tente novamente em breve." },
    statusCode: 429,
  });

  const actionLimiter = rateLimit({
    windowMs: RATE_LIMIT_WINDOW_MS,
    limit: RATE_LIMIT_ACTION_MAX,
    message: { error: "Muitas ações, aguarde antes de tentar novamente." },
    statusCode: 429,
  });

  const authLimiter = rateLimit({
    windowMs: RATE_LIMIT_WINDOW_MS,
    limit: RATE_LIMIT_AUTH_MAX,
    message: { error: "Muitas tentativas de autenticação. Tente novamente em 1 minuto." },
    statusCode: 429,
  });

  // Aplicar limiters por tipo de rota
  app.post("/config/pin", authLimiter);
  // Aplica rate limiting diferenciado:
  // - GET endpoints: readLimiter (120 req/min) — Leituras de status/config
  // - POST/PUT/DELETE endpoints: actionLimiter (20 req/min) — Operações destrutivas (shutdown, schedule, config changes)
  // - POST /config/pin: authLimiter (5 req/min) — Aplicado separadamente ANTES deste middleware
  app.use((req, res, next) => {
    if (req.method === "GET") return readLimiter(req, res, next);
    return actionLimiter(req, res, next);
  });

  app.use(createRoutes({ store, scheduler, pins, localOnly }));
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    logger.error("Falha na requisição", { path: req.path, error: err.message });
    const code = err.status || 500;
    res.status(code).json({ error: code === 400 ? "Requisição inválida" : "Falha ao concluir a operação" });
  });
  return app;
}

module.exports = { createApp };
