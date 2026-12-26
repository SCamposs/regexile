import { useLayoutEffect, useRef, useState } from "react";
import brand from "../../src/brand.json";
import { duration, goldenCut } from "./golden-cut";

const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)");

// One clock for the whole document. Data loading never awaits the artwork.
export function Opening({ ready }: { ready: boolean }) {
  const [finished, setFinished] = useState(() => reduced().matches);
  const ref = useRef<HTMLCanvasElement>(null);

  useLayoutEffect(() => {
    const canvas = ref.current;
    const layer = canvas?.parentElement;
    const target = layer?.parentElement?.querySelector("picture");
    if (!canvas || !layer || !target) return;

    const motion = reduced();
    const controller = new AbortController();
    const { signal } = controller;
    let frame = 0;
    function stop() {
      cancelAnimationFrame(frame);
      controller.abort();
    }
    function finish() {
      if (signal.aborted) return;
      stop();
      setFinished(true);
    }
    // Never trap a click or keyboard focus behind the decorative layer.
    for (const event of ["pointerdown", "keydown", "wheel", "focusin", "error"]) {
      window.addEventListener(event, finish, { capture: true, passive: true, signal });
    }
    motion.addEventListener("change", finish, { signal });

    const start = async () => {
      const ctx = canvas.getContext("2d");
      if (!ctx || motion.matches) return finish();
      const response = await fetch("./" + brand.lockup.file, { signal });
      if (!response.ok) return finish();
      const draw = goldenCut(ctx, await response.text());
      if (signal.aborted) return;

      let startTime: number | undefined;
      let dockTime: number | undefined;
      const tick = (now: number) => {
        if (signal.aborted) return;
        startTime ??= now;
        const elapsed = now - startTime;
        const ready = canvas.dataset.ready === "true";
        // For a warm start, continue the same cut inside the header as
        // soon as the workspace appears. No minimum splash duration.
        if (ready) dockTime ??= elapsed;
        if (elapsed >= duration || !canvas.getClientRects().length) return finish();
        const progress =
          dockTime === undefined
            ? 0
            : dockTime === 0
              ? 1
              : Math.min(1, (elapsed - dockTime) / Math.min(180, duration - dockTime));
        const dock = progress * progress * (3 - 2 * progress);
        // The backdrop and the mark must move on the same frame even when
        // the local read completes midway through the reveal.
        if (ready) layer.style.setProperty("--shade", String(1 - dock * dock));
        const { innerWidth: w, innerHeight: h, devicePixelRatio: ratio } = window;
        const box = target.getBoundingClientRect();
        if (ready && box.width < 40) return finish();
        const scale = Math.min(w / (w < 675 ? 617 : 975), h / (w < 675 ? 409 : 350));
        const k = scale + (box.width / brand.lockup.width - scale) * dock;
        const x = w / 2 + (box.left + box.width / 2 - w / 2) * dock;
        const y = h / 2 + (box.top + box.height / 2 - h / 2) * dock;

        // Only draw the bounds of the artwork, including the light streak.
        const bounds = dock === 1 ? k : scale;
        const width = Math.ceil(580 * bounds * ratio);
        const height = Math.ceil(320 * bounds * ratio);
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
          canvas.style.width = width / ratio + "px";
          canvas.style.height = height / ratio + "px";
        }
        canvas.style.left = x + "px";
        canvas.style.top = y + "px";
        ctx.resetTransform();
        ctx.clearRect(0, 0, width, height);
        ctx.setTransform(k * ratio, 0, 0, k * ratio, width / 2, height / 2);
        draw(elapsed);
        frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    };
    void start().catch(finish);
    return stop;
  }, []);

  return finished ? null : (
    <div aria-hidden="true" className="opening-layer">
      <canvas className="opening" data-ready={ready} ref={ref} />
    </div>
  );
}
