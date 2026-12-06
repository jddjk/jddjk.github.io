export function sampleGaussian(mean, { min = -5, max = 5, steps = 160 } = {}) {
  return Array.from({ length: steps + 1 }, (_, index) => {
    const x = min + (max - min) * index / steps;
    const distance = x - mean;
    const y = Math.exp(-0.5 * distance * distance) / Math.sqrt(2 * Math.PI);
    return { x, y };
  });
}

// All figures reuse the same latent draws when their controls change.
function randomSource(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return (state + 0.5) / 4294967296;
  };
}

function normalPair(random) {
  const radius = Math.sqrt(-2 * Math.log(random()));
  const angle = 2 * Math.PI * random();
  return [radius * Math.cos(angle), radius * Math.sin(angle)];
}

function gaussian(mean, scales, angle = 0) {
  return { mean, scales, angle };
}

function project({ mean: [mx, my], scales: [sx, sy], angle }, [u, v]) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return { x: mx + c * sx * u - s * sy * v, y: my + s * sx * u + c * sy * v };
}

function ellipse(distribution, radius) {
  return Array.from({ length: 65 }, (_, i) => {
    const angle = 2 * Math.PI * i / 64;
    return project(distribution, [radius * Math.cos(angle), radius * Math.sin(angle)]);
  });
}

function lineLabel({ x, y }, angle) {
  return Number(y * Math.cos(angle) - x * Math.sin(angle) >= 0);
}

function unitTime(t) {
  if (!Number.isFinite(t) || t < 0 || t > 1) throw new RangeError("t must be in [0, 1]");
  return t;
}

function checkChoice(value, choices) {
  if (!choices.includes(value)) throw new RangeError(`Expected one of ${choices.join(", ")}`);
}

const squareBounds = { xMin: -5, xMax: 5, yMin: -5, yMax: 5 };

// Use fixed baseline inputs to isolate changes in the conditional label rule.
export function simulateShiftAnatomy({ t = 1, mode = "both", seed = 101 } = {}) {
  unitTime(t);
  checkChoice(mode, ["covariate", "concept", "both"]);
  const shift = mode === "concept" ? 0 : t;
  const rotation = mode === "covariate" ? 0 : 120 * t;
  const angle = rotation * Math.PI / 180;
  const random = randomSource(seed);
  const draws = Array.from({ length: 200 }, () => normalPair(random));

  function snapshot(distribution, boundaryAngle) {
    const extent = 5 / Math.max(Math.abs(Math.cos(boundaryAngle)), Math.abs(Math.sin(boundaryAngle)));
    const boundary = [-extent, extent].map(distance => ({
      x: distance * Math.cos(boundaryAngle), y: distance * Math.sin(boundaryAngle),
    }));
    const points = draws.map((draw, id) => {
      const point = project(distribution, draw);
      return { ...point, id, label: lineLabel(point, boundaryAngle) };
    });
    return { distribution, points, boundary, ellipses: [1, 2].map(r => ellipse(distribution, r)) };
  }

  const initial = snapshot(gaussian([0, 0], [1.3, 0.8]), 0);
  const current = snapshot(
    gaussian([1.6 * shift, 0.95 * shift], [1.3 - 0.35 * shift, 0.8 + 0.35 * shift], 0.55 * shift),
    angle,
  );
  return {
    bounds: { ...squareBounds }, initial, current,
    stats: {
      meanShiftDistance: Math.hypot(...current.distribution.mean),
      rotationDegrees: rotation,
      labelFlipRate: initial.points.filter(point => lineLabel(point, angle) !== point.label).length / draws.length,
    },
  };
}

function sigmoid(score) {
  return 1 / (1 + Math.exp(-score));
}

