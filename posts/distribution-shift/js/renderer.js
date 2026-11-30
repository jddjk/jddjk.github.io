export function drawCurve(canvas, points, bounds, colors) {
  const { width, height } = canvas.getBoundingClientRect();
  if (width <= 0 || height <= 0) return;

  const ratio = window.devicePixelRatio || 1;
  const pixelWidth = Math.max(1, Math.round(width * ratio));
  const pixelHeight = Math.max(1, Math.round(height * ratio));
  if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
  if (canvas.height !== pixelHeight) canvas.height = pixelHeight;

  const context = canvas.getContext("2d");
  if (!context) return;
  context.setTransform(pixelWidth / width, 0, 0, pixelHeight / height, 0, 0);
  context.clearRect(0, 0, width, height);

  const padding = 12;
  const baseline = height - padding;
  const xPosition = x => padding + (x - bounds.min) / (bounds.max - bounds.min)
    * (width - 2 * padding);
  const yPosition = y => baseline - y / bounds.top * (height - 2 * padding);

  context.beginPath();
  context.moveTo(padding, baseline);
  context.lineTo(width - padding, baseline);
  context.strokeStyle = colors.axis;
  context.lineWidth = 1;
  context.stroke();

  context.beginPath();
  context.moveTo(xPosition(points[0].x), yPosition(points[0].y));
  for (const { x, y } of points.slice(1)) {
    context.lineTo(xPosition(x), yPosition(y));
  }
  context.strokeStyle = colors.curve;
  context.lineWidth = 2.5;
  context.lineJoin = "round";
  context.stroke();
}
