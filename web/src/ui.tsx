import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type InputHTMLAttributes,
  type ReactNode,
} from "react";
import gsap from "gsap";
import { LoaderCircle, Star } from "lucide-react";

import { isDrawn } from "./start.ts";

export function Logo() {
  return (
    <span className="logo">
      <img src="/star.svg" alt="" width="34" height="34" /> Ink Convention
    </span>
  );
}

export function Button({
  busy = false,
  kind = "dark",
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  busy?: boolean;
  kind?: "dark" | "light" | "coral";
}) {
  return (
    <button
      type="button"
      {...rest}
      className={`button button--${kind}`}
      disabled={busy || rest.disabled}
    >
      {busy && <LoaderCircle className="spin" size={18} aria-hidden="true" />}
      {children}
    </button>
  );
}

/* Label above any input. `children` replaces the normal text input. */
export function Field({
  label,
  hint,
  children,
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, "children"> & {
  label: string;
  hint?: string;
  children?: (props: { id: string; className: string }) => ReactNode;
}) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children ? (
        children({ id, className: "input" })
      ) : (
        <input id={id} className="input" aria-describedby={hintId} {...rest} />
      )}
      {hint && <small id={hintId}>{hint}</small>}
    </div>
  );
}

export function Notice({ children, good = false }: { children?: ReactNode; good?: boolean }) {
  if (!children) return null;
  return (
    <p className={`notice ${good ? "notice--good" : ""}`} role={good ? "status" : "alert"}>
      {children}
    </p>
  );
}

export function Loading() {
  return (
    <p className="loading" role="status">
      <LoaderCircle className="spin" size={26} aria-hidden="true" />
      <span className="sr">Loading</span>
    </p>
  );
}

/* Children marked data-reveal rise into place. Runs again when key changes. */
export function useReveal<T extends HTMLElement>(key: unknown) {
  const scope = useRef<T>(null);
  useLayoutEffect(() => {
    const items = scope.current?.querySelectorAll("[data-reveal]");
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!items?.length || calm || isDrawn()) return undefined;
    const tween = gsap.from(items, {
      y: 20,
      autoAlpha: 0,
      duration: 0.5,
      ease: "power3.out",
      stagger: { amount: 0.25 },
      clearProps: "transform,opacity,visibility",
    });
    return () => {
      tween.progress(1).kill();
    };
  }, [key]);
  return scope;
}

/* Grey rows in the shape of the list that is about to appear. */
export function LoadingRows({ faces = false }: { faces?: boolean }) {
  return (
    <div className={`bones ${faces ? "bones--faces" : ""}`} role="status">
      <span className="sr">Loading</span>
      {[0, 1, 2, 3].map((row) => (
        <div key={row} aria-hidden="true">
          {faces && <i className="bone-face" />}
          <span><i /><i /></span>
        </div>
      ))}
    </div>
  );
}

/* The highlight behind the chosen link or button. It slides to the next one.
   Goes first inside the bar. `at` is anything that changes with the choice. */
export function Glide({ at }: { at: string }) {
  const pill = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const mark = pill.current!;
    const bar = mark.parentElement!;
    const place = () => {
      const chosen = bar.querySelector<HTMLElement>(':scope > [aria-current="page"], :scope > [aria-pressed="true"]');
      if (!chosen?.offsetWidth) {
        mark.style.opacity = "0";
        return;
      }
      const isNew = mark.style.opacity !== "1";
      if (isNew) mark.style.transition = "none";
      Object.assign(mark.style, {
        opacity: "1",
        width: `${chosen.offsetWidth}px`,
        height: `${chosen.offsetHeight}px`,
        translate: `${chosen.offsetLeft}px ${chosen.offsetTop}px`,
      });
      if (isNew) {
        void mark.offsetWidth; // Appears in place, and slides from then on
        mark.style.transition = "";
      }
    };
    const watch = new ResizeObserver(place);
    for (const item of [bar, ...bar.children]) if (item !== mark) watch.observe(item);
    place();
    return () => watch.disconnect();
  }, [at]);
  return <i className="glide" ref={pill} aria-hidden="true" />;
}

