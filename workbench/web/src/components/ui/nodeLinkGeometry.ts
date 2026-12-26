interface Point {
  x: number;
  y: number;
}

export function nodeLinkCurve(from: Point, to: Point, maxBend = 42) {
  const bend = Math.sign(to.x - from.x) * Math.min(maxBend, Math.abs(to.x - from.x) / 2);
  return `M ${from.x} ${from.y} C ${from.x + bend} ${from.y} ${to.x - bend} ${to.y} ${to.x} ${to.y}`;
}
