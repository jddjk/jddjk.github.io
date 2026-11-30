export function prepareCanvas(canvas, { width, height }, ratio) {
  if (width <= 0 || height <= 0) return null;
  const pixelWidth = Math.max(1, Math.round(width * ratio));
  const pixelHeight = Math.max(1, Math.round(height * ratio));
  if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
  if (canvas.height !== pixelHeight) canvas.height = pixelHeight;

  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.setTransform(pixelWidth / width, 0, 0, pixelHeight / height, 0, 0);
  ctx.clearRect(0, 0, width, height);
  return { ctx, width, height };
}

function panels({ width, height }, double = false) {
  const topHeight = double ? Math.round(height * 0.59) : height;
  return [
    { left: 45, top: 26, right: width - 18, bottom: topHeight - 30 },
    { left: 45, top: topHeight + 27, right: width - 18, bottom: height - 30 },
  ];
}

function plot(ctx, box, bounds, palette, { square = false, xTicks, yTicks, heading, xLabel, formatY = String }, draw) {
  const { left, top, right, bottom } = box;
  const { xMin, xMax, yMin, yMax } = bounds;
  const sx = (right - left) / (xMax - xMin);
  const sy = (bottom - top) / (yMax - yMin);
  const scaleX = square ? Math.min(sx, sy) : sx;
  const scaleY = square ? Math.min(sx, sy) : sy;
  const x = value => (left + right) / 2 + (value - (xMin + xMax) / 2) * scaleX;
  const y = value => (top + bottom) / 2 - (value - (yMin + yMax) / 2) * scaleY;
  const frame = { left: x(xMin), top: y(yMax), right: x(xMax), bottom: y(yMin) };

  ctx.save();
  ctx.beginPath();
  ctx.rect(frame.left, frame.top, frame.right - frame.left, frame.bottom - frame.top);
  ctx.clip();
  draw({ x, y, frame });
  ctx.restore();
  ctx.strokeStyle = palette.gray;
  ctx.lineWidth = 1;
  ctx.strokeRect(frame.left, frame.top, frame.right - frame.left, frame.bottom - frame.top);

  ctx.fillStyle = palette.gray;
  ctx.font = '11px "JetBrains Mono", monospace';
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  for (const value of xTicks) {
    ctx.fillRect(x(value) - 0.5, frame.bottom, 1, 4);
    ctx.fillText(value, x(value), frame.bottom + 6);
  }
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  for (const value of yTicks) {
    ctx.fillRect(frame.left - 4, y(value) - 0.5, 4, 1);
    ctx.fillText(formatY(value), frame.left - 7, y(value));
  }
  ctx.fillText(xLabel, right, bottom + 23);

  ctx.textBaseline = "bottom";
  ctx.textAlign = "left";
  ctx.font = "600 12px Inter, system-ui, sans-serif";
  ctx.fillStyle = palette.ink;
  ctx.fillText(heading, frame.left, top - 7);
}

function grid(ctx, { x, y, frame }, xTicks, yTicks, palette) {
  ctx.beginPath();
  for (const tick of xTicks) {
    ctx.moveTo(x(tick), frame.top);
    ctx.lineTo(x(tick), frame.bottom);
  }
  for (const tick of yTicks) {
    ctx.moveTo(frame.left, y(tick));
    ctx.lineTo(frame.right, y(tick));
  }
  ctx.lineWidth = 1;
  ctx.strokeStyle = palette.border;
  ctx.stroke();
}

function line(ctx, points, view, color, { width = 1.6, dash = [], alpha = 1 } = {}) {
  ctx.save();
  ctx.beginPath();
  let started = false;
  for (const point of points) {
    if (point === null) {
      started = false;
      continue;
    }
    if (started) ctx.lineTo(view.x(point.x), view.y(point.y));
    else ctx.moveTo(view.x(point.x), view.y(point.y));
    started = true;
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineJoin = "round";
  ctx.globalAlpha = alpha;
  ctx.setLineDash(dash);
  ctx.stroke();
  ctx.restore();
}

function dot(ctx, view, point, color, radius, { alpha = 1, ring = false } = {}) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  ctx.arc(view.x(point.x), view.y(point.y), radius, 0, 2 * Math.PI);
  if (ring) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.stroke();
  } else {
    ctx.fillStyle = color;
    ctx.fill();
  }
  ctx.restore();
}

