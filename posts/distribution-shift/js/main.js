import { isPlainClick, scrollToPosition } from "../../../assets/js/site-ui.js?v=floating-dock";
import { bindNumericEntry } from "./numeric-entry.js";
import { probabilityGrid, simulateMitigation, simulateShiftAnatomy, simulateTemporalDrift } from "./math-engine.js?v=deployment-polish";
import { drawAnatomy, drawMitigation, drawTemporal, prepareCanvas } from "./renderer.js?v=floating-dock";

const root = document.documentElement;

function readPlotPalette() {
  const styles = getComputedStyle(root);
  const color = token => styles.getPropertyValue(token).trim();
  const dark = root.dataset.theme === "dark";
  return {
    dark,
    classes: [color("--viz-blue"), color("--viz-vermillion")],
    green: color("--viz-bluish-green"),
    purple: color("--viz-reddish-purple"),
    ink: color("--ink"),
    gray: color("--secondary"),
    border: color("--border"),
    panel: color("--panel"),
    background: color("--plot-background") || (dark ? "#12181f" : "#ffffff"),
    halo: color("--plot-halo"),
  };
}

let palette = readPlotPalette();
const plotRedraws = [];
new MutationObserver(() => {
  if (palette.dark === (root.dataset.theme === "dark")) return;
  palette = readPlotPalette();
  for (const redraw of plotRedraws) redraw();
}).observe(root, { attributeFilter: ["data-theme"] });

const byId = id => document.getElementById(id);
const metric = (id, value) => { byId(id).textContent = value; };
function output(slider, value) {
  const input = byId(`${slider.id}-value`);
  if (document.activeElement !== input) input.value = value;
}
const percent = value => value === null ? "\u2014" : `${(100 * value).toFixed(1)}%`;

const presetHints = {
  anatomy: {
    covariate: "Drag Time (t) forward to move the cloud across a fixed boundary. The label flip rate stays at 0%.",
    concept: "Drag Time (t) forward and watch the boundary rotate through the stationary cloud.",
    both: "Increase Shift strength at a nonzero Time (t) to see the cloud move and the boundary rotate together.",
  },
  temporal: {
    gradual: "Drag Time slice from 1 to 12 to watch the boundary turn gradually. Compare the error curve under Chronological Split and Random 50/50 Split.",
    abrupt: "Drag Time slice across the Switch step to see the boundary jump. Move Switch step to see how the timing changes the error curve.",
    recurring: "Drag Time slice past 5 and then past 9. Watch the boundary switch orientation and then return to its starting angle.",
  },
  mitigation: {
    scale: "Play the stream to see Normalized move with the cloud. Static stays near its starting position while Online follows with a delay.",
    concept: "Watch the dashed rule rotate through a stationary cloud. Lower \u03bb to help Online turn faster.",
    noisy: "Lower \u03bb toward 0.40 and follow the faint green trail. Online reacts more strongly to the labels in each small slice.",
  },
};

function selectedPreset(figure) {
  return figure.querySelector("[data-preset][aria-pressed=true]").dataset.preset;
}

function bindPresets(figure, update) {
  const hint = figure.querySelector(".figure-watch");
  const message = hint.querySelector("[role=status]");
  const hints = presetHints[figure.id];
  message.textContent = hints[selectedPreset(figure)];
  hint.hidden = false;
  for (const button of figure.querySelectorAll("[data-preset]")) {
    button.addEventListener("click", () => {
      if (button.getAttribute("aria-pressed") === "true") return;
      figure.querySelector("[data-preset][aria-pressed=true]").setAttribute("aria-pressed", "false");
      button.setAttribute("aria-pressed", "true");
      message.textContent = hints[button.dataset.preset];
      update();
    });
  }
}

const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const defaultCamera = { yaw: -0.53, pitch: 0.58, zoom: 1 };
const minZoom = 0.7;
const maxZoom = 2.2;
const zoomStep = 1.15;
const yawPerCanvasWidth = 170 * Math.PI / 180;

