import { useEffect, useRef, type RefObject } from "react";

const SPEED = 0.05; // Pixels in a millisecond, the same on every screen
const REST_MS = 1800; // After a touch, until a swipe has come to rest

/* Moves a strip of photos on by itself, without an end. The strip holds its
   photos twice, so that it can jump back unseen. It moves only while it is on
   the screen, and waits while a finger, the mouse or the keyboard is on it.
   Whoever asks for less motion sees it stand still. With a count of 0 it never
   moves. Gives back what the arrow buttons do. */
export function useEndlessScroll(list: RefObject<HTMLElement | null>, count: number) {
  const hold = useRef<() => void>(undefined);

  useEffect(() => {
    const strip = list.current;
    if (!strip || count < 2 || matchMedia("(prefers-reduced-motion: reduce)").matches) return undefined;
    let isHeld = false;
    let isVisible = false;
    let frame = 0;
    let last = 0;
    let half = 0;
    let moved = 0; // Safari rounds scrollLeft, so the exact place is kept here
    let waiting: ReturnType<typeof setTimeout>;
    const step = (now: number) => {
      moved += Math.min(now - last, 50) * SPEED;
      last = now;
      if (moved >= half) moved -= half;
      strip.scrollLeft = moved;
      frame = requestAnimationFrame(step);
    };
    const update = () => {
      cancelAnimationFrame(frame);
      const isMoving = !isHeld && isVisible;
      strip.style.scrollSnapType = isMoving ? "none" : ""; // Snapping would fight it
      if (!isMoving) return;
      half = (strip.children[count] as HTMLElement).offsetLeft - (strip.children[0] as HTMLElement).offsetLeft;
      moved = strip.scrollLeft;
      last = performance.now();
      frame = requestAnimationFrame(step);
    };
    const pause = () => {
      clearTimeout(waiting);
      isHeld = true;
      update();
    };
    const resume = () => {
      clearTimeout(waiting);
      waiting = setTimeout(() => {
        isHeld = false;
        update();
      }, REST_MS);
    };
    hold.current = () => {
      pause();
      if (strip.scrollLeft < strip.clientWidth / 2) strip.scrollLeft += half; // Room to go back
      resume();
    };
    const observer = new IntersectionObserver(([entry]) => {
      isVisible = entry!.isIntersecting;
      update();
    });
    observer.observe(strip);
    const stop = ["touchstart", "pointerenter", "focusin"];
    const go = ["touchend", "touchcancel", "pointerleave", "focusout"];
    for (const name of stop) strip.addEventListener(name, pause, { passive: true });
    for (const name of go) strip.addEventListener(name, resume);
    return () => {
      clearTimeout(waiting);
      cancelAnimationFrame(frame);
      observer.disconnect();
      hold.current = undefined;
      strip.style.scrollSnapType = "";
      for (const name of stop) strip.removeEventListener(name, pause);
      for (const name of go) strip.removeEventListener(name, resume);
    };
  }, [list, count]);

  return (left: number) => {
    hold.current?.();
    list.current?.scrollBy({ left, behavior: "smooth" });
  };
}
