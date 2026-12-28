import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router";
import { ExternalLink, LogOut, Monitor, Moon, Sun, SunMoon, type LucideIcon } from "lucide-react";

import { setTheme, useTheme, type Theme } from "./theme.ts";

export interface AccountItem {
  name: string;
  to: string;
  icon: LucideIcon;
  note?: string; // On the right, like "12 days left"
  isOutside?: boolean; // Opens in a new tab
}

const THEMES: { id: Theme; name: string; icon: LucideIcon }[] = [
  { id: "light", name: "Light", icon: Sun },
  { id: "dark", name: "Dark", icon: Moon },
  { id: "system", name: "Same as this device", icon: Monitor },
];

/* The round button at the top right, with everything about the account. */
export function AccountMenu({ name, detail, items, onLogOut }: {
  name: string;
  detail: string;
  items: AccountItem[];
  onLogOut: () => void;
}) {
  const { pathname } = useLocation();
  const theme = useTheme();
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

  return (
    <div className="account" ref={box}>
      <button type="button" className="account-open" ref={opener} aria-label="Your account" aria-expanded={isOpen} aria-controls="account" onClick={() => setIsOpen(!isOpen)}>
        {[...name.trim()][0]?.toUpperCase()}
      </button>
      {isOpen && (
        <div className="account-menu" id="account">
          <header>
            <strong>{name}</strong>
            <small>{detail}</small>
          </header>
          <ul>
            {items.map(({ name: item, to, icon: Icon, note, isOutside }) => (
              <li key={to}>
                <Link to={to} target={isOutside ? "_blank" : undefined} onClick={() => setIsOpen(false)}>
                  <Icon size={19} aria-hidden="true" /> <span>{item}</span>
                  {note && <small>{note}</small>}
                  {isOutside && <ExternalLink size={15} aria-label="opens in a new tab" />}
                </Link>
              </li>
            ))}
          </ul>
          <div className="account-theme" role="group" aria-label="Theme">
            <SunMoon size={19} aria-hidden="true" /> <span>Theme</span>
            <p>
              {THEMES.map(({ id, name: label, icon: Icon }) => (
                <button key={id} type="button" aria-label={label} title={label} aria-pressed={theme === id} onClick={() => setTheme(id)}>
                  <Icon size={17} aria-hidden="true" />
                </button>
              ))}
            </p>
          </div>
          <button type="button" className="account-out" onClick={onLogOut}><LogOut size={19} aria-hidden="true" /> Log out</button>
        </div>
      )}
    </div>
  );
}