function scatter(ctx, box, bounds, palette, heading, draw) {
  const xTicks = bounds.xMax > 5 ? [-4, -2, 0, 2, 4, 6, 8] : [-4, -2, 0, 2, 4];
  const yTicks = [-4, -2, 0, 2, 4];
  plot(ctx, box, bounds, palette, { square: true, xTicks, yTicks, heading, xLabel: "x₁" }, view => {
    draw(view, () => grid(ctx, view, xTicks, yTicks, palette));
    ctx.fillStyle = palette.gray;
    ctx.font = '11px "JetBrains Mono", monospace';
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText("x₂", view.frame.left + 5, view.frame.top + 4);
  });
}

export function drawAnatomy(surface, data, palette) {
  const { ctx } = surface;
  const [box] = panels(surface);
  scatter(ctx, box, data.bounds, palette, "Feature space", (view, drawGrid) => {
    drawGrid();
    const baseline = { dash: [5, 4], alpha: 0.48 };
    for (const ellipse of data.initial.ellipses) line(ctx, ellipse, view, palette.gray, baseline);
    line(ctx, data.initial.boundary, view, palette.gray, baseline);
    for (const point of data.current.points) {
      dot(ctx, view, point, palette.classes[point.label], 2.5, { alpha: 0.72 });
    }
    for (const ellipse of data.current.ellipses) line(ctx, ellipse, view, palette.green, { alpha: 0.9 });
    line(ctx, data.current.boundary, view, palette.ink);
  });
}

// Cache the raster and interpolated 50% contour by probability grid identity.
const probabilityLayers = new WeakMap();

function probabilityLayer(probability, palette) {
  if (probabilityLayers.has(probability)) return probabilityLayers.get(probability);
  const { x, y, columns, rows, probabilities } = probability;
  const image = document.createElement("canvas");
  image.width = columns;
  image.height = rows;
  const ctx = image.getContext("2d");
  const segments = [];

  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < columns; col += 1) {
      const index = row * columns + col;
      const p = probabilities[index];
      ctx.fillStyle = palette.classes[Number(p >= 0.5)];
      ctx.globalAlpha = Math.abs(p - 0.5) * 0.38;
      ctx.fillRect(col, rows - 1 - row, 1, 1);
      if (col === columns - 1 || row === rows - 1) continue;
      const a = { x: x[col], y: y[row], p };
      const b = { x: x[col + 1], y: y[row], p: probabilities[index + 1] };
      const c = { x: x[col + 1], y: y[row + 1], p: probabilities[index + columns + 1] };
      const d = { x: x[col], y: y[row + 1], p: probabilities[index + columns] };
      for (const triangle of [[a, b, c], [a, c, d]]) {
        const crossings = triangle.flatMap((point, i) => {
          const next = triangle[(i + 1) % 3];
          if ((point.p >= 0.5) === (next.p >= 0.5)) return [];
          const fraction = (0.5 - point.p) / (next.p - point.p);
          return [{ x: point.x + fraction * (next.x - point.x), y: point.y + fraction * (next.y - point.y) }];
        });
        if (crossings.length === 2) segments.push(...crossings, null);
      }
    }
  }
  const layer = { image, segments };
  probabilityLayers.set(probability, layer);
  return layer;
}

const percentTick = value => `${Math.round(value * 100)}%`;

