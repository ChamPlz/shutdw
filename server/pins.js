const auth = require("./auth");
const { isValidPin } = require("../shared/pinPolicy");

function createPins(store) {
  async function setPin(newPin, expected, recovery = false) {
    if (!isValidPin(newPin)) return { error: "Use de 4 a 20 dígitos", code: 400 };
    const state = store.state();
    const hash = await auth.hashPin(newPin);
    if (store.read().pin !== expected || store.state() !== state) {
      return { error: "O PIN foi alterado. Tente novamente", code: 409 };
    }
    if (recovery) store.recover(hash);
    else store.updateConfig({ pin: hash });
    return { status: "PIN salvo" };
  }

  async function authenticate(provided) {
    const stored = store.read().pin;
    if (!stored || !provided) return null;
    if (auth.isHash(stored)) {
      const valid = await auth.verifyPin(stored, provided);
      return valid && store.read().pin === stored ? stored : null;
    }
    if (provided !== stored) return null;
    const hash = await auth.hashPin(provided);
    if (store.read().pin !== stored) return null;
    store.updateConfig({ pin: hash });
    return hash;
  }

  return { setPin, authenticate };
}

module.exports = { createPins };
