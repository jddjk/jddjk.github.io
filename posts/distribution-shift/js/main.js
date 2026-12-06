import { probabilityGrid, simulateMitigation, simulateShiftAnatomy, simulateTemporalDrift } from "./math-engine.js";
import { drawAnatomy, drawMitigation, drawTemporal, prepareCanvas } from "./renderer.js";

const styles = getComputedStyle(document.documentElement);
const color = token => styles.getPropertyValue(token).trim();
const palette = {
  classes: [color("--viz-blue"), color("--viz-vermillion")],
  green: color("--viz-bluish-green"),
  purple: color("--viz-reddish-purple"),
  ink: color("--ink"),
  gray: color("--secondary"),
  border: color("--border"),
  panel: color("--panel"),
};

const byId = id => document.getElementById(id);
const metric = (id, value) => { byId(id).textContent = value; };
const output = (input, value) => { byId(`${input.id}-value`).value = value; };
const percent = value => value === null ? "—" : `${(100 * value).toFixed(1)}%`;

function selectedPreset(figure) {
  return figure.querySelector("[data-preset][aria-pressed=true]").dataset.preset;
}

function bindPresets(figure, update) {
  for (const button of figure.querySelectorAll("[data-preset]")) {
    button.addEventListener("click", () => {
      if (button.getAttribute("aria-pressed") === "true") return;
      figure.querySelector("[data-preset][aria-pressed=true]").setAttribute("aria-pressed", "false");
      button.setAttribute("aria-pressed", "true");
      update();
    });
  }
}

function mountPlot(figure, draw) {
  const canvas = figure.querySelector("canvas");
  let pending = false;
  function redraw() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      const surface = prepareCanvas(canvas, canvas.getBoundingClientRect(), window.devicePixelRatio || 1);
      if (surface) draw(surface);
    });
  }
  new ResizeObserver(redraw).observe(canvas);
  function watchPixelRatio() {
    const query = matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
    query.addEventListener("change", () => {
      redraw();
      watchPixelRatio();
    }, { once: true });
  }
  watchPixelRatio();
  document.fonts?.ready.then(redraw);
  redraw();
  return redraw;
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
  pause();
}

function mountAnatomy() {
  const figure = byId("anatomy");
  const time = byId("shift-time");
  const strength = byId("shift-strength");
  const redraw = mountPlot(figure, surface => {
    const data = simulateShiftAnatomy({
      t: time.valueAsNumber * strength.valueAsNumber,
      mode: selectedPreset(figure),
    });
    output(time, time.valueAsNumber.toFixed(2));
    output(strength, strength.valueAsNumber.toFixed(2));
    metric("mean-shift", data.stats.meanShiftDistance.toFixed(2));
    metric("rotation", `${data.stats.rotationDegrees.toFixed(1)}°`);
    metric("label-flip", percent(data.stats.labelFlipRate));
    drawAnatomy(surface, data, palette);
  });
  bindPresets(figure, redraw);
  bindPlayback(figure, time, redraw, 40);
  strength.addEventListener("input", redraw);
}

function mountTemporal() {
  const figure = byId("temporal");
  const time = byId("time-slice");
  const switchStep = byId("switch-step");
  const simulations = new Map();
  let data;

  const redraw = mountPlot(figure, surface => {
    const slice = data.slices[time.valueAsNumber - 1];
    output(time, slice.step);
    metric("slice-error", percent(data.sliceErrors[slice.step - 1].error));
    drawTemporal(surface, { ...data, slice }, palette);
  });

  function updateModel() {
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
      ? "Slice error uses future test points (slices 7–12)."
      : "The random split has no separate validation set.";
    redraw();
  }

  bindPresets(figure, updateModel);
  bindPlayback(figure, time, redraw, 600);
  switchStep.addEventListener("input", updateModel);
  for (const radio of figure.querySelectorAll("[name=split]")) radio.addEventListener("change", updateModel);
  updateModel();
}

function linearBoundary([wx, wy, bias], { xMin, xMax, yMin, yMax }) {
  if (Math.hypot(wx, wy) < 1e-10) return [];
  if (Math.abs(wy) >= Math.abs(wx)) {
    return [xMin, xMax].map(x => ({ x, y: -(wx * x + bias) / wy }));
  }
  return [yMin, yMax].map(y => ({ x: -(wy * y + bias) / wx, y }));
}

