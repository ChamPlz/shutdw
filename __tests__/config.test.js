const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { openConfig } = require("../server/config");
const { createPins } = require("../server/pins");
const { verifyPin } = require("../server/auth");

let directory, file, store;
const logger = { error: jest.fn() };
beforeEach(() => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), "shutdw-test-"));
  file = path.join(directory, "config.json");
  store = openConfig(directory, logger);
});
afterEach(() => {
  jest.restoreAllMocks();
  fs.rmSync(directory, { recursive: true, force: true });
});

test("cadastros simultâneos só permitem um primeiro PIN e o resultado persiste", async () => {
  expect(store.state()).toBe("new");
  const pins = createPins(store);
  const results = await Promise.all(["1234", "5678"].map(pin => pins.setPin(pin, null)));
  expect(results.filter(r => r.code === 409)).toHaveLength(1);
  expect(openConfig(directory, logger).read()).toEqual(store.read());
});

test("migra credencial legada preservando preferências e data", async () => {
  fs.writeFileSync(file, JSON.stringify({ pin: "pass", scheduledAt: 123, useIPv6: true }));
  store = openConfig(directory, logger);
  expect(await createPins(store).authenticate("pass")).toBeTruthy();
  expect(await verifyPin(store.read().pin, "pass")).toBe(true);
  expect(openConfig(directory, logger).read()).toMatchObject({ scheduledAt: 123, useIPv6: true });
});

test.each(["123", "abcd", "1".repeat(21)])("rejeita novo PIN inválido %s", async value => {
  expect(await createPins(store).setPin(value, null)).toMatchObject({ code: 400 });
  expect(store.state()).toBe("new");
});

test("falha na substituição preserva memória e arquivo", () => {
  store.updateConfig({ autoStart: true });
  jest.spyOn(fs, "renameSync").mockImplementation(() => { throw new Error("sem permissão"); });
  expect(() => store.updateConfig({ autoStart: false })).toThrow();
  expect(store.read().autoStart).toBe(true);
  expect(openConfig(directory, logger).read().autoStart).toBe(true);
  expect(fs.readdirSync(directory)).toEqual(["config.json"]);
});

test("erro de leitura exige recuperação local", () => {
  jest.spyOn(fs, "readFileSync").mockImplementation(() => { throw Object.assign(new Error(), { code: "EACCES" }); });
  expect(openConfig(directory, logger).state()).toBe("unreadable");
});

test("recuperação preserva o JSON truncado antes da substituição", async () => {
  fs.writeFileSync(file, '{"pin":');
  store = openConfig(directory, logger);
  expect(store.state()).toBe("unreadable");
  expect(() => store.updateConfig({ pin: null })).toThrow();
  await createPins(store).setPin("1234", null, true);
  const backup = fs.readdirSync(directory).find(name => name.startsWith("config-danificado-"));
  expect(fs.readFileSync(path.join(directory, backup), "utf8")).toBe('{"pin":');
  expect(await verifyPin(openConfig(directory, logger).read().pin, "1234")).toBe(true);
});
