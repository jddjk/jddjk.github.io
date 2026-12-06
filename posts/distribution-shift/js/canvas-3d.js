const steps = 24;

export function point3({ x, y }, z = 0) {
  return [x, y, z];
}

export function ground({ xMin, xMax, yMin, yMax }, z, stroke, divisions = 10) {
  const paths = [];
  for (let i = 0; i <= divisions; i += 1) {
    const x = xMin + (xMax - xMin) * i / divisions;
    const y = yMin + (yMax - yMin) * i / divisions;
    paths.push({ vertices: [[x, yMin, z], [x, yMax, z]], stroke });
    paths.push({ vertices: [[xMin, y, z], [xMax, y, z]], stroke });
  }
  return paths;
}

export function mesh({ xMin, xMax, yMin, yMax }, height, color) {
  const rows = Array.from({ length: steps + 1 }, (_, row) =>
    Array.from({ length: steps + 1 }, (_, col) => {
      const x = xMin + (xMax - xMin) * col / steps;
      const y = yMin + (yMax - yMin) * row / steps;
      return [x, y, height(x, y)];
    })
  );
  const faces = [];
  for (let row = 0; row < steps; row += 1) {
    for (let col = 0; col < steps; col += 1) {
      const a = rows[row][col];
      const b = rows[row][col + 1];
      const c = rows[row + 1][col + 1];
      const d = rows[row + 1][col];
      const dx = (b[2] + c[2] - a[2] - d[2]) / (2 * (b[0] - a[0]));
      const dy = (d[2] + c[2] - a[2] - b[2]) / (2 * (d[1] - a[1]));
      const light = (1 + 0.45 * dx - 0.55 * dy) / Math.hypot(dx, dy, 1);
      const fill = color((a[2] + b[2] + c[2] + d[2]) / 4, light);
      faces.push({ vertices: [a, b, c, d], fill, stroke: fill, width: 0.85 });
    }
  }
  return faces;
}

export function drawScene(ctx, box, { bounds, height, floor, objects, overlay = [] }, { yaw, pitch, zoom = 1 }) {
  const { xMin, xMax, yMin, yMax } = bounds;
  const width = xMax - xMin;
  const length = yMax - yMin;
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const spanX = Math.abs(c) * width + Math.abs(s) * length;
  const spanY = sp * (Math.abs(s) * width + Math.abs(c) * length) + cp * height;
  const scale = zoom * Math.min((box.right - box.left - 12) / spanX, (box.bottom - box.top - 12) / spanY);
  const centerX = (box.left + box.right) / 2;
  const centerY = (box.top + box.bottom) / 2;

  function project([px, py, pz]) {
    const x = px - (xMin + xMax) / 2;
    const y = py - (yMin + yMax) / 2;
    const z = pz - height / 2;
    const away = s * x + c * y;
    return {
      x: centerX + scale * (c * x - s * y),
      y: centerY - scale * (sp * away + cp * z),
      depth: -cp * away + sp * z,
    };
  }

  function paint(object, vertices) {
    const [first] = vertices;
    ctx.globalAlpha = object.alpha ?? 1;
    ctx.beginPath();
    if (object.radius) {
      ctx.arc(first.x, first.y, object.radius, 0, 2 * Math.PI);
    } else {
      ctx.moveTo(first.x, first.y);
      for (let i = 1; i < vertices.length; i += 1) ctx.lineTo(vertices[i].x, vertices[i].y);
      if (object.fill) ctx.closePath();
    }
    if (object.fill) {
      ctx.fillStyle = object.fill;
      ctx.fill();
    }
    if (object.stroke) {
      ctx.strokeStyle = object.stroke;
      ctx.lineWidth = object.width ?? 1;
      if (object.dash) ctx.setLineDash(object.dash);
      ctx.stroke();
      if (object.dash) ctx.setLineDash([]);
    }
  }

  ctx.save();
  ctx.beginPath();
  ctx.rect(box.left, box.top, box.right - box.left, box.bottom - box.top);
  ctx.clip();
  for (const object of floor) paint(object, object.vertices.map(project));
  const projected = objects.map(object => {
    const vertices = object.vertices.map(project);
    const depth = vertices.reduce((sum, vertex) => sum + vertex.depth, 0) / vertices.length;
    return { object, vertices, depth };
  });
  projected.sort((a, b) => a.depth - b.depth);
  for (const { object, vertices } of projected) paint(object, vertices);
  // Keep annotations legible even when terrain faces overlap them in projection.
  for (const object of overlay) paint(object, object.vertices.map(project));
  ctx.restore();
  return project;
}
