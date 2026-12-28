import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router";

/* A panel under a button. It closes on another page, with Escape, and when
   somebody clicks or tabs out of it. */
export function useDropdown() {
  const { pathname } = useLocation();
  const [isOpen, setIsOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);

  useEffect(() => setIsOpen(false), [pathname]);
  useEffect(() => {
    if (!isOpen) return undefined;
    const outside = (event: Event) => !box.current?.contains(event.target as Node) && setIsOpen(false);
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setIsOpen(false);
      opener.current?.focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", key);
    };
  }, [isOpen]);

  return { isOpen, setIsOpen, box, opener };
}
