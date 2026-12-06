export function parseNumericValue(text, min, max, step) {
  const precision = (String(step).split(".")[1] ?? "").length;
  const pattern = precision ? /^(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)$/ : /^[0-9]+$/;
  if (text !== text.trim() || !pattern.test(text)) return null;

  const value = Number(text);
  if (!Number.isFinite(value) || value < min || value > max) return null;

  const scale = 10 ** precision;
  const scaled = (value + Number.EPSILON) * scale;
  const steps = Math.round((scaled - min * scale) / (step * scale));
  const snapped = min + steps * step;
  return Number(snapped.toFixed(precision));
}

export function bindNumericEntry(slider, input, warning, pause) {
  const min = Number(slider.min);
  const max = Number(slider.max);
  const step = Number(slider.step);
  const decimal = step < 1;
  const format = value => value.toFixed(decimal ? 2 : 0);
  const message = decimal
    ? `Enter a number between ${format(min)} and ${format(max)}.`
    : `Enter a whole number from ${min} to ${max}.`;

  let draft = input.value;
  let rejected = false;
  let changed = false;
  let warningTimer;

  function clearWarning() {
    clearTimeout(warningTimer);
    input.removeAttribute("aria-invalid");
    warning.textContent = "";
  }

  function warn() {
    clearTimeout(warningTimer);
    input.setAttribute("aria-invalid", "true");
    if (!warning.textContent) warning.textContent = message;
    warningTimer = setTimeout(clearWarning, 2500);
  }

  function allowsDraft(value) {
    return value.length <= input.maxLength &&
      (decimal ? !/[^0-9.]|\..*\./.test(value) : !/[^0-9]/.test(value));
  }

  function checkInsertion(event, text) {
    const next = input.value.slice(0, input.selectionStart) + text + input.value.slice(input.selectionEnd);
    if (allowsDraft(next)) return;
    event.preventDefault();
    rejected = true;
    warn();
  }

  function commit() {
    if (!changed && !rejected) return;
    const value = rejected ? null : parseNumericValue(input.value, min, max, step);
    rejected = false;
    changed = false;
    if (value === null) {
      input.value = draft = format(slider.valueAsNumber);
      warn();
      return;
    }
    clearWarning();
    slider.value = String(value);
    input.value = draft = format(slider.valueAsNumber);
    slider.dispatchEvent(new Event("input", { bubbles: true }));
  }

  input.addEventListener("focus", () => {
    pause();
    draft = input.value;
  });
  input.addEventListener("beforeinput", event => {
    if (event.cancelable && event.inputType === "insertText" && event.data !== null) {
      checkInsertion(event, event.data);
    }
  });
  input.addEventListener("paste", event => {
    if (event.clipboardData) checkInsertion(event, event.clipboardData.getData("text/plain"));
  });
  input.addEventListener("input", () => {
    if (!allowsDraft(input.value)) {
      input.value = draft;
      rejected = true;
      warn();
      return;
    }
    draft = input.value;
    changed = true;
    rejected = false;
    if (parseNumericValue(draft, min, max, step) !== null) clearWarning();
  });
  input.addEventListener("keydown", event => {
    if (event.key !== "Enter" || event.isComposing) return;
    event.preventDefault();
    commit();
  });
  input.addEventListener("blur", commit);
  slider.addEventListener("input", clearWarning);
}