// Flat row-major grid, with y increasing from the first row to the last.
export function probabilityGrid(predictProbability, {
  xMin = -5, xMax = 5, yMin = -5, yMax = 5, columns = 51, rows = 51,
} = {}) {
  if (!Number.isInteger(columns) || columns < 2 || !Number.isInteger(rows) || rows < 2) {
    throw new RangeError("Grid dimensions must be integers of at least 2");
  }
  const x = Array.from({ length: columns }, (_, i) => xMin + (xMax - xMin) * i / (columns - 1));
  const y = Array.from({ length: rows }, (_, i) => yMin + (yMax - yMin) * i / (rows - 1));
  return { x, y, columns, rows, probabilities: y.flatMap(py => x.map(px => predictProbability(px, py))) };
}

function fitMlp(points, seed) {
  const random = randomSource(seed);
  const hidden = Array.from({ length: 8 }, () => Array.from({ length: 3 }, () => random() - 0.5));
  const output = Array.from({ length: 8 }, () => random() - 0.5);
  let bias = 0;

  function activation(x, y, i) {
    const [wX, wY, b] = hidden[i];
    return Math.tanh(wX * x + wY * y + b);
  }

  function predictProbability(x, y) {
    return sigmoid(output.reduce((score, weight, i) => score + weight * activation(x, y, i), bias));
  }

  const values = Array(8).fill(0);
  const gradHidden = hidden.map(() => [0, 0, 0]);
  const gradOutput = Array(8).fill(0);
  const l2 = 0.004;
  const rate = 0.35;
  for (let epoch = 0; epoch < 450; epoch += 1) {
    let gradBias = 0;
    gradOutput.fill(0);
    for (const row of gradHidden) row.fill(0);
    for (const { x, y, label } of points) {
      let score = bias;
      for (let i = 0; i < 8; i += 1) {
        values[i] = activation(x, y, i);
        score += values[i] * output[i];
      }
      const error = sigmoid(score) - label;
      gradBias += error;
      for (let i = 0; i < 8; i += 1) {
        gradOutput[i] += error * values[i];
        const delta = error * output[i] * (1 - values[i] ** 2);
        gradHidden[i][0] += delta * x;
        gradHidden[i][1] += delta * y;
        gradHidden[i][2] += delta;
      }
    }
    bias -= rate * gradBias / points.length;
    for (let i = 0; i < 8; i += 1) {
      output[i] -= rate * (gradOutput[i] / points.length + l2 * output[i]);
      hidden[i][0] -= rate * (gradHidden[i][0] / points.length + l2 * hidden[i][0]);
      hidden[i][1] -= rate * (gradHidden[i][1] / points.length + l2 * hidden[i][1]);
      hidden[i][2] -= rate * gradHidden[i][2] / points.length;
    }
  }

  return { predictProbability };
}

function classificationError(points, predictProbability) {
  return points.reduce((errors, { x, y, label }) =>
    errors + Number(Number(predictProbability(x, y) >= 0.5) !== label), 0) / points.length;
}

