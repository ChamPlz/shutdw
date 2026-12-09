const request = require("supertest");
const { createApp } = require("../server/webServer");
const { startServer, closeServer } = require("../server/listener");
const { RATE_LIMIT_ACTION_MAX, RATE_LIMIT_AUTH_MAX, RATE_LIMIT_READ_MAX } = require("../shared/constants");

let app, logger;
beforeEach(() => {
  logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn() };
  app = createApp({
    store: { read: () => ({ pin: "hash" }), state: () => "valid" },
    scheduler: { status: () => ({ remaining: 10 }) },
    pins: { authenticate: async () => null }, localOnly: true, logger,
  });
});

test.each([
  ["get", "/status", RATE_LIMIT_READ_MAX, 200],
  ["post", "/cancel", RATE_LIMIT_ACTION_MAX, 401],
  ["post", "/config/pin", RATE_LIMIT_AUTH_MAX, 401],
])("limite real de %s %s", async (method, path, limit, code) => {
  for (let i = 0; i < limit; i++) await request(app)[method](path).expect(code);
  await request(app)[method](path).expect(429);
  expect(logger.warn).toHaveBeenCalledTimes(code === 401 ? limit + 1 : 1);
  if (method === "get") expect(logger.info).toHaveBeenCalledTimes(limit);
});

test("serve telas e QR local e libera a porta no encerramento", async () => {
  const server = await startServer(app, true, 0);
  try {
    await request(server).get("/").expect(200);
    await request(server).get("/desktop/index.html").expect(200);
    const response = await request(server).get("/ip").expect(200);
    expect(response.body.url).toBe("http://127.0.0.1:3333");
    expect(response.body.qr).toMatch(/^data:image\/png;base64,/);
  } finally {
    await closeServer(server);
  }
  expect(server.listening).toBe(false);
});
