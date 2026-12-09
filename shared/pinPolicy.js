const PIN_MAX_LENGTH = 20;
function isValidPin(value) {
  return typeof value === "string" && /^[0-9]{4,20}$/.test(value);
}

function setupPinValidation(input) {
  if (!input) return;
  input.addEventListener("input", () => {
    input.value = input.value.replace(/\D/g, "").slice(0, PIN_MAX_LENGTH);
  });
  function validate() {
    const valid = !input.value || isValidPin(input.value);
    input.classList.toggle("valid", valid);
    input.classList.toggle("invalid", !valid);
  }
  input.addEventListener("blur", validate);
  input.addEventListener("keydown", event => {
    if (event.key === "Enter") validate();
  });
}

if (typeof module !== "undefined") module.exports = { isValidPin };
