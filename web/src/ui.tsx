import {
  useId,
  useLayoutEffect,
  useRef,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
} from "react";
import gsap from "gsap";
import { LoaderCircle } from "lucide-react";

export function Logo() {
  return (
    <span className="logo">
      <img src="/star.svg" alt="" width="34" height="34" /> Ink Studio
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
    if (!items?.length || calm) return undefined;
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
