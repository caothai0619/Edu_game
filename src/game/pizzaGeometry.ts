export interface SliceAngleSpec {
  index: number;
  total: number;
  startDeg: number;
  endDeg: number;
  sweepDeg: number;
  midDeg: number;
  startRad: number;
  endRad: number;
  midRad: number;
}

/**
 * Computes exact geometric angles for slice `index` of a pizza divided into `total` equal parts.
 * Every slice strictly occupies `360 / total` degrees regardless of how many other slices are taken.
 * Index 0 starts at 12 o'clock (-90 deg) and sweeps clockwise.
 */
export function computeSliceAngles(index: number, total: number): SliceAngleSpec {
  const safeTotal = Math.max(1, Math.round(total));
  const safeIndex = ((Math.round(index) % safeTotal) + safeTotal) % safeTotal;
  const sweepDeg = 360 / safeTotal;
  const startDeg = safeIndex * sweepDeg;
  const endDeg = (safeIndex + 1) * sweepDeg;
  const midDeg = startDeg + sweepDeg / 2;

  const toRad = (deg: number) => ((deg - 90) * Math.PI) / 180;

  return {
    index: safeIndex,
    total: safeTotal,
    startDeg,
    endDeg,
    sweepDeg,
    midDeg,
    startRad: toRad(startDeg),
    endRad: toRad(endDeg),
    midRad: toRad(midDeg),
  };
}

export function polarPoint(cx: number, cy: number, r: number, angleRad: number) {
  return {
    x: cx + r * Math.cos(angleRad),
    y: cy + r * Math.sin(angleRad),
  };
}

/**
 * Generates an exact SVG pie-wedge path for slice `index` out of `total` equal slices.
 * Always sweeps clockwise from `i * (360 / N)` to `(i + 1) * (360 / N)`.
 */
export function buildSliceSvgPath(
  cx: number,
  cy: number,
  r: number,
  index: number,
  total: number
): string {
  if (total <= 1) {
    return `M ${cx} ${cy - r} A ${r} ${r} 0 1 1 ${cx - 0.01} ${cy - r} Z`;
  }
  const spec = computeSliceAngles(index, total);
  const p0 = polarPoint(cx, cy, r, spec.startRad);
  const p1 = polarPoint(cx, cy, r, spec.endRad);
  const largeArcFlag = spec.sweepDeg > 180 ? 1 : 0;
  return `M ${cx} ${cy} L ${p0.x.toFixed(3)} ${p0.y.toFixed(3)} A ${r} ${r} 0 ${largeArcFlag} 1 ${p1.x.toFixed(3)} ${p1.y.toFixed(3)} Z`;
}
