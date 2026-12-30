import { useEffect, useRef, type RefObject } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import type Lenis from "lenis";

gsap.registerPlugin(ScrollTrigger, SplitText);

/* A phone or tablet: a finger, no mouse. */
export const isTouch = () => matchMedia("(hover: none) and (pointer: coarse)").matches;

/* The mouse wheel gets a smooth, weighted scroll; GSAP keeps time with it. A
   finger already has that from the phone itself, and anything that listens to
   it only makes the page late. So on phones this isn't even loaded. */
export function smoothWheel() {
  let scroll: Lenis | undefined;
  let isStopped = false;
  const tick = (time: number) => scroll?.raf(time * 1000);
  if (!isTouch()) {
    void import("lenis").then(({ default: Smooth }) => {
      if (isStopped) return;
      // An open photo keeps the page still.
      scroll = new Smooth({ duration: 1.1, allowNestedScroll: true, prevent: () => Boolean(document.querySelector("dialog[open]")) });
      scroll.on("scroll", ScrollTrigger.update);
      gsap.ticker.add(tick);
      gsap.ticker.lagSmoothing(0);
    }).catch(() => {}); // The page scrolls without it too
  }
  return {
    to(target: HTMLElement | number, duration = 1.2) {
      if (scroll) return scroll.scrollTo(target, { duration });
      const top = typeof target === "number" ? target : target.getBoundingClientRect().top + window.scrollY;
      const isCalm = matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.scrollTo({ top, behavior: isCalm ? "auto" : "smooth" });
    },
    stop() {
      isStopped = true;
      if (!scroll) return;
      gsap.ticker.remove(tick);
      gsap.ticker.lagSmoothing(500, 33);
      scroll.destroy();
      scroll = undefined;
    },
  };
}

/* Smooth scrolling and GSAP for the home page of a theme. `play` makes the
   animations inside `root`; they are taken away again with the page. While it
   runs, `root` has data-motion. Without it (somebody asked for less motion, or
   the script has not started) the page must be complete and readable. */
export function useMotion(root: RefObject<HTMLElement | null>, play: (page: HTMLElement) => (() => void) | void, key: unknown) {
  const wheel = useRef<ReturnType<typeof smoothWheel>>(undefined);
  const latest = useRef(play);
  latest.current = play;

  useEffect(() => {
    const page = root.current;
    if (!page) return undefined;
    const media = gsap.matchMedia(page);
    media.add("(prefers-reduced-motion: no-preference)", () => {
      const scroll = smoothWheel();
      wheel.current = scroll;
      page.dataset.motion = "on";
      const stop = latest.current(page);

      // Photos and fonts that arrive late move everything below them.
      let waiting: ReturnType<typeof setTimeout>;
      const size = new ResizeObserver(() => {
        clearTimeout(waiting);
        waiting = setTimeout(() => ScrollTrigger.refresh(), 150);
      });
      size.observe(document.body);
      return () => {
        clearTimeout(waiting);
        size.disconnect();
        stop?.();
        scroll.stop();
        wheel.current = undefined;
        delete page.dataset.motion;
      };
    });
    return () => media.revert();
  }, [root, key]);

  /* Scrolls to a section, in the same smooth way. */
  return (target: HTMLElement | number) => {
    if (wheel.current) wheel.current.to(target);
    else window.scrollTo({ top: typeof target === "number" ? target : target.getBoundingClientRect().top + window.scrollY });
  };
}
