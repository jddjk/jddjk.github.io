import { drawScene, ground, mesh, point3 } from "./canvas-3d.js";

export function prepareCanvas(canvas, { width, height }, ratio, background) {
  if (width <= 0 || height <= 0) return null;
  const pixelWidth = Math.max(1, Math.round(width * ratio));
  const pixelHeight = Math.max(1, Math.round(height * ratio));
  if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
  if (canvas.height !== pixelHeight) canvas.height = pixelHeight;

  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.setTransform(pixelWidth / width, 0, 0, pixelHeight / height, 0, 0);
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
  return { ctx, width, height };
}

function panels({ width, height }, double = false) {
  const topHeight = double ? Math.round(height * 0.59) : height;
  return [
    { left: 45, top: 26, right: width - 18, bottom: topHeight - 30 },
    { left: 45, top: topHeight + 27, right: width - 18, bottom: height - 30 },
  ];
}

function plot(ctx, box, bounds, palette, {
  xTicks, yTicks, heading, headingY, subtitle, subtitleWidth, xLabel, formatY = String,
}, draw) {
  const { left, top, right, bottom } = box;
  const { xMin, xMax, yMin, yMax } = bounds;
  const sx = (right - left) / (xMax - xMin);
  const sy = (bottom - top) / (yMax - yMin);
  const x = value => left + (value - xMin) * sx;
  const y = value => bottom - (value - yMin) * sy;
  const frame = { left: x(xMin), top: y(yMax), right: x(xMax), bottom: y(yMin) };

  ctx.save();
  ctx.beginPath();
  ctx.rect(frame.left, frame.top, frame.right - frame.left, frame.bottom - frame.top);
  ctx.clip();
  draw({ x, y, frame });
  ctx.restore();
  ctx.strokeStyle = palette.gray;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(frame.left, frame.top);
  ctx.lineTo(frame.left, frame.bottom);
  ctx.lineTo(frame.right, frame.bottom);
  ctx.stroke();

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
  ctx.fillText(heading, frame.left, headingY ?? top - (subtitle ? 23 : 7));
  if (subtitle) {
    ctx.font = "11px Inter, system-ui, sans-serif";
    ctx.fillStyle = palette.gray;
    ctx.fillText(subtitle, frame.left, top - 7, subtitleWidth);
  }
  return { x, y, frame };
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

function dot(ctx, view, point, color, radius, { alpha = 1, ring = false, halo = false } = {}) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  ctx.arc(view.x(point.x), view.y(point.y), radius, 0, 2 * Math.PI);
  if (halo) {
    ctx.globalAlpha = 1;
    ctx.strokeStyle = halo;
    ctx.lineWidth = ring ? 2.3 : 1.6;
    ctx.stroke();
    ctx.globalAlpha = alpha;
  }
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

function scatter(ctx, box, bounds, palette, heading, draw, ticks) {
  const xTicks = ticks?.x ?? (bounds.xMax > 5 ? [-4, -2, 0, 2, 4, 6, 8] : [-4, -2, 0, 2, 4]);
  const yTicks = ticks?.y ?? [-4, -2, 0, 2, 4];
  plot(ctx, box, bounds, palette, { xTicks, yTicks, heading, xLabel: "x\u2081" }, view => {
    draw(view, () => grid(ctx, view, xTicks, yTicks, palette));
    ctx.fillStyle = palette.gray;
    ctx.font = '11px "JetBrains Mono", monospace';
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText("x\u2082", view.frame.left + 5, view.frame.top + 4);
  });
}

// Raster and 3D scene colors are baked into their cached geometry.
const paletteCaches = new WeakMap();

function cachesFor(palette) {
  if (!paletteCaches.has(palette)) {
    paletteCaches.set(palette, {
      anatomy: new WeakMap(), temporal: new WeakMap(), probability: new WeakMap(),
    });
  }
  return paletteCaches.get(palette);
}

function heading3D(ctx, box, text, palette) {
  ctx.fillStyle = palette.ink;
  ctx.font = "600 12px Inter, system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "bottom";
  ctx.fillText(text, box.left, box.top - 7);
}

function terrainColor(low, high, fraction, light) {
  const mix = Math.max(0, Math.min(1, fraction));
  const shade = 0.93 + 0.12 * light;
  const rgb = low.map((value, i) => Math.min(255, Math.round((value + (high[i] - value) * mix) * shade)));
  return `rgb(${rgb.join(",")})`;
}

function densityHeight({ mean: [mx, my], scales: [sx, sy], angle }) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return (x, y) => {
    const u = (c * (x - mx) + s * (y - my)) / sx;
    const v = (-s * (x - mx) + c * (y - my)) / sy;
    return 20 * Math.exp(-0.5 * (u * u + v * v)) / (2 * Math.PI * sx * sy);
  };
}

