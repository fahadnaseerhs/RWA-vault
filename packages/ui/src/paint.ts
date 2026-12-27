export type Rgb = readonly [number, number, number];

/** Reads one of the six-digit hex colours of styles.css as red, green, blue. */
export function cssColour(name: string): Rgb {
  const hex = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const at = (i: number) => parseInt(hex.slice(i, i + 2), 16) || 0;
  return [at(1), at(3), at(5)];
}

/** One square grain. Between pixels, it lights each pixel by the part it covers. */
export function paintGrain(
  { data: px, width: w, height: h }: ImageData,
  x: number,
  y: number,
  size: number,
  [r, g, b]: Rgb,
  alpha: number,
) {
  for (let yy = Math.max(0, Math.floor(y)); yy < Math.min(h, y + size); yy++) {
    const down = Math.min(yy + 1, y + size) - Math.max(yy, y);
    for (let xx = Math.max(0, Math.floor(x)); xx < Math.min(w, x + size); xx++) {
      const across = Math.min(xx + 1, x + size) - Math.max(xx, x);
      const k = (yy * w + xx) * 4;
      px[k] = r;
      px[k + 1] = g;
      px[k + 2] = b;
      px[k + 3] = px[k + 3]! + alpha * across * down;
    }
  }
}