function mountPlot(figure, defaultMode, draw) {
  const canvas = figure.querySelector("canvas");
  const stage = canvas.parentElement;
  const view = { mode: defaultMode, ...defaultCamera };
  const toolbar = byId("plot-toolbar").content.firstElementChild.cloneNode(true);
  stage.before(toolbar);
  const orbit = document.createElement("div");
  orbit.className = "orbit-area";
  orbit.tabIndex = 0;
  orbit.setAttribute("role", "group");
  orbit.setAttribute("aria-label", "3D plot. Drag or use the arrow keys to rotate. Press plus or minus to zoom.");
  stage.append(orbit);
  const buttons = [...toolbar.querySelectorAll("[data-view]")];
  const hint = toolbar.querySelector(".orbit-hint");
  const reset = toolbar.querySelector(".reset-view");
  const cameraControls = toolbar.querySelector(".camera-controls");
  const zoomOut = toolbar.querySelector('[data-zoom="out"]');
  const zoomIn = toolbar.querySelector('[data-zoom="in"]');
  const zoomReset = toolbar.querySelector('[data-zoom="reset"]');
  const previous = document.createElement("canvas");
  let pending = false;
  let transitionStart = null;
  let hasDrawn = false;

  function redraw() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(now => {
      pending = false;
      const surface = prepareCanvas(canvas, canvas.getBoundingClientRect(), window.devicePixelRatio || 1, palette.background);
      if (!surface) return;
      draw(surface, view);
      hasDrawn = true;
      if (transitionStart !== null && !reducedMotion.matches) {
        const progress = Math.max(0, Math.min(1, (now - transitionStart) / 190));
        if (progress < 1) {
          const { ctx, width, height } = surface;
          ctx.save();
          ctx.globalAlpha = (1 - progress) ** 2;
          ctx.drawImage(previous, 0, 0, width, height);
          ctx.restore();
          redraw();
        } else transitionStart = null;
      } else transitionStart = null;
    });
  }

  function transition() {
    if (hasDrawn && !reducedMotion.matches) {
      previous.width = canvas.width;
      previous.height = canvas.height;
      const ctx = previous.getContext("2d");
      ctx.drawImage(canvas, 0, 0);
      transitionStart = performance.now();
    }
    redraw();
  }

  let usedOrbit = false;
  function updateViewControls() {
    const is3D = view.mode === "3d";
    for (const button of buttons) button.setAttribute("aria-pressed", String(button.dataset.view === view.mode));
    orbit.hidden = !is3D;
    hint.hidden = !is3D;
    hint.classList.toggle("is-muted", !is3D || usedOrbit);
    cameraControls.hidden = !is3D;
    zoomOut.disabled = view.zoom <= minZoom;
    zoomIn.disabled = view.zoom >= maxZoom;
    const zoomPercent = `${Math.round(view.zoom * 100)}%`;
    zoomReset.textContent = zoomPercent;
    zoomReset.setAttribute("aria-label", `Reset zoom, current zoom ${zoomPercent}`);
  }

  function rotate(dx, dy) {
    usedOrbit = true;
    transitionStart = null;
    view.yaw = (view.yaw + dx) % (2 * Math.PI);
    view.pitch = Math.max(0.18, Math.min(1.40, view.pitch + dy));
    updateViewControls();
    redraw();
  }

  function zoom(factor) {
    const next = Math.max(minZoom, Math.min(maxZoom, view.zoom * factor));
    if (Math.abs(next - view.zoom) < 1e-10) return;
    view.zoom = Math.abs(next - 1) < 1e-10 ? 1 : next;
    transitionStart = null;
    updateViewControls();
    redraw();
  }

  zoomOut.addEventListener("click", () => zoom(1 / zoomStep));
  zoomIn.addEventListener("click", () => zoom(zoomStep));
  zoomReset.addEventListener("click", () => zoom(defaultCamera.zoom / view.zoom));
  orbit.addEventListener("wheel", event => {
    if ((!event.ctrlKey && !event.metaKey) || !event.cancelable || !event.deltaY) return;
    event.preventDefault();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? orbit.clientHeight : 1;
    const delta = Math.max(-120, Math.min(120, event.deltaY * unit));
    zoom(Math.exp(-delta * 0.002));
  }, { passive: false });

  let drag;
  orbit.addEventListener("pointerdown", event => {
    if (event.button !== 0 || drag) return;
    const width = canvas.getBoundingClientRect().width;
    if (width <= 0) return;
    orbit.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, radiansPerPixel: yawPerCanvasWidth / width };
  });
  orbit.addEventListener("pointermove", event => {
    if (event.pointerId !== drag?.id) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (dx || dy) rotate(dx * drag.radiansPerPixel, dy * drag.radiansPerPixel * 0.8);
    drag.x = event.clientX;
    drag.y = event.clientY;
  });
  orbit.addEventListener("lostpointercapture", () => { drag = null; });
  orbit.addEventListener("keydown", event => {
    if (event.key === "+" || event.key === "-") {
      event.preventDefault();
      zoom(event.key === "+" ? zoomStep : 1 / zoomStep);
      return;
    }
    const offsets = { ArrowLeft: [-0.1, 0], ArrowRight: [0.1, 0], ArrowUp: [0, -0.08], ArrowDown: [0, 0.08] };
    if (!Object.hasOwn(offsets, event.key)) return;
    event.preventDefault();
    rotate(...offsets[event.key]);
  });
  reset.addEventListener("click", () => {
    Object.assign(view, defaultCamera);
    updateViewControls();
    orbit.focus({ preventScroll: true });
    transition();
  });
  function setMode(mode) {
    if (view.mode === mode) return;
    view.mode = mode;
    updateViewControls();
    transition();
  }
  for (const button of buttons) button.addEventListener("click", () => setMode(button.dataset.view));
  updateViewControls();
  new ResizeObserver(redraw).observe(canvas);
  function watchPixelRatio() {
    const query = matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
    query.addEventListener("change", () => {
      redraw();
      watchPixelRatio();
    }, { once: true });
  }
  watchPixelRatio();
  plotRedraws.push(() => {
    transitionStart = null;
    redraw();
  });
  document.fonts?.ready.then(redraw);
  redraw();
  return { redraw, transition, setMode };
}