function pointObject(point, z, palette, radius, alpha = 1) {
  return { vertices: [point3(point, z)], radius, alpha, fill: palette.classes[point.label], stroke: palette.halo };
}

function anatomyScene(data, palette) {
  const { bounds, initial, current } = data;
  const height = 3.55;
  const density = densityHeight(current.distribution);
  const hill = mesh(bounds, density, (z, light) =>
    terrainColor(palette.dark ? [30, 55, 61] : [225, 246, 239], [39, 158, 124], z / 3.2, light));
  const baseline = densityHeight(initial.distribution);
  const wire = initial.ellipses.flatMap(ellipse =>
    ellipse.filter((_, i) => i % 4 === 0 && i + 2 < ellipse.length).map((point, i) => ({
      vertices: [point, ellipse[i * 4 + 1], ellipse[i * 4 + 2]]
        .map(p => point3(p, baseline(p.x, p.y) + 0.035)),
      stroke: palette.gray, alpha: 0.55,
    }))
  );
  const [a, b] = current.boundary;
  const wall = Array.from({ length: 24 }, (_, i) => {
    const at = part => ({ x: a.x + (b.x - a.x) * part, y: a.y + (b.y - a.y) * part });
    const left = at(i / 24);
    const right = at((i + 1) / 24);
    return [0, 1, 2, 3, 4, 5].map(row => {
      const bottom = height * row / 6;
      const top = height * (row + 1) / 6;
      return {
        vertices: [point3(left, bottom), point3(right, bottom), point3(right, top), point3(left, top)],
        fill: palette.dark ? "rgba(135, 183, 224, .26)" : "rgba(94, 134, 169, .23)",
      };
    });
  }).flat();
  const edges = [0, height].map(z => ({
    vertices: current.boundary.map(p => point3(p, z)), stroke: palette.ink, alpha: 0.65,
  }));
  return {
    bounds, height, floor: ground(bounds, 0, palette.border),
    objects: [...hill, ...wire, ...wall, ...edges],
    overlay: current.points.map(point =>
      pointObject(point, density(point.x, point.y), palette, 2.45)),
  };
}

