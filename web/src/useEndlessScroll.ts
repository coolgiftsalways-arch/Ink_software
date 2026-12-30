import { useEffect, type RefObject } from "react";

/* Moves a horizontal picture strip on by itself, and never stops. The strip must hold its
   pictures twice, so it can wrap without a visible jump. A finger on the strip pauses it;
   it carries on from where the finger left it. Visitors who ask for reduced motion see it stay still. */
const SPEED = 0.04; // pixels per millisecond, about 40 pixels a second

export function useEndlessScroll(list: RefObject<HTMLElement | null>, count: number) {
  useEffect(() => {
    const el = list.current;
    if (!el || count < 2 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return undefined;

    // Snapping would fight the slow movement, so it is switched off while the strip moves.
    const snap = el.style.scrollSnapType;
    el.style.scrollSnapType = "none";

    let paused = false;
    let frame = 0;
    let position = el.scrollLeft;
    let last = 0;

    const step = (time: number) => {
      const elapsed = last ? time - last : 16;
      last = time;
      if (!paused) {
        const half = el.scrollWidth / 2;
        position += elapsed * SPEED;
        if (half > 0 && position >= half) position -= half;
        el.scrollLeft = position;
      }
      frame = requestAnimationFrame(step);
    };
    const pause = () => {
      paused = true;
    };
    const resume = () => {
      position = el.scrollLeft; // carry on from wherever the finger left the strip
      paused = false;
    };

    el.addEventListener("touchstart", pause, { passive: true });
    el.addEventListener("touchend", resume);
    el.addEventListener("touchcancel", resume);
    frame = requestAnimationFrame(step);

    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener("touchstart", pause);
      el.removeEventListener("touchend", resume);
      el.removeEventListener("touchcancel", resume);
      el.style.scrollSnapType = snap;
    };
  }, [list, count]);
}