function bindPlayback(figure, slider, update, delay) {
  const button = figure.querySelector("[data-play]");
  let timer = null;

  function pause() {
    clearInterval(timer);
    timer = null;
    button.textContent = "Play";
    button.setAttribute("aria-label", `Play ${slider.labels[0].textContent}`);
  }

  function advance() {
    slider.stepUp();
    update();
    if (slider.valueAsNumber >= Number(slider.max)) pause();
  }

  slider.addEventListener("input", () => {
    pause();
    update();
  });
  button.addEventListener("click", () => {
    if (timer !== null) {
      pause();
      return;
    }
    if (slider.valueAsNumber >= Number(slider.max)) {
      slider.value = slider.min;
      update();
    }
    timer = setInterval(advance, delay);
    button.textContent = "Pause";
    button.setAttribute("aria-label", `Pause ${slider.labels[0].textContent}`);
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) pause();
  });
  for (const range of figure.querySelectorAll('input[type="range"]')) {
    bindNumericEntry(range, byId(`${range.id}-value`), byId(`${range.id}-warning`), pause);
  }
  pause();
}

function mountAnatomy() {
  const figure = byId("anatomy");
  const time = byId("shift-time");
  const strength = byId("shift-strength");
  let data;
  const { redraw, transition } = mountPlot(figure, "3d", (surface, view) => drawAnatomy(surface, data, palette, view));
  function update(refresh = redraw) {
    data = simulateShiftAnatomy({
      t: time.valueAsNumber * strength.valueAsNumber,
      mode: selectedPreset(figure),
    });
    output(time, time.valueAsNumber.toFixed(2));
    output(strength, strength.valueAsNumber.toFixed(2));
    metric("mean-shift", data.stats.meanShiftDistance.toFixed(2));
    metric("rotation", `${data.stats.rotationDegrees.toFixed(1)}\u00b0`);
    metric("label-flip", percent(data.stats.labelFlipRate));
    refresh();
  }
  bindPresets(figure, () => update(transition));
  bindPlayback(figure, time, update, 40);
  strength.addEventListener("input", () => update());
  update();
}