/* A number whose digits roll to their new value. */
export function Rolling({ value }: { value: number }) {
  const digits = [...String(value)];
  return (
    <span className="rolling">
      <span className="sr">{value}</span>
      <span aria-hidden="true">
        {digits.map((digit, index) => (
          <span className="rolling-digit" key={digits.length - index}>
            <i style={{ "--digit": digit } as CSSProperties} />
          </span>
        ))}
      </span>
    </span>
  );
}

/* A tick that draws itself. */
export function DrawnCheck({ size = 22 }: { size?: number }) {
  return (
    <svg className="drawn" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="10" pathLength="1" />
      <path d="m7.8 12.4 2.9 2.9 5.6-5.9" pathLength="1" />
    </svg>
  );
}

const HEART = "M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z";

/* A heart that fills up like a glass. */
export function FillingHeart({ size = 30 }: { size?: number }) {
  const id = useId();
  return (
    <svg className="heart" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <clipPath id={id}><path d={HEART} /></clipPath>
      <g clipPath={`url(#${id})`}>
        <path className="heart-wave" d="M-24 0q3-3 6 0t6 0 6 0 6 0 6 0 6 0 6 0 6 0V30H-24Z" />
      </g>
      <path className="heart-line" d={HEART} />
    </svg>
  );
}

export function Stars({ value }: { value: number }) {
  return (
    <span className="stars" role="img" aria-label={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((star) => <Star key={star} size={17} className={star <= Math.round(value) ? "is-on" : ""} aria-hidden="true" />)}
    </span>
  );
}

export function PickStars({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  return (
    <div className="stars stars--pick" role="radiogroup" aria-label="Stars">
      {[1, 2, 3, 4, 5].map((star) => (
        <button key={star} type="button" role="radio" aria-checked={value === star} aria-label={`${star} ${star === 1 ? "star" : "stars"}`} onClick={() => onChange(star)}>
          <Star size={34} className={star <= value ? "is-on" : ""} aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}

const HOLD_MS = 900;

/* For what can't be undone: press and hold. A short tap, a keyboard or a
   screen reader gets the question instead. */
export function HoldButton({
  question,
  busy,
  onConfirm,
  children,
}: {
  question: string;
  busy: boolean;
  onConfirm: () => void;
  children: ReactNode;
}) {
  const [isHeld, setHeld] = useState(false);
  const isDone = useRef(false);
  const confirm = useRef(onConfirm);
  confirm.current = onConfirm;
  useEffect(() => {
    if (!isHeld) return undefined;
    const timer = setTimeout(() => {
      isDone.current = true;
      setHeld(false);
      confirm.current();
    }, HOLD_MS);
    return () => clearTimeout(timer);
  }, [isHeld]);
  const release = () => setHeld(false);
  return (
    <button
      type="button"
      className={`hold ${isHeld ? "is-held" : ""}`}
      style={{ "--hold": `${HOLD_MS}ms` } as CSSProperties}
      disabled={busy}
      onPointerDown={(event) => {
        isDone.current = false;
        if (event.button === 0) setHeld(true);
      }}
      onPointerUp={release}
      onPointerLeave={release}
      onPointerCancel={release}
      onContextMenu={(event) => event.preventDefault()}
      onClick={() => {
        if (!isDone.current && window.confirm(question)) onConfirm();
        isDone.current = false;
      }}
    >
      {children}
    </button>
  );
}

/* Closes the space of a list row that is about to go. */
export async function collapse(row: HTMLElement | null | undefined) {
  if (!row?.offsetHeight || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const gap = parseFloat(getComputedStyle(row.parentElement!).rowGap) || 0;
  gsap.set(row, { overflow: "hidden", minHeight: 0, height: row.offsetHeight });
  await gsap
    .timeline()
    .to(row, { autoAlpha: 0, x: -28, duration: 0.18, ease: "power2.in" })
    .to(row, { height: 0, marginBottom: -gap, duration: 0.26, ease: "power3.inOut" });
}
