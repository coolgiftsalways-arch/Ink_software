import { useLayoutEffect, useSyncExternalStore } from "react";

/* Light, dark, or like the phone or computer itself. Kept on this device, and
   only for the dashboard and the admin panel: clients see the site as before. */
export type Theme = "light" | "dark" | "system";

const KEY = "ink-theme";
const listeners = new Set<() => void>();
let unsaved: Theme | undefined; // Private windows can't keep it

function readTheme(): Theme {
  if (unsaved) return unsaved;
  try {
    const saved = localStorage.getItem(KEY);
    return saved === "dark" || saved === "system" ? saved : "light";
  } catch {
    return "light";
  }
}

export function setTheme(theme: Theme) {
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    unsaved = theme;
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener); // Changed in another tab
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export const useTheme = () => useSyncExternalStore(subscribe, readTheme, () => "light" as const);

/* Colours the page for as long as the calling page is open. */
export function useThemeColors() {
  const theme = useTheme();
  useLayoutEffect(() => {
    const system = window.matchMedia("(prefers-color-scheme: dark)");
    const root = document.documentElement;
    const paint = () => {
      const isDark = theme === "dark" || (theme === "system" && system.matches);
      root.dataset.theme = isDark ? "dark" : "light";
    };
    paint();
    system.addEventListener("change", paint);
    return () => {
      system.removeEventListener("change", paint);
      delete root.dataset.theme;
    };
  }, [theme]);
}