function mountTemporal() {
  const figure = byId("temporal");
  const time = byId("time-slice");
  const switchStep = byId("switch-step");
  const simulations = new Map();
  let data;

  let snapshot;
  const { redraw, transition } = mountPlot(figure, "3d", (surface, view) => drawTemporal(surface, snapshot, palette, view));

  function updateSlice(refresh = redraw) {
    const slice = data.slices[time.valueAsNumber - 1];
    output(time, slice.step);
    metric("slice-error", percent(data.sliceErrors[slice.step - 1].error));
    snapshot = { ...data, slice };
    refresh();
  }

  function updateModel(refresh = redraw) {
    const pattern = selectedPreset(figure);
    const split = figure.querySelector("[name=split]:checked").value;
    const step = switchStep.valueAsNumber;
    switchStep.closest(".range-control").hidden = pattern !== "abrupt";
    output(switchStep, step);
    const key = `${pattern}/${split}/${pattern === "abrupt" ? step : ""}`;
    if (!simulations.has(key)) {
      const model = simulateTemporalDrift({ pattern, split, switchStep: step });
      const slices = model.slices.map(slice => {
        const dx = 8 * Math.cos(slice.angle);
        const dy = 8 * Math.sin(slice.angle);
        return {
          ...slice,
          boundary: [{ x: -dx, y: -dy }, { x: dx, y: dy }],
          points: slice.points.map(point => ({
            ...point,
            misclassified: Number(model.predictProbability(point.x, point.y) >= 0.5) !== point.label,
          })),
        };
      });
      simulations.set(key, {
        bounds: model.bounds,
        probability: probabilityGrid(model.predictProbability, model.bounds),
        slices,
        sliceErrors: model.sliceErrors,
        series: model.sliceErrors.map(({ step, error }) => error === null ? null : { x: step, y: error }),
        validation: model.errors.validation,
        test: model.errors.test,
        chronological: split === "chronological",
      });
    }
    data = simulations.get(key);
    metric("validation-error", percent(data.validation));
    metric("test-error", percent(data.test));
    byId("split-note").textContent = data.chronological
      ? "Slice error uses future test points (slices 7\u201312)."
      : "The random split has no separate validation set.";
    updateSlice(refresh);
  }

  bindPresets(figure, () => updateModel(transition));
  bindPlayback(figure, time, updateSlice, 600);
  switchStep.addEventListener("input", () => updateModel());
  for (const radio of figure.querySelectorAll("[name=split]")) radio.addEventListener("change", () => updateModel(transition));
  updateModel();
}

function mountMitigation() {
  const figure = byId("mitigation");
  const slider = byId("deployment-slice");
  const lambdaSlider = byId("lambda");
  const choices = [...figure.querySelectorAll("input[type=checkbox]")];
  let inspected = "normalized";
  let stream;
  let snapshot;
  let simulationKey;
  const { redraw, transition, setMode } = mountPlot(figure, "2d",
    (surface, view) => drawMitigation(surface, snapshot, palette, view));

  const cards = choices.map(choice => {
    const method = choice.value;
    const value = byId(`${method}-error`);
    const card = value.parentElement;
    const title = card.querySelector("dt");
    title.id = `${value.id}-title`;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "model-inspection-button";
    button.setAttribute("aria-labelledby", `${title.id} ${value.id}`);
    button.addEventListener("click", () => {
      inspected = method;
      choice.checked = true;
      update();
      setMode("2d");
    });
    card.append(button);
    return { method, value, button };
  });

  function update(refresh = redraw) {
    const preset = selectedPreset(figure);
    const lambda = lambdaSlider.valueAsNumber;
    const key = `${preset}:${lambda}`;
    if (key !== simulationKey) {
      stream = simulateMitigation({ preset, lambda });
      simulationKey = key;
    }

    const time = slider.valueAsNumber;
    const slice = stream.slices[time];
    const visible = choices.filter(choice => choice.checked).map(choice => choice.value);
    output(slider, time);
    output(lambdaSlider, lambda.toFixed(2));
    metric("effective-window-value", slice.effectiveWindow.toFixed(1));
    for (const { method, value, button } of cards) {
      const { error } = slice.models[method];
      value.textContent = percent(error);
      value.nextElementSibling.value = error;
      button.setAttribute("aria-pressed", String(method === inspected && visible.includes(method)));
    }
    snapshot = { stream, slice, visible, inspected: visible.includes(inspected) ? inspected : null };
    refresh();
  }

  bindPresets(figure, () => {
    inspected = selectedPreset(figure) === "scale" ? "normalized" : "online";
    update(transition);
  });
  bindPlayback(figure, slider, update, 340);
  lambdaSlider.addEventListener("input", () => update());
  for (const choice of choices) choice.addEventListener("change", () => update());
  update();
}

