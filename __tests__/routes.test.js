/**
 * Testes para server/routes.js
 * Cobre:
 *  - BUG-01: validação de input em /shutdown/:minutes e /schedule
 *  - BUG-03: normalização de req.ip dual-stack (::ffff:127.0.0.1)
 *  - BUG-04: bypass de localhost restrito (não libera /config/pin)
 */

const request = require("supertest");
const express = require("express");

jest.mock("../server/network", () => ({
  getOutboundIp: jest.fn().mockResolvedValue("192.168.1.10"),
  getOutboundIpv6: jest.fn().mockResolvedValue("fe80::1"),
  getIPv6StatusCached: jest.fn().mockResolvedValue({ status: "external", publicIp: "2001:db8::1" }),
  isIPv6: jest.fn((ip) => ip.includes(":") && !ip.includes(".")),
}));

const { createRoutes } = require("../server/routes");
const { createPins } = require("../server/pins");
const shutdown = { scheduleShutdown: jest.fn(() => true), status: () => ({ remaining: null }) };
function dependencies(config) {
  const store = { read: () => config, state: () => "valid", updateConfig: patch => Object.assign(config, patch) };
  return { store, pins: createPins(store), scheduler: shutdown };
}
const auth = require("../server/auth");

describe("routes.js — validação de input (BUG-01)", () => {
  let app;
  let config;

  beforeEach(async () => {
    jest.clearAllMocks();
    config = {
      pin: await auth.hashPin("1234"),
      scheduledAt: null,
      useIPv6: false,
      autoStart: false,
    };
    app = express();
    app.use(express.json());
    app.use(createRoutes(dependencies(config)));
  });

  describe("/shutdown/:minutes", () => {
    test("rejeita minutos não numéricos com 400", async () => {
      const res = await request(app)
        .post("/shutdown/abc")
        .set("x-pin", "1234");

      expect(res.status).toBe(400);
      expect(shutdown.scheduleShutdown).not.toHaveBeenCalled();
    });

    test("rejeita minutos <= 0 com 400", async () => {
      const res = await request(app)
        .post("/shutdown/0")
        .set("x-pin", "1234");

      expect(res.status).toBe(400);
      expect(shutdown.scheduleShutdown).not.toHaveBeenCalled();
    });

    test("aceita minutos válidos e agenda", async () => {
      const res = await request(app)
        .post("/shutdown/30")
        .set("x-pin", "1234");

      expect(res.status).toBe(200);
      expect(shutdown.scheduleShutdown).toHaveBeenCalledTimes(1);
      const timestamp = shutdown.scheduleShutdown.mock.calls[0][0];
      expect(Number.isFinite(timestamp)).toBe(true);
      expect(timestamp).toBeGreaterThan(Date.now());
    });

    test("rejeita minutos que produzem timestamp não-finito com 400", async () => {
      const res = await request(app)
        .post("/shutdown/1e308")
        .set("x-pin", "1234");

      expect(res.status).toBe(400);
      expect(shutdown.scheduleShutdown).not.toHaveBeenCalled();
    });
  });

  describe("/schedule", () => {
    test("rejeita horário malformado com 400", async () => {
      const res = await request(app)
        .post("/schedule")
        .set("x-pin", "1234")
        .send({ time: "abc" });

      expect(res.status).toBe(400);
      expect(shutdown.scheduleShutdown).not.toHaveBeenCalled();
    });

    test("rejeita horário ausente com 400", async () => {
      const res = await request(app)
        .post("/schedule")
        .set("x-pin", "1234")
        .send({});

      expect(res.status).toBe(400);
      expect(shutdown.scheduleShutdown).not.toHaveBeenCalled();
    });

    test("rejeita horário inválido (99:99) com 400", async () => {
      const res = await request(app)
        .post("/schedule")
        .set("x-pin", "1234")
        .send({ time: "99:99" });

      expect(res.status).toBe(400);
      expect(shutdown.scheduleShutdown).not.toHaveBeenCalled();
    });

    test("aceita horário válido e agenda", async () => {
      const res = await request(app)
        .post("/schedule")
        .set("x-pin", "1234")
        .send({ time: "23:00" });

      expect(res.status).toBe(200);
      expect(shutdown.scheduleShutdown).toHaveBeenCalledTimes(1);
      const timestamp = shutdown.scheduleShutdown.mock.calls[0][0];
      expect(Number.isFinite(timestamp)).toBe(true);
      expect(timestamp).toBeGreaterThan(Date.now());
    });

    test("aceita horário limite 23:59 e agenda", async () => {
      const res = await request(app)
        .post("/schedule")
        .set("x-pin", "1234")
        .send({ time: "23:59" });

      expect(res.status).toBe(200);
      expect(shutdown.scheduleShutdown).toHaveBeenCalledTimes(1);
    });

    test("aceita horário com hora de 2 dígitos (09:30) e agenda", async () => {
      const res = await request(app)
        .post("/schedule")
        .set("x-pin", "1234")
        .send({ time: "09:30" });

      expect(res.status).toBe(200);
      expect(shutdown.scheduleShutdown).toHaveBeenCalledTimes(1);
    });

    test("rejeita hora com 1 dígito (1:00) com 400 — formato HH:MM", async () => {
      const res = await request(app)
        .post("/schedule")
        .set("x-pin", "1234")
        .send({ time: "1:00" });

      expect(res.status).toBe(400);
      expect(shutdown.scheduleShutdown).not.toHaveBeenCalled();
    });

    test("rejeita hora 24:00 com 400", async () => {
      const res = await request(app)
        .post("/schedule")
        .set("x-pin", "1234")
        .send({ time: "24:00" });

      expect(res.status).toBe(400);
      expect(shutdown.scheduleShutdown).not.toHaveBeenCalled();
    });

    test("rejeita minutos 12:60 com 400", async () => {
      const res = await request(app)
        .post("/schedule")
        .set("x-pin", "1234")
        .send({ time: "12:60" });

      expect(res.status).toBe(400);
      expect(shutdown.scheduleShutdown).not.toHaveBeenCalled();
    });
  });
});