function mountMitigation() {
  const figure = byId("mitigation");
  const lambdaSlider = byId("lambda");
  const choices = [...figure.querySelectorAll("input[type=checkbox]")];
  const sweeps = new Map();
  let data;
  let modelPreset;
  let modelLambda;

  const redraw = mountPlot(figure, surface => {
    const preset = selectedPreset(figure);
    const lambda = lambdaSlider.valueAsNumber;
    if (!sweeps.has(preset)) {
      data = simulateMitigation({ preset, lambda });
      sweeps.set(preset, data.curve);
      modelPreset = preset;
      modelLambda = lambda;
    } else if (preset !== modelPreset || lambda !== modelLambda) {
      data = simulateMitigation({ preset, lambda, sweep: false });
      modelPreset = preset;
      modelLambda = lambda;
    }

    const visible = new Set(choices.filter(choice => choice.checked).map(choice => choice.value));
    const boundaries = [...visible].map(method => [
      method, linearBoundary(data.models[method].coefficients, data.bounds),
    ]);
    const recency = data.trainingPoints.map(point => lambda ** point.age);
    const training = data.trainingPoints.map((point, i) => ({
      ...point,
      radius: visible.has("importanceWeighted")
        ? Math.min(4, Math.max(1.4, 2.3 * data.importanceWeights[i] ** 0.2))
        : 2.3,
      opacity: visible.has("timeWeighted") ? 0.08 + 0.65 * recency[i] / lambda : 0.64,
    }));
    const sliceWeights = Array.from({ length: 12 }, (_, i) => lambda ** i);
    const effectiveWindow = sliceWeights.reduce((sum, weight) => sum + weight, 0) ** 2
      / sliceWeights.reduce((sum, weight) => sum + weight ** 2, 0);

    output(lambdaSlider, lambda.toFixed(2));
    metric("effective-window", `${effectiveWindow.toFixed(1)} slices`);
    metric("static-error", percent(data.models.static.error));
    metric("importance-error", percent(data.models.importanceWeighted.error));
    metric("time-error", percent(data.models.timeWeighted.error));
    metric("importance-ess", data.effectiveSampleSize.toFixed(1));
    drawMitigation(surface, {
      bounds: data.bounds, training, target: data.targetPoints, boundaries, curve: sweeps.get(preset), lambda,
    }, palette);
  });
  bindPresets(figure, redraw);
  lambdaSlider.addEventListener("input", redraw);
  for (const choice of choices) choice.addEventListener("change", redraw);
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
const partLinks = document.querySelectorAll(".part-nav a, .part-sidebar li a");
const headings = [...document.querySelectorAll(".essay-part h2")];
const readingLine = 140;
let framePending = false;

function updateNavigation() {
  framePending = false;
  const { scrollTop, scrollHeight, clientHeight } = document.scrollingElement;
  const scrollRange = scrollHeight - clientHeight;
  const nearBottom = scrollTop > 0 && scrollRange - scrollTop <= 24;
  const passedHeading = headings.findLastIndex(heading =>
    heading.getBoundingClientRect().top <= readingLine
  );
  const active = nearBottom ? headings.at(-1) : headings[Math.max(0, passedHeading)];
  const activeHash = `#${active.closest(".essay-part").id}`;

  for (const link of partLinks) {
    if (link.hash === activeHash) {
      link.setAttribute("aria-current", "location");
    } else {
      link.removeAttribute("aria-current");
    }
  }

  const showSidebar = jumpBar.getBoundingClientRect().bottom <= 0;
  sidebar.classList.toggle("is-visible", showSidebar);
  sidebar.inert = !showSidebar;
  progress.value = scrollRange > 0 ? scrollTop / scrollRange : 0;
}

function scheduleNavigationUpdate() {
  if (framePending) return;
  framePending = true;
  requestAnimationFrame(updateNavigation);
}

window.addEventListener("scroll", scheduleNavigationUpdate, { passive: true });
window.addEventListener("resize", scheduleNavigationUpdate);
new ResizeObserver(scheduleNavigationUpdate).observe(document.querySelector(".essay"));
updateNavigation();