mountAnatomy();
mountTemporal();
mountMitigation();

for (const equation of document.querySelectorAll("[data-tex]")) {
  window.katex?.render(equation.dataset.tex, equation, {
    displayMode: equation.classList.contains("math-expression"),
    throwOnError: false,
  });
}

const jumpBar = document.querySelector(".part-nav");
const sidebar = document.querySelector(".part-sidebar");
const progress = sidebar.querySelector("progress");
const partLinks = document.querySelectorAll(".part-nav a, .part-sidebar > ul a");
const headings = [...document.querySelectorAll(".essay-part h2")];
const stickyOffset = () => 24 + (getComputedStyle(jumpBar).position === "sticky" ? jumpBar.offsetHeight : 0);
let destination;
let framePending = false;

function updateNavigation() {
  framePending = false;
  const { scrollTop, scrollHeight, clientHeight } = document.scrollingElement;
  const scrollRange = scrollHeight - clientHeight;
  const nearBottom = scrollTop > 0 && scrollRange - scrollTop <= 24;
  const offset = stickyOffset();
  const passedHeading = headings.findLastIndex(heading =>
    heading.getBoundingClientRect().top <= offset + 12
  );
  const active = nearBottom ? headings.at(-1) : headings[Math.max(0, passedHeading)];
  setActivePart(destination ?? `#${active.closest(".essay-part").id}`);

  const showSidebar = jumpBar.getBoundingClientRect().bottom <= 0;
  sidebar.classList.toggle("is-visible", showSidebar);
  sidebar.inert = getComputedStyle(sidebar).position === "fixed" && !showSidebar;
  progress.value = scrollRange > 0 ? scrollTop / scrollRange : 0;
}

function setActivePart(activeHash) {
  for (const link of partLinks) {
    if (link.hash === activeHash) {
      link.setAttribute("aria-current", "location");
    } else {
      link.removeAttribute("aria-current");
    }
  }
}

function scheduleNavigationUpdate() {
  if (framePending) return;
  framePending = true;
  requestAnimationFrame(updateNavigation);
}

let destinationTimer;
function releaseDestination() {
  clearTimeout(destinationTimer);
  if (!destination) return;
  destination = undefined;
  scheduleNavigationUpdate();
}

for (const link of partLinks) {
  link.addEventListener("click", event => {
    if (!isPlainClick(event)) return;
    const section = byId(link.hash.slice(1));
    if (!section) return;
    event.preventDefault();
    if (location.hash !== link.hash) history.pushState(null, "", link.hash);
    destination = link.hash;
    setActivePart(destination);
    const heading = section.querySelector("h2");
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
    scrollToPosition(heading.getBoundingClientRect().top + window.scrollY - stickyOffset());
    clearTimeout(destinationTimer);
    destinationTimer = setTimeout(releaseDestination, 1200);
  });
}

document.addEventListener("scrollend", releaseDestination);
window.addEventListener("popstate", releaseDestination);
for (const button of document.querySelectorAll(".floating-top, .part-sidebar .back-to-top")) {
  button.addEventListener("click", releaseDestination);
}
window.addEventListener("scroll", scheduleNavigationUpdate, { passive: true });
window.addEventListener("resize", scheduleNavigationUpdate);
new ResizeObserver(scheduleNavigationUpdate).observe(document.querySelector(".essay"));
updateNavigation();
