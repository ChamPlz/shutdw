const { createScheduler } = require("../server/shutdown");
const { powerOff } = require("../server/platform");

describe("agendador", () => {
  let state, store, scheduler, execute, onError;
  beforeEach(() => {
    jest.useFakeTimers();
    state = { scheduledAt: null };
    store = { read: () => state, updateConfig: patch => Object.assign(state, patch) };
    execute = jest.fn().mockResolvedValue();
    onError = jest.fn();
    const overlay = { createOverlay: jest.fn(), closeOverlay: jest.fn(), sendRemaining: jest.fn() };
    scheduler = createScheduler({ store, overlay, powerOff: execute, onError });
  });
  afterEach(() => { scheduler.stop(); jest.useRealTimers(); });

  test("valida antes de substituir e executa só ao vencer", async () => {
    scheduler.scheduleShutdown(Date.now() + 1000);
    scheduler.scheduleShutdown(Date.now() + 2000);
    expect(scheduler.scheduleShutdown(NaN)).toBe(false);
    expect(scheduler.scheduleShutdown(Date.now() - 1)).toBe(false);
    await jest.advanceTimersByTimeAsync(1000);
    expect(execute).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(1000);
    expect(execute).toHaveBeenCalledTimes(1);
    expect(scheduler.status()).toEqual({ remaining: null, outcome: "accepted" });
  });

  test("cancelamento remove timer e data persistida", async () => {
    scheduler.scheduleShutdown(Date.now() + 1000);
    scheduler.cancelShutdown();
    await jest.advanceTimersByTimeAsync(2000);
    expect(execute).not.toHaveBeenCalled();
    expect(state.scheduledAt).toBeNull();
  });

  test("restaura futuro e reporta falha de permissão do executor", async () => {
    expect(scheduler.restorePendingShutdown()).toBe(false);
    state.scheduledAt = Date.now() - 1;
    expect(scheduler.restorePendingShutdown()).toBe(false);
    expect(state.scheduledAt).toBeNull();
    state.scheduledAt = Date.now() + 1000;
    expect(scheduler.restorePendingShutdown()).toBe(true);
    execute.mockRejectedValue(new Error("sem permissão"));
    await jest.advanceTimersByTimeAsync(1000);
    expect(scheduler.status().outcome).toBe("failed");
    expect(onError).toHaveBeenCalledTimes(1);
  });
});

test.each([
  ["win32", "shutdown.exe", ["/s", "/t", "0"]],
  ["linux", "shutdown", ["-h", "now"]],
  ["darwin", "osascript", ["-e", 'tell app "System Events" to shut down']],
])("argumentos de %s", async (platform, command, args) => {
  const execute = jest.fn();
  await powerOff(platform, execute);
  expect(execute).toHaveBeenCalledWith(command, args, expect.objectContaining({ timeout: 5000 }));
});