export function drawTemporal(surface, data, palette) {
  const { ctx } = surface;
  const [snapshot, chart] = panels(surface, true);
  const { bounds, probability, slice, series, validation, chronological } = data;
  scatter(ctx, snapshot, bounds, palette, `Slice ${slice.step} · MLP probability`, (view, drawGrid) => {
    const { image, segments } = probabilityLayer(probability, palette);
    const dx = (probability.x[1] - probability.x[0]) / 2;
    const dy = (probability.y[1] - probability.y[0]) / 2;
    const left = view.x(bounds.xMin - dx);
    const top = view.y(bounds.yMax + dy);
    ctx.drawImage(image, left, top, view.x(bounds.xMax + dx) - left, view.y(bounds.yMin - dy) - top);
    drawGrid();
    line(ctx, segments, view, palette.ink, { width: 2 });
    line(ctx, slice.boundary, view, palette.gray, { dash: [5, 4], width: 2 });
    for (const point of slice.points) {
      dot(ctx, view, point, palette.classes[point.label], 3);
      if (point.misclassified) dot(ctx, view, point, palette.ink, 5, { ring: true, alpha: 0.65 });
    }
  });
  const xTicks = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  const yTicks = [0, 0.25, 0.5, 0.75, 1];
  plot(ctx, chart, { xMin: 0.5, xMax: 12.5, yMin: -0.04, yMax: 1.04 }, palette, {
    xTicks, yTicks, heading: "Held-out error by slice", xLabel: "Slice", formatY: percentTick,
  }, view => {
    if (chronological) {
      const split = view.x(6.5);
      const { left, right, top, bottom } = view.frame;
      ctx.fillStyle = palette.panel;
      ctx.fillRect(left, top, split - left, bottom - top);
      ctx.globalAlpha = 0.08;
      ctx.fillStyle = palette.green;
      ctx.fillRect(split, top, right - split, bottom - top);
      ctx.globalAlpha = 1;
      ctx.font = "11px Inter, system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillStyle = palette.gray;
      ctx.fillText("Train / validation", (left + split) / 2, top + 5);
      ctx.fillText("Future test", (split + right) / 2, top + 5);
    }
    grid(ctx, view, xTicks, yTicks, palette);
    if (validation !== null) {
      line(ctx, [{ x: 0.5, y: validation }, { x: 12.5, y: validation }], view, palette.gray, { dash: [5, 4] });
    }
    line(ctx, [{ x: slice.step, y: 0 }, { x: slice.step, y: 1 }], view, palette.green, { dash: [3, 3] });
    line(ctx, series, view, palette.green, { width: 2 });
    for (const point of series) {
      if (point) dot(ctx, view, point, palette.green, point.x === slice.step ? 4 : 2.5);
    }
  });
}

export function drawMitigation(surface, data, palette) {
  const { ctx } = surface;
  const [snapshot, chart] = panels(surface, true);
  const { bounds, training, target, boundaries, curve, lambda } = data;
  scatter(ctx, snapshot, bounds, palette, "Historical and target samples", (view, drawGrid) => {
    drawGrid();
    for (const point of target) {
      dot(ctx, view, point, palette.classes[point.label], 2.4, { alpha: 0.42 });
    }
    for (const point of training) {
      dot(ctx, view, point, palette.classes[point.label], point.radius, { ring: true, alpha: point.opacity });
    }
    const styles = {
      static: [palette.ink, [5, 4]],
      importanceWeighted: [palette.purple, [2, 3]],
      timeWeighted: [palette.green, []],
    };
    for (const [method, boundary] of boundaries) {
      const [color, dash] = styles[method];
      line(ctx, boundary, view, color, { dash, width: 2 });
    }
  });

  const yStep = Math.max(0.05, Math.ceil(Math.max(...curve.map(point => point.brierError)) / 0.2) * 0.05);
  const yTicks = [0, yStep, 2 * yStep, 3 * yStep, 4 * yStep];
  const xTicks = [0.55, 0.7, 0.85, 1];
  plot(ctx, chart, { xMin: 0.54, xMax: 1.01, yMin: -yStep * 0.12, yMax: 4.2 * yStep }, palette, {
    xTicks, yTicks, heading: "Time-weighted Brier decomposition", xLabel: "λ", formatY: percentTick,
  }, view => {
    grid(ctx, view, xTicks, yTicks, palette);
    const components = [
      ["brierError", palette.ink, []],
      ["biasSquared", palette.classes[0], [5, 3]],
      ["variance", palette.purple, []],
    ];
    for (const [key, color, dash] of components) {
      line(ctx, curve.map(point => ({ x: point.lambda, y: point[key] })), view, color, { dash, width: 2 });
    }
    line(ctx, [{ x: lambda, y: 0 }, { x: lambda, y: 4 * yStep }], view, palette.green, { dash: [4, 3] });
  });
}