export function drawAnatomy(surface, data, palette, viewState) {
  const { ctx } = surface;
  const [box] = panels(surface);
  if (viewState.mode === "3d") {
    const anatomyScenes = cachesFor(palette).anatomy;
    if (!anatomyScenes.has(data)) anatomyScenes.set(data, anatomyScene(data, palette));
    heading3D(ctx, box, "Input density \u00b7 p\u209c(x)", palette);
    drawScene(ctx, box, anatomyScenes.get(data), viewState);
    return;
  }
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

function probabilityLayer(probability, palette) {
  const probabilityLayers = cachesFor(palette).probability;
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

function curveLabels(ctx, view, labels, gap = 14) {
  const bottom = view.frame.bottom - 6;
  const placed = labels.map(label => ({ ...label, end: view.y(label.point.y) }))
    .sort((a, b) => a.end - b.end);
  for (const [i, label] of placed.entries()) {
    label.y = Math.max(label.end, i ? placed[i - 1].y + gap : view.frame.top + 7);
  }
  for (let i = placed.length - 1; i >= 0; i -= 1) {
    const label = placed[i];
    label.y = Math.min(label.y, i === placed.length - 1 ? bottom : placed[i + 1].y - gap);
    ctx.beginPath();
    ctx.moveTo(view.x(label.point.x), label.end);
    ctx.lineTo(view.frame.right + 4, label.y);
    ctx.strokeStyle = label.color;
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.fillStyle = label.color;
    ctx.font = "600 11px Inter, system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(label.text, view.frame.right + 7, label.y);
  }
}

function probabilityAt({ x, y, columns, rows, probabilities }, px, py) {
  const col = Math.max(0, Math.min(columns - 1, (px - x[0]) / (x[1] - x[0])));
  const row = Math.max(0, Math.min(rows - 1, (py - y[0]) / (y[1] - y[0])));
  const i = Math.min(columns - 2, Math.floor(col));
  const j = Math.min(rows - 2, Math.floor(row));
  const k = j * columns + i;
  const lerp = (a, b, t) => a + (b - a) * t;
  return lerp(lerp(probabilities[k], probabilities[k + 1], col - i),
    lerp(probabilities[k + columns], probabilities[k + columns + 1], col - i), row - j);
}

const trueBoundaryDash = [5, 4];

function temporalScene({ bounds, probability, slice }, palette) {
  const temporalScenes = cachesFor(palette).temporal;
  if (!temporalScenes.has(probability)) {
    const height = 3.1;
    const at = (x, y) => height * probabilityAt(probability, x, y);
    const terrain = mesh(bounds, at, (z, light) =>
      terrainColor(palette.dark ? [37, 93, 140] : [75, 157, 206],
        palette.dark ? [156, 70, 41] : [222, 105, 57], z / height, light));
    const { segments } = probabilityLayer(probability, palette);
    const contour = [];
    for (let i = 0; i < segments.length; i += 3) {
      contour.push({
        vertices: [segments[i], segments[i + 1]].map(p => point3(p, height / 2 + 0.055)),
        stroke: palette.ink, width: 2,
      });
    }
    temporalScenes.set(probability, { height, at, terrain, contour, slices: new WeakMap() });
  }
  const base = temporalScenes.get(probability);
  if (!base.slices.has(slice)) {
    const boundary = clipBoundary(slice.boundary, bounds);
    const overlay = [...base.contour];
    if (boundary.length) {
      const [a, b] = boundary;
      const vertices = Array.from({ length: 25 }, (_, i) => {
        const x = a.x + (b.x - a.x) * i / 24;
        const y = a.y + (b.y - a.y) * i / 24;
        return [x, y, base.at(x, y) + 0.075];
      });
      overlay.push({ vertices, stroke: palette.halo, width: 3.5, dash: trueBoundaryDash });
      overlay.push({ vertices, stroke: palette.ink, width: 2, dash: trueBoundaryDash });
    }
    for (const point of slice.points) {
      const object = pointObject(point, base.at(point.x, point.y) + 0.10, palette, 2.8);
      overlay.push(object);
      if (point.misclassified) overlay.push({ vertices: object.vertices, radius: 5.2, stroke: palette.ink, width: 1.3 });
    }
    base.slices.set(slice, {
      bounds, height: base.height, floor: ground(bounds, 0, palette.border), objects: base.terrain, overlay,
    });
  }
  return base.slices.get(slice);
}

function clipBoundary(boundary, bounds) {
  if (boundary.length !== 2) return [];
  const [a, b] = boundary;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let start = 0;
  let end = 1;
  for (const [origin, delta, min, max] of [
    [a.x, dx, bounds.xMin, bounds.xMax], [a.y, dy, bounds.yMin, bounds.yMax],
  ]) {
    if (delta === 0) {
      if (origin < min || origin > max) return [];
      continue;
    }
    const u = (min - origin) / delta;
    const v = (max - origin) / delta;
    start = Math.max(start, Math.min(u, v));
    end = Math.min(end, Math.max(u, v));
  }
  return start > end ? [] : [start, end].map(t => ({ x: a.x + t * dx, y: a.y + t * dy }));
}

export function drawTemporal(surface, data, palette, viewState) {
  const { ctx } = surface;
  const [snapshot, chart] = panels(surface, true);
  const { bounds, probability, slice, series, validation, chronological } = data;
  const heading = `Slice ${slice.step} \u00b7 MLP probability`;
  if (viewState.mode === "3d") {
    heading3D(ctx, snapshot, heading, palette);
    const scene = temporalScene(data, palette);
    drawScene(ctx, snapshot, scene, viewState);
  } else scatter(ctx, snapshot, bounds, palette, heading, (view, drawGrid) => {
    const { image, segments } = probabilityLayer(probability, palette);
    const dx = (probability.x[1] - probability.x[0]) / 2;
    const dy = (probability.y[1] - probability.y[0]) / 2;
    const left = view.x(bounds.xMin - dx);
    const top = view.y(bounds.yMax + dy);
    ctx.drawImage(image, left, top, view.x(bounds.xMax + dx) - left, view.y(bounds.yMin - dy) - top);
    drawGrid();
    line(ctx, segments, view, palette.ink, { width: 2 });
    const boundary = clipBoundary(slice.boundary, bounds);
    line(ctx, boundary, view, palette.halo, { dash: trueBoundaryDash, width: 3.5 });
    line(ctx, boundary, view, palette.ink, { dash: trueBoundaryDash, width: 2 });
    for (const point of slice.points) {
      dot(ctx, view, point, palette.classes[point.label], 3);
      if (point.misclassified) dot(ctx, view, point, palette.ink, 5, { ring: true, alpha: 0.65 });
    }
  });
  const xTicks = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  const yTicks = [0, 0.25, 0.5, 0.75, 1];
  chart.right = surface.width - 71;
  const headingY = chart.top - 7;
  const headerY = chart.top + 1;
  if (chronological) chart.top += 24;
  const chartBounds = { xMin: 0.5, xMax: 12.5, yMin: -0.04, yMax: 1.04 };
  const view = plot(ctx, chart, chartBounds, palette, {
    xTicks, yTicks, heading: "Held-out error by slice", headingY, xLabel: "Slice", formatY: percentTick,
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
  if (chronological) {
    ctx.font = "11px Inter, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillStyle = palette.gray;
    ctx.fillText("Train / validation", view.x(3.5), headerY);
    ctx.fillText("Future test", view.x(9.5), headerY);
  }
  const last = series.findLast(Boolean);
  const labels = [
    { text: "Test error", point: last, color: palette.green },
  ];
  if (validation !== null) labels.push({ text: "Validation", point: { x: 12.5, y: validation }, color: palette.gray });
  curveLabels(ctx, view, labels);
}

function decisionRegions(ctx, view, bounds, [wx, wy, bias], colors) {
  const { xMin, xMax, yMin, yMax } = bounds;
  const corners = [[xMin, yMin], [xMax, yMin], [xMax, yMax], [xMin, yMax]]
    .map(([x, y]) => ({ x, y, score: wx * x + wy * y + bias }));
  ctx.save();
  ctx.globalAlpha = 0.12;
  for (const [label, color] of colors.entries()) {
    const vertices = [];
    for (const [i, a] of corners.entries()) {
      const b = corners[(i + 1) % corners.length];
      if (Number(a.score >= 0) === label) vertices.push(a);
      if ((a.score >= 0) !== (b.score >= 0)) {
        const t = a.score / (a.score - b.score);
        vertices.push({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) });
      }
    }
    ctx.beginPath();
    for (const [i, point] of vertices.entries()) {
      if (i === 0) ctx.moveTo(view.x(point.x), view.y(point.y));
      else ctx.lineTo(view.x(point.x), view.y(point.y));
    }
    ctx.fillStyle = color;
    ctx.fill();
  }
  ctx.restore();
}

function classOneArrow(ctx, view, bounds, segment, [wx, wy], fraction, color, halo) {
  if (segment.length < 2) return;
  const [a, b] = segment;
  const { frame } = view;
  const gx = wx * (bounds.xMax - bounds.xMin) / (frame.right - frame.left);
  const gy = -wy * (bounds.yMax - bounds.yMin) / (frame.bottom - frame.top);
  const magnitude = Math.hypot(gx, gy);
  const nx = gx / magnitude;
  const ny = gy / magnitude;
  const x = view.x(a.x + fraction * (b.x - a.x));
  const y = view.y(a.y + fraction * (b.y - a.y));
  const tipX = x + 10 * nx;
  const tipY = y + 10 * ny;
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(tipX, tipY);
  ctx.moveTo(tipX - 4 * nx + 3 * ny, tipY - 4 * ny - 3 * nx);
  ctx.lineTo(tipX, tipY);
  ctx.lineTo(tipX - 4 * nx - 3 * ny, tipY - 4 * ny + 3 * nx);
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = halo;
  ctx.stroke();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = color;
  ctx.stroke();
  ctx.restore();
}

function boundarySegment([wx, wy, bias], bounds) {
  const { xMin, xMax, yMin, yMax } = bounds;
  if (Math.hypot(wx, wy) < 1e-10) return [];
  const segment = Math.abs(wy) >= Math.abs(wx)
    ? [xMin, xMax].map(x => ({ x, y: -(wx * x + bias) / wy }))
    : [yMin, yMax].map(y => ({ x: -(wy * y + bias) / wx, y }));
  return clipBoundary(segment, bounds);
}

function drawDeploymentStack(ctx, box, { stream, slice, visible }, styles, palette, viewState) {
  const { bounds, slices } = stream;
  const height = (bounds.yMax - bounds.yMin) * 0.6;
  const altitude = time => height * time / 20;
  const objects = [];
  for (const past of slices.slice(0, slice.time + 1)) {
    const current = past === slice;
    const z = altitude(past.time);
    for (const [i, point] of past.points.entries()) {
      if (current || i % 4 === 0) {
        objects.push(pointObject(point, z, palette, current ? 3 : 1.8, current ? 0.95 : 0.36));
      }
    }
    if (current || past.time % 5 === 0) {
      objects.push(...ground(bounds, z, palette.gray, 1)
        .map(path => ({ ...path, alpha: current ? 0.35 : 0.14 })));
    }
  }
  const entries = [
    [slice.trueBoundary, palette.gray, trueBoundaryDash],
    ...visible.map(method => [slice.models[method].boundary, styles[method].color, styles[method].dash]),
  ];
  for (const [boundary, stroke, dash] of entries) {
    const vertices = boundarySegment(boundary, bounds).map(point => point3(point, altitude(slice.time)));
    if (vertices.length) objects.push({ vertices, stroke, dash, width: 2 });
  }
  heading3D(ctx, box, `Burn-in through slice ${slice.time}`, palette);
  drawScene(ctx, box, { bounds, height, floor: [], objects }, viewState);
}

function deploymentTicks(min, max) {
  const ticks = [];
  for (let tick = Math.ceil(min / 2) * 2; tick <= max; tick += 2) ticks.push(tick);
  return ticks;
}

export function drawMitigation(surface, data, palette, viewState) {
  const { ctx } = surface;
  const [snapshot, chart] = panels(surface, true);
  const { stream, slice, visible, inspected } = data;
  const { bounds, slices } = stream;
  const styles = {
    static: { text: "Static", color: palette.ink, dash: [], width: 2.6, tick: 0.27 },
    normalized: { text: "Normalized", color: palette.purple, dash: [5, 4], width: 2, tick: 0.48 },
    online: { text: "Online", color: palette.green, dash: [9, 3], width: 1.8, tick: 0.71 },
  };

  if (viewState.mode === "3d") {
    drawDeploymentStack(ctx, snapshot, data, styles, palette, viewState);
  } else scatter(ctx, snapshot, bounds, palette, `Deployment slice ${slice.time} / 20`, (view, drawGrid) => {
    const model = slice.models[inspected];
    if (model) decisionRegions(ctx, view, bounds, model.boundary, palette.classes);
    drawGrid();

    if (visible.includes("online")) {
      for (let age = 3; age >= 1; age -= 1) {
        const past = slices[slice.time - age]?.models?.online;
        if (past) line(ctx, boundarySegment(past.boundary, bounds), view, palette.green,
          { width: 1.6, alpha: 0.36 - age * 0.075 });
      }
    }
    const truth = boundarySegment(slice.trueBoundary, bounds);
    line(ctx, truth, view, palette.gray, { dash: trueBoundaryDash, width: 3.5 });
    for (const method of visible) {
      const { boundary } = slice.models[method];
      const { color, dash, width, tick } = styles[method];
      const segment = boundarySegment(boundary, bounds);
      line(ctx, segment, view, color, { dash, width });
      classOneArrow(ctx, view, bounds, segment, boundary, tick, color, palette.halo);
    }
    for (const [i, point] of slice.points.entries()) {
      dot(ctx, view, point, palette.classes[point.label], 3, { halo: palette.halo });
      if (model?.mistakes[i]) dot(ctx, view, point, palette.ink, 5, { ring: true });
    }
  }, { x: deploymentTicks(bounds.xMin, bounds.xMax), y: deploymentTicks(bounds.yMin, bounds.yMax) });

  const xTicks = [1, 5, 10, 15, 20];
  const peak = Math.max(...slices.slice(1).flatMap(step => Object.values(step.models).map(model => model.error)));
  const yMax = Math.max(0.5, Math.ceil(peak * 4) / 4);
  const yTicks = Array.from({ length: yMax * 4 + 1 }, (_, i) => i / 4);
  chart.right = surface.width - 76;
  const view = plot(ctx, chart, { xMin: 0.6, xMax: 20.4, yMin: -0.04, yMax: yMax + 0.04 }, palette, {
    xTicks, yTicks, heading: "Error over time (slices 1\u201320)", xLabel: "Time slice", formatY: percentTick,
  }, view => {
    grid(ctx, view, xTicks, yTicks, palette);
    line(ctx, [{ x: slice.time, y: -0.04 }, { x: slice.time, y: yMax + 0.04 }],
      view, palette.gray, { dash: [3, 3] });
    for (const method of visible) {
      const { color, dash, width } = styles[method];
      line(ctx, slices.slice(1).map(step => ({ x: step.time, y: step.models[method].error })),
        view, color, { dash, width });
    }
    for (const method of visible) {
      dot(ctx, view, { x: slice.time, y: slice.models[method].error }, styles[method].color, 3, { halo: palette.halo });
    }
  });
  curveLabels(ctx, view, visible.map(method => ({
    ...styles[method], point: { x: 20, y: slices[20].models[method].error },
  })));
}
