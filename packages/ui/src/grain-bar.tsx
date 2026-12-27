import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "./components.js";
import { BAR_ASPECT, brightGrains, layGrains, type Grain } from "./grains.js";

/**
 * - `live`: grains move a little.
 * - `still`: nothing moves (FROZEN, or nothing accepted yet).
 * - `dimmed`: the slip is out of date; every grain loses light.
 */
export type BarMood = "live" | "still" | "dimmed";

const SETTLE_MS = 900;
const FRAME_MS = 1000 / 30;

/** Reads one of the six-digit hex colours of styles.css as red, green, blue. */
function cssColour(name: string): readonly [number, number, number] {
  const hex = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const at = (i: number) => parseInt(hex.slice(i, i + 2), 16) || 0;
  return [at(1), at(3), at(5)];
}

const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)");

/**
 * QORA's picture: one gold bar drawn from grains, showing real data. For public and investor
 * pages only. The exact figures must be written beside it; the picture alone is never the
 * source. It is drawn after the page is readable, and never moves with reduced motion on.
 */
export function GrainBar({
  reserve,
  supply,
  mood,
  label,
}: {
  reserve: bigint;
  supply: bigint;
  mood: BarMood;
  label: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [total, setTotal] = useState(20000);
  const [stopped, setStopped] = useState(false);
  const [calm, setCalm] = useState(() => reducedMotion().matches);
  const bright = brightGrains(reserve, supply, total);
  /** Bright grains on screen now; moves towards `bright` when the chain's figure changes. */
  const shown = useRef<number>();
  const settled = useRef(false);
  const grains = useMemo(() => ({ total, list: undefined as Grain[] | undefined }), [total]);

  useEffect(() => {
    const q = reducedMotion();
    const on = () => setCalm(q.matches);
    q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, []);

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    let frame = 0;
    let last = 0;
    let begun = 0;
    let visible = true;
    let picture: ImageData | undefined;
    const from = shown.current ?? bright; // the first picture is already the true share
    const settle = !settled.current && !calm;
    const moving = mood === "live" && !calm && !stopped;
    const colours = {
      bright: cssColour("--q-gold-bright"),
      gold: cssColour("--q-gold"),
      dim: cssColour("--q-gold-dim"),
    };

    const draw = (now: number) => {
      begun ||= now;
      const t = calm ? 1 : Math.min((now - begun) / SETTLE_MS, 1);
      const eased = 1 - (1 - t) ** 3;
      const lit = Math.round(from + (bright - from) * eased);
      const list = (grains.list ??= layGrains(grains.total));
      const ratio = Math.min(devicePixelRatio || 1, 2);
      const width = el.clientWidth;
      if (el.width !== Math.round(width * ratio)) {
        el.width = Math.round(width * ratio);
        el.height = Math.round(width * BAR_ASPECT * ratio);
      }
      // Pixels, not shapes: tens of thousands of grains cost a few milliseconds this way.
      const w = el.width;
      const h = el.height;
      if (!w || !h) return true; // not laid out yet
      if (picture?.width !== w || picture.height !== h) picture = ctx.createImageData(w, h);
      const px = picture.data;
      px.fill(0);
      const size = Math.max(1.25, width / 470) * ratio;
      const strength = mood === "dimmed" ? 0.4 : 1;
      const seconds = moving ? now / 1000 : 0;
      const spread = settle ? (1 - eased) * 0.05 : 0;
      list.forEach((g, i) => {
        const wave = Math.sin(seconds * (0.5 + g.phase) + g.phase * 40);
        const light = g.light * (0.86 + 0.14 * wave);
        const isBright = i < lit;
        const [r, gr, bl] = !isBright ? colours.dim : light > 0.8 ? colours.bright : colours.gold;
        const alpha = 255 * strength * (isBright ? 0.1 + 0.9 * light : 0.3 + 0.7 * light);
        const x = (g.x + (g.phase - 0.5) * spread) * w + (moving ? wave * 0.5 * ratio : 0);
        const y = (g.y + (((g.phase * 7) % 1) - 0.5) * spread) * w;
        // A square grain between pixels lights each pixel by the part it covers.
        for (let yy = Math.max(0, Math.floor(y)); yy < Math.min(h, y + size); yy++) {
          const down = Math.min(yy + 1, y + size) - Math.max(yy, y);
          for (let xx = Math.max(0, Math.floor(x)); xx < Math.min(w, x + size); xx++) {
            const across = Math.min(xx + 1, x + size) - Math.max(xx, x);
            const k = (yy * w + xx) * 4;
            px[k] = r;
            px[k + 1] = gr;
            px[k + 2] = bl;
            px[k + 3] = px[k + 3]! + alpha * across * down;
          }
        }
      });
      ctx.putImageData(picture, 0, 0);
      shown.current = lit;
      if (t === 1) settled.current = true;
      return t < 1;
    };

    const loop = (now: number) => {
      frame = 0;
      let more = true;
      if (now - last >= FRAME_MS) {
        last = now;
        more = draw(now) || moving;
      }
      if (more && visible) frame = requestAnimationFrame(loop);
    };
    let ready = false;
    const wake = () => {
      if (ready && !frame && visible) frame = requestAnimationFrame(loop);
    };

    // The words come first: laying the grains waits until the browser has nothing better to do.
    const begin = () => {
      ready = true;
      wake();
    };
    const hasIdle = typeof window.requestIdleCallback === "function"; // Safari has none
    const idle = hasIdle ? requestIdleCallback(begin, { timeout: 600 }) : setTimeout(begin, 50);
    const resize = new ResizeObserver(() => {
      setTotal(el.clientWidth < 520 ? 9000 : 20000);
      wake();
    });
    resize.observe(el);
    const seen = new IntersectionObserver(([e]) => {
      visible = e?.isIntersecting ?? true;
      wake();
    });
    seen.observe(el);
    return () => {
      if (typeof idle === "number" && hasIdle) cancelIdleCallback(idle);
      else clearTimeout(idle);
      cancelAnimationFrame(frame);
      resize.disconnect();
      seen.disconnect();
    };
  }, [bright, calm, grains, mood, stopped]);

  return (
    <div className="q-bar">
      <canvas ref={canvas} role="img" aria-label={label} data-bright={bright} data-total={total} />
      {mood === "live" && !calm && (
        <Button kind="text" className="q-bar-stop" onClick={() => setStopped(!stopped)}>
          {stopped ? "Let the grains move" : "Stop the movement"}
        </Button>
      )}
    </div>
  );
}
