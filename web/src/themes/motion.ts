import { useEffect, useRef, type RefObject } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import Lenis from "lenis";

gsap.registerPlugin(ScrollTrigger, SplitText);

/* Smooth scrolling and GSAP for the home page of a theme. `play` makes the
   animations inside `root`; they are taken away again with the page. While it
   runs, `root` has data-motion. Without it (somebody asked for less motion, or
   the script has not started) the page must be complete and readable. */
export function useMotion(root: RefObject<HTMLElement | null>, play: (page: HTMLElement) => (() => void) | void, key: unknown) {
  const lenis = useRef<Lenis>(undefined);
  const latest = useRef(play);
  latest.current = play;

  useEffect(() => {
    const page = root.current;
    if (!page) return undefined;
    const media = gsap.matchMedia(page);
    media.add("(prefers-reduced-motion: no-preference)", () => {
      const scroll = new Lenis({ duration: 1.1, touchMultiplier: 1.4, allowNestedScroll: true, prevent: () => Boolean(document.querySelector("dialog[open]")) }); // An open photo keeps the page still
      const tick = (time: number) => scroll.raf(time * 1000);
      scroll.on("scroll", ScrollTrigger.update);
      gsap.ticker.add(tick);
      gsap.ticker.lagSmoothing(0);
      lenis.current = scroll;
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
        gsap.ticker.remove(tick);
        gsap.ticker.lagSmoothing(500, 33);
        scroll.destroy();
        lenis.current = undefined;
        delete page.dataset.motion;
      };
    });
    return () => media.revert();
  }, [root, key]);

  /* Scrolls to a section, in the same smooth way. */
  return (target: HTMLElement | number) => {
    if (lenis.current) lenis.current.scrollTo(target, { duration: 1.2 });
    else window.scrollTo({ top: typeof target === "number" ? target : target.getBoundingClientRect().top + window.scrollY });
  };
}
