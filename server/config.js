const fs = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");

const defaults = { pin: null, scheduledAt: null, autoStart: false, useIPv6: false };

function validate(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new Error("Formato de configuração inválido");
  }
  const config = { ...defaults };
  for (const key of Object.keys(defaults)) {
    if (Object.hasOwn(input, key)) config[key] = input[key];
  }
  if ((config.pin !== null && (typeof config.pin !== "string" || !config.pin.length)) ||
      (config.scheduledAt !== null && !Number.isFinite(config.scheduledAt)) ||
      typeof config.autoStart !== "boolean" || typeof config.useIPv6 !== "boolean") {
    throw new Error("Campos de configuração inválidos");
  }
  return Object.freeze(config);
}

function openConfig(directory, logger) {
  const filename = path.join(directory, "config.json");
  let state = "new";
  let current = Object.freeze({ ...defaults });
  try {
    current = validate(JSON.parse(fs.readFileSync(filename, "utf8")));
    state = "valid";
  } catch (error) {
    if (error.code !== "ENOENT") {
      state = "unreadable";
      logger.error("Configuração requer recuperação local", { error: error.message });
    }
  }

  function persist(candidate) {
    fs.mkdirSync(directory, { recursive: true });
    const temporary = path.join(directory, `config-${randomUUID()}.tmp`);
    try {
      fs.writeFileSync(temporary, JSON.stringify(candidate, null, 2), { flag: "wx", mode: 0o600, flush: true });
      fs.renameSync(temporary, filename);
    } finally {
      fs.rmSync(temporary, { force: true });
    }
    current = candidate;
    state = "valid";
  }

  return {
    read: () => current,
    state: () => state,
    updateConfig(patch) {
      if (state === "unreadable") throw new Error("Recupere a configuração pelo desktop");
      persist(validate({ ...current, ...patch }));
    },
    recover(pin) {
      if (state !== "unreadable") throw new Error("Recuperação indisponível");
      const candidate = validate({ ...defaults, pin });
      fs.copyFileSync(filename, path.join(directory, `config-danificado-${randomUUID()}.json`), fs.constants.COPYFILE_EXCL);
      persist(candidate);
    },
  };
}

module.exports = { openConfig };
