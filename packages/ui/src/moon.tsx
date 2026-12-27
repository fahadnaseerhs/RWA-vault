import { useEffect, useRef } from "react";
import { layMoon } from "./grains.js";
import { cssColour, paintGrain } from "./paint.js";

/** Moonlight's mark: a crescent in a 24 by 24 square. */
const CRESCENT = "M15.5 2.6A10 10 0 1 0 21.4 15 8.2 8.2 0 0 1 15.5 2.6Z";

/** The mark beside the name. The name says it in words, so screen readers skip it. */
export function MoonMark() {
  return (
    <svg className="q-moon-mark" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d={CRESCENT} />
    </svg>
  );
}

/** Puts the mark in the browser tab. Call once, in the app's entry file, after the styles. */
export function showTabIcon() {
  const [r, g, b] = cssColour("--q-silver-bright");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="rgb(${r},${g},${b})" d="${CRESCENT}"/></svg>`;
  let link = document.head.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (!link) {
    link = document.createElement("link");
    link.rel = "icon";
    document.head.append(link);
  }
  link.href = `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/**
 * The large moon beside the heading, drawn from the same grains as the bar. It never moves and
 * carries no information. For public and investor pages only.
 */
export function GrainMoon() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    const draw = () => {
      const ratio = Math.min(devicePixelRatio || 1, 2);
      const w = Math.round(el.clientWidth * ratio);
      if (!w || el.width === w) return;
      el.width = el.height = w;
      const picture = ctx.createImageData(w, w);
      const size = 1.3 * ratio;
      const bright = cssColour("--q-silver-bright");
      const silver = cssColour("--q-silver");
      for (const g of layMoon(Math.round(el.clientWidth ** 2 / 2.2))) {
        const at = (v: number) => size + v * (w - 3 * size);
        paintGrain(picture, at(g.x), at(g.y), size, g.light > 0.6 ? bright : silver, 255 * g.light);
      }
      ctx.putImageData(picture, 0, 0);
    };
    const resize = new ResizeObserver(draw);
    resize.observe(el);
    return () => resize.disconnect();
  }, []);
  return <canvas ref={canvas} className="q-moon" aria-hidden="true" />;
}