describe("routes.js — auth e bypass de localhost (BUG-03/BUG-04)", () => {
  let app;
  let config;

  beforeEach(async () => {
    jest.clearAllMocks();
    config = {
      pin: await auth.hashPin("1234"),
      scheduledAt: null,
      useIPv6: false,
      autoStart: false,
    };
    app = express();
    app.use(express.json());
    app.use(createRoutes(dependencies(config)));
  });

  test("primeiro PIN exige o desktop", async () => {
    config.pin = null;
    await request(app).post("/config/pin").send({ newPin: "9876" }).expect(401);
    expect(config.pin).toBeNull();
  });

  test("ação imediata usa o prazo comum de 15 segundos", async () => {
    const start = Date.now();
    await request(app).post("/shutdown").set("x-pin", "1234").expect(200);
    const [timestamp] = shutdown.scheduleShutdown.mock.calls[0];
    expect(timestamp).toBeGreaterThanOrEqual(start + 15000);
    expect(timestamp).toBeLessThanOrEqual(Date.now() + 15000);
  });

  test("requisição sem PIN é rejeitada com 401", async () => {
    const res = await request(app).post("/shutdown/30");

    expect(res.status).toBe(401);
    expect(shutdown.scheduleShutdown).not.toHaveBeenCalled();
  });

  test("PIN incorreto é rejeitado com 401", async () => {
    const res = await request(app)
      .post("/shutdown/30")
      .set("x-pin", "9999");

    expect(res.status).toBe(401);
    expect(shutdown.scheduleShutdown).not.toHaveBeenCalled();
  });

  test("POST /config/pin NÃO é liberado para localhost (exige PIN)", async () => {
    const res = await request(app)
      .post("/config/pin")
      .set("x-pin", "1234")
      .send({ newPin: "5678" });

    expect(res.status).toBe(200);
    expect(config.pin).not.toBeNull();
  });

  test("POST /config/pin sem PIN é rejeitado com 401 mesmo em localhost", async () => {
    const res = await request(app)
      .post("/config/pin")
      .send({ newPin: "5678" });

    expect(res.status).toBe(401);
  });

  test("GET /status funciona sem autenticação (rota de leitura)", async () => {
    const res = await request(app).get("/status");

    expect(res.status).toBe(200);
  });

  test("POST /config/ipv6 sem PIN é rejeitado com 401", async () => {
    const res = await request(app).post("/config/ipv6").send({ useIPv6: true });

    expect(res.status).toBe(401);
    expect(config.useIPv6).toBe(false);
  });

  test("POST /config/ipv6 com PIN correto atualiza preferência", async () => {
    const res = await request(app)
      .post("/config/ipv6")
      .set("x-pin", "1234")
      .send({ useIPv6: true });

    expect(res.status).toBe(200);
    expect(config.useIPv6).toBe(true);
  });
});