function shuffledCopy(points, random) {
  const shuffled = [...points];
  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

// t scales the drift amplitude. switchStep is the first slice in the new
// regime (one-based). The recurring pattern follows A-B-A in four-slice blocks.
export function simulateTemporalDrift({
  t = 1, pattern = "gradual", switchStep = 7, split = "chronological", seed = 202,
} = {}) {
  unitTime(t);
  checkChoice(pattern, ["gradual", "abrupt", "recurring"]);
  checkChoice(split, ["chronological", "random"]);
  if (!Number.isInteger(switchStep) || switchStep < 2 || switchStep > 12) {
    throw new RangeError("switchStep must be an integer from 2 to 12");
  }
  const random = randomSource(seed);
  const distribution = gaussian([0, 0], [1.25, 1.05], 0.2);
  const slices = Array.from({ length: 12 }, (_, index) => {
    const step = index + 1;
    const fraction = index / 11;
    const regime = { gradual: fraction, abrupt: Number(step >= switchStep), recurring: Number(step >= 5 && step <= 8) };
    const angle = t * regime[pattern] * 0.85 * Math.PI;
    const points = Array.from({ length: 30 }, (_, i) => {
      const point = project(distribution, normalPair(random));
      return { ...point, id: index * 30 + i, step, label: lineLabel(point, angle) };
    });
    return { step, time: fraction, angle, points };
  });
  const points = slices.flatMap(slice => slice.points);
  const shuffled = split === "random" ? shuffledCopy(points, randomSource(seed ^ 0x819f)) : null;
  const partitions = shuffled
    ? { train: shuffled.slice(0, 180), validation: [], test: shuffled.slice(180) }
    : { train: points.slice(0, 150), validation: points.slice(150, 180), test: points.slice(180) };
  const { predictProbability } = fitMlp(partitions.train, seed ^ 0x245a);
  const testIds = new Set(partitions.test.map(point => point.id));
  const errors = {
    train: classificationError(partitions.train, predictProbability),
    validation: partitions.validation.length ? classificationError(partitions.validation, predictProbability) : null,
    test: classificationError(partitions.test, predictProbability),
  };
  return {
    bounds: { ...squareBounds }, slices, partitions, errors, predictProbability,
    sliceErrors: slices.map(({ step, points: slicePoints }) => {
      const heldOut = slicePoints.filter(point => testIds.has(point.id));
      return { step, count: heldOut.length, error: heldOut.length ? classificationError(heldOut, predictProbability) : null };
    }),
  };
}

// Solve the 3-by-3 positive-definite Newton system by Cholesky factorization.
function newtonStep([a, b, c, d, e, f], [g0, g1, g2]) {
  const l00 = Math.sqrt(a);
  const l10 = b / l00;
  const l20 = c / l00;
  const l11 = Math.sqrt(d - l10 * l10);
  const l21 = (e - l20 * l10) / l11;
  const l22 = Math.sqrt(f - l20 * l20 - l21 * l21);
  const z0 = g0 / l00;
  const z1 = (g1 - l10 * z0) / l11;
  const z2 = (g2 - l20 * z0 - l21 * z1) / l22;
  const step2 = z2 / l22;
  const step1 = (z1 - l21 * step2) / l11;
  return [(z0 - l10 * step1 - l20 * step2) / l00, step1, step2];
}

function fitLogistic(points, weights, initial = [0, 0, 0]) {
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  const normalized = weights.map(weight => weight / totalWeight);
  // A small intercept penalty also keeps Newton's system positive definite.
  const penalties = [0.015, 0.015, 0.001];
  const coefficients = [...initial];
  const score = (x, y) => coefficients[0] * x + coefficients[1] * y + coefficients[2];

  for (let iteration = 0; iteration < 25; iteration += 1) {
    const [rx, ry, rb] = penalties;
    let a = rx, b = 0, c = 0, d = ry, e = 0, f = rb;
    const gradient = coefficients.map((weight, i) => weight * penalties[i]);
    function objective() {
      let loss = coefficients.reduce((sum, weight, i) => sum + penalties[i] * weight ** 2 / 2, 0);
      for (let i = 0; i < points.length; i += 1) {
        const { x, y, label } = points[i];
        const margin = (1 - 2 * label) * score(x, y);
        loss += normalized[i] * (Math.max(0, margin) + Math.log1p(Math.exp(-Math.abs(margin))));
      }
      return loss;
    }

    for (let i = 0; i < points.length; i += 1) {
      const { x, y, label } = points[i];
      const probability = sigmoid(score(x, y));
      const residual = normalized[i] * (probability - label);
      const curvature = normalized[i] * probability * (1 - probability);
      gradient[0] += residual * x;
      gradient[1] += residual * y;
      gradient[2] += residual;
      a += curvature * x * x;
      b += curvature * x * y;
      c += curvature * x;
      d += curvature * y * y;
      e += curvature * y;
      f += curvature;
    }
    const step = newtonStep([a, b, c, d, e, f], gradient);
    if (Math.hypot(...step) < 1e-7) break;

    const previous = [...coefficients];
    const loss = objective();
    for (let scale = 1; scale >= 1 / 256; scale /= 2) {
      step.forEach((delta, i) => { coefficients[i] = previous[i] - scale * delta; });
      if (objective() <= loss) break;
      previous.forEach((value, i) => { coefficients[i] = value; });
    }
  }
  return coefficients;
}

function featureStats(points) {
  const mean = ["x", "y"].map(key => points.reduce((sum, point) => sum + point[key], 0) / points.length);
  const scales = ["x", "y"].map((key, i) => Math.sqrt(points.reduce(
    (sum, point) => sum + (point[key] - mean[i]) ** 2, 0) / points.length));
  return { mean, scales };
}

function standardize({ x, y }, { mean, scales }) {
  return { x: (x - mean[0]) / scales[0], y: (y - mean[1]) / scales[1] };
}

function rawBoundary([wx, wy, bias], { mean, scales }) {
  const x = wx / scales[0];
  const y = wy / scales[1];
  return [x, y, bias - x * mean[0] - y * mean[1]];
}

export function simulateMitigation({ preset = "scale", lambda = 0.75, seed = 303 } = {}) {
  checkChoice(preset, ["scale", "concept", "noisy"]);
  if (!Number.isFinite(lambda) || lambda < 0.4 || lambda > 0.99) {
    throw new RangeError("lambda must be in [0.40, 0.99]");
  }

  const random = randomSource(seed);
  const noisy = preset === "noisy";
  const slices = Array.from({ length: 21 }, (_, time) => {
    const progress = time / 20;
    const distribution = preset === "scale"
      ? gaussian([3 * progress, 6 * progress], [1 + 0.9 * progress, 1 + 0.45 * progress])
      : gaussian([0, 0], [1, 1]);
    const angle = preset === "concept" ? Math.PI * Math.max(0, time - 1) / 19 : 0;
    const normal = [-Math.sin(angle), Math.cos(angle), 0];
    const canonical = Array.from({ length: noisy && time > 0 ? 18 : 60 }, () => {
      const [x, y] = normalPair(random);
      return { x, y };
    });
    // Fix the clean slices' empirical marginal moments so only the selected shift moves them.
    const canonicalStats = featureStats(canonical);
    const points = canonical.map(sample => {
      const { x, y } = noisy ? sample : standardize(sample, canonicalStats);
      const label = Number(normal[0] * x + normal[1] * y >= 0);
      const flip = noisy && random() < 0.23;
      return { ...project(distribution, [x, y]), time, label: flip ? 1 - label : label };
    });
    return { time, points, trueBoundary: rawBoundary(normal, distribution) };
  });
  const initialStats = featureStats(slices[0].points);
  const trainingPoint = point => {
    const { x, y } = standardize(point, initialStats);
    return { x, y, label: point.label, time: point.time };
  };
  const history = slices[0].points.map(trainingPoint);
  const base = fitLogistic(history, history.map(() => 1));
  let online = base;

  for (const slice of slices.slice(1)) {
    const { time, points } = slice;
    const weights = Array.from({ length: time }, (_, age) => lambda ** age);
    if (time > 1) {
      online = fitLogistic(history, history.map(point => weights[time - 1 - point.time]), online);
    }
    const boundaries = {
      static: rawBoundary(base, initialStats),
      normalized: rawBoundary(base, featureStats(points)),
      online: rawBoundary(online, initialStats),
    };
    slice.models = Object.fromEntries(Object.entries(boundaries).map(([method, boundary]) => {
      const [wx, wy, bias] = boundary;
      const mistakes = points.map(({ x, y, label }) => Number(wx * x + wy * y + bias >= 0) !== label);
      return [method, { boundary, mistakes, error: mistakes.filter(Boolean).length / points.length }];
    }));
    slice.effectiveWindow = weights.reduce((sum, weight) => sum + weight, 0) ** 2
      / weights.reduce((sum, weight) => sum + weight ** 2, 0);
    history.push(...points.map(trainingPoint));
  }

  const points = slices.flatMap(slice => slice.points);
  const axisBounds = key => {
    const values = points.map(point => point[key]);
    return [Math.floor(Math.min(...values) - 0.5), Math.ceil(Math.max(...values) + 0.5)];
  };
  const [xMin, xMax] = axisBounds("x");
  const [yMin, yMax] = axisBounds("y");
  return { bounds: { xMin, xMax, yMin, yMax }, slices };
}
