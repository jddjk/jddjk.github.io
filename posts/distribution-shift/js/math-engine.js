export function sampleGaussian(mean, { min = -5, max = 5, steps = 160 } = {}) {
  return Array.from({ length: steps + 1 }, (_, index) => {
    const x = min + (max - min) * index / steps;
    const distance = x - mean;
    const y = Math.exp(-0.5 * distance * distance) / Math.sqrt(2 * Math.PI);
    return { x, y };
  });
}