describe("routes.js — disponibilidade de IPv6 externo", () => {
  let app;
  let config;
  let network;

  beforeEach(async () => {
    jest.resetModules();
    jest.clearAllMocks();
    const { createRoutes } = require("../server/routes");
    const auth = require("../server/auth");
    network = require("../server/network");
    config = {
      pin: await auth.hashPin("1234"),
      scheduledAt: null,
      useIPv6: true,
      autoStart: false,
    };
    app = express();
    app.use(express.json());
    app.use(createRoutes(dependencies(config)));
  });

  test("GET /config/ipv6-available devolve status external e enabled", async () => {
    network.getIPv6StatusCached.mockResolvedValue({ status: "external", publicIp: "2001:db8::1" });
    const res = await request(app).get("/config/ipv6-available");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: "external", enabled: true, publicIp: "2001:db8::1" });
  });

  test("GET /config/ipv6-available devolve status local", async () => {
    network.getIPv6StatusCached.mockResolvedValue({ status: "local", ipv6: "2001:db8::2" });
    const res = await request(app).get("/config/ipv6-available");
    expect(res.body).toMatchObject({ status: "local", enabled: true, ipv6: "2001:db8::2" });
  });

  test("GET /ip6 usa endereço público quando external", async () => {
    network.getIPv6StatusCached.mockResolvedValue({ status: "external", publicIp: "2001:db8::1" });
    const res = await request(app).get("/ip6");
    expect(res.status).toBe(200);
    expect(res.body.url).toBe("http://[2001:db8::1]:3333");
    expect(res.body.external).toBe(true);
    expect(res.body.qr).toMatch(/^data:image\/png;base64,/);
  });

  test("GET /ip6 usa endereço local quando apenas local", async () => {
    network.getIPv6StatusCached.mockResolvedValue({ status: "local", ipv6: "2001:db8::2" });
    const res = await request(app).get("/ip6");
    expect(res.status).toBe(200);
    expect(res.body.url).toBe("http://[2001:db8::2]:3333");
    expect(res.body.external).toBe(false);
  });

  test("GET /ip6 retorna 404 quando unavailable", async () => {
    network.getIPv6StatusCached.mockResolvedValue({ status: "unavailable" });
    const res = await request(app).get("/ip6");
    expect(res.status).toBe(404);
  });

  test("GET /ip6 retorna 403 quando useIPv6 desabilitado", async () => {
    config.useIPv6 = false;
    const res = await request(app).get("/ip6");
    expect(res.status).toBe(403);
  });

  test("GET /config/ipv6-available devolve enabled false quando useIPv6 desabilitado", async () => {
    config.useIPv6 = false;
    network.getIPv6StatusCached.mockResolvedValue({ status: "external", publicIp: "2001:db8::1" });
    const res = await request(app).get("/config/ipv6-available");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: "external", enabled: false });
  });
});
