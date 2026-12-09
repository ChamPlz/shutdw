function createScheduler({ store, overlay, powerOff, onError, now = Date.now }) {
  let timer;
  let outcome = null;
  let executing = false;

  function stop() {
    clearInterval(timer);
    timer = undefined;
    overlay.closeOverlay();
  }

  function scheduleShutdown(timestamp) {
    if (executing || !Number.isSafeInteger(timestamp) || timestamp <= now()) return false;
    store.updateConfig({ scheduledAt: timestamp });
    clearInterval(timer);
    outcome = null;
    overlay.createOverlay();
    const remaining = () => Math.max(0, Math.ceil((timestamp - now()) / 1000));
    overlay.sendRemaining(remaining());
    timer = setInterval(async () => {
      const seconds = remaining();
      overlay.sendRemaining(seconds);
      if (seconds > 0) return;
      stop();
      executing = true;
      try {
        store.updateConfig({ scheduledAt: null });
        await powerOff();
        outcome = "accepted";
      } catch (error) {
        outcome = "failed";
        onError(error);
      } finally {
        executing = false;
      }
    }, 1000);
    return true;
  }

  function cancelShutdown() {
    if (executing) throw new Error("Desligamento em execução");
    store.updateConfig({ scheduledAt: null });
    stop();
    outcome = null;
  }

  function restorePendingShutdown() {
    const { scheduledAt } = store.read();
    if (scheduledAt === null) return false;
    if (scheduledAt > now()) return scheduleShutdown(scheduledAt);
    store.updateConfig({ scheduledAt: null });
    return false;
  }

  function status() {
    const { scheduledAt } = store.read();
    const remaining = scheduledAt === null ? null : Math.max(0, Math.ceil((scheduledAt - now()) / 1000));
    return { remaining, outcome };
  }

  return { scheduleShutdown, cancelShutdown, restorePendingShutdown, status, stop };
}

module.exports = { createScheduler };
