import { sampleGaussian } from "./math-engine.js";
import { drawCurve } from "./renderer.js";

const canvas = document.querySelector("#density-plot");
const slider = document.querySelector("#mean");
const readout = document.querySelector("#mean-value");
const styles = getComputedStyle(canvas);
const colors = {
  axis: styles.getPropertyValue("--secondary").trim(),
  curve: styles.getPropertyValue("--viz-blue").trim(),
};
const bounds = { min: -5, max: 5, top: 0.45 };

function render() {
  const mean = Number(slider.value);
  readout.value = mean.toFixed(2);
  drawCurve(canvas, sampleGaussian(mean, bounds), bounds, colors);
}

function watchPixelRatio() {
  const query = matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
  query.addEventListener("change", () => {
    render();
    watchPixelRatio();
  }, { once: true });
}

slider.addEventListener("input", render);
new ResizeObserver(render).observe(canvas);
watchPixelRatio();
render();

const equation = document.querySelector("[data-tex]");
window.katex?.render(equation.dataset.tex, equation, { throwOnError: false });
