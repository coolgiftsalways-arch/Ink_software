import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router";
import { ChevronDown, ExternalLink, Menu, X, type LucideIcon } from "lucide-react";

import { AccountMenu, type AccountItem } from "./AccountMenu.tsx";
import { Glide, Logo } from "./ui.tsx";

export interface Item {
  name: string;
  to: string;
  icon: LucideIcon;
  isExact?: boolean; // Not also for the pages below it
  isOutside?: boolean; // Opens in a new tab
  count?: number; // New messages
  parts?: { name: string; to: string }[]; // Its own short pages
}
export interface Group {
  name?: string;
  items: Item[];
}

/* Which groups somebody folded, on this device. */
const FOLDED = "ink-folded";
function readFolded(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(FOLDED) ?? "[]");
    return Array.isArray(saved) ? saved.filter((name) => typeof name === "string") : [];
  } catch {
    return [];
  }
}

function MenuItem({ item }: { item: Item }) {
  const { pathname } = useLocation();
  const { name, to, icon: Icon, isExact = false, isOutside, count = 0, parts } = item;
  const isHere = pathname === to || pathname.startsWith(`${to}/`);
  const [isOpen, setIsOpen] = useState(isHere);
  useEffect(() => setIsOpen(isHere), [isHere]);
  const id = `menu-${name.toLowerCase().replace(/\W+/g, "-")}`;
  const inside = <><Icon size={19} aria-hidden="true" /> <span>{name}</span></>;

  if (isOutside) {
    return <a className="side-item" href={to} target="_blank" rel="noreferrer">{inside}<ExternalLink className="side-end" size={15} aria-label="opens in a new tab" /></a>;
  }
  if (!parts) {
    return (
      <NavLink className="side-item" to={to} end={isExact}>
        {inside}
        {count > 0 && <span className="unread side-end">{count}<span className="sr"> new messages</span></span>}
      </NavLink>
    );
  }
  return (
    <>
      <button type="button" className={`side-item ${isHere ? "is-here" : ""}`} aria-expanded={isOpen} aria-controls={id} onClick={() => setIsOpen(!isOpen)}>
        {inside}<ChevronDown className="side-end side-fold" size={16} aria-hidden="true" />
      </button>
      <div className="side-parts" id={id} hidden={!isOpen}>
        {parts.map((part) => <NavLink key={part.to} className="side-item" to={part.to} end>{part.name}</NavLink>)}
      </div>
    </>
  );
}

/* The frame around the dashboard and the admin panel. On a computer the menu
   stands on the left. On a phone it slides in, and the pages used most are in
   a bar at the bottom. */
export function Shell({
  label,
  name,
  detail,
  account,
  home,
  groups,
  bar,
  top,
  bell,
  onLogOut,
  className = "",
  children,
}: {
  label: string;
  name: string; // Who is logged in
  detail: string; // Under the name in the account menu
  account: AccountItem[]; // What is in the account menu
  home: string;
  groups: Group[];
  bar: string[]; // The names of the items at the bottom of a phone
  top?: ReactNode;
  bell?: ReactNode; // Beside the account menu
  onLogOut: () => void;
  className?: string;
  children: ReactNode;
}) {
  const { pathname } = useLocation();
  const [isOpen, setIsOpen] = useState(false);
  const [folded, setFolded] = useState(readFolded);
  const opener = useRef<HTMLButtonElement>(null);
  const closer = useRef<HTMLButtonElement>(null);
  const items = groups.flatMap((group) => group.items);
  const quick = bar.map((wanted) => items.find((item) => item.name === wanted)!).filter(Boolean);
  const hidden = items.filter((item) => !quick.includes(item)).reduce((sum, item) => sum + (item.count ?? 0), 0);

  useEffect(() => setIsOpen(false), [pathname]);
  useEffect(() => {
    if (!isOpen) return undefined;
    closer.current?.focus();
    document.querySelector(".side-scroll .active")?.scrollIntoView({ block: "nearest" });
    const key = (event: KeyboardEvent) => event.key === "Escape" && setIsOpen(false);
    // Turned to a wide screen, the menu stands beside the page again.
    const wide = window.matchMedia("(min-width: 900px)");
    const widen = () => wide.matches && setIsOpen(false);
    document.addEventListener("keydown", key);
    wide.addEventListener("change", widen);
    document.body.style.overflow = "hidden";
    const back = opener.current;
    return () => {
      document.removeEventListener("keydown", key);
      wide.removeEventListener("change", widen);
      document.body.style.overflow = "";
      back?.focus({ preventScroll: true });
    };
  }, [isOpen]);

  function fold(group: string) {
    const next = folded.includes(group) ? folded.filter((one) => one !== group) : [...folded, group];
    setFolded(next);
    try {
      localStorage.setItem(FOLDED, JSON.stringify(next));
    } catch {
      // Private windows can't keep it. It still works until the page closes.
    }
  }

  return (
    <div className={`shell ${className}`}>
      <header className="top" inert={isOpen}>
        <Logo />
        <div className="top-end">
          {bell}
          <AccountMenu name={name} detail={detail} items={account} onLogOut={onLogOut} />
        </div>
      </header>

      <div className={`side-shade ${isOpen ? "is-open" : ""}`} onClick={() => setIsOpen(false)} />
      <nav className={`side ${isOpen ? "is-open" : ""}`} id="menu" aria-label={label}>
        <div className="side-head">
          <Link to={home} aria-label="Ink Convention, to the start"><Logo /></Link>
          <button type="button" className="side-close" ref={closer} aria-label="Close the menu" onClick={() => setIsOpen(false)}><X size={20} aria-hidden="true" /></button>
        </div>
        <div className="side-scroll">
          {top}
          {groups.map((group, index) => {
            const isFolded = Boolean(group.name && folded.includes(group.name));
            return (
              <section key={group.name ?? index} aria-label={group.name}>
                {group.name && (
                  <button type="button" className="side-title" aria-expanded={!isFolded} onClick={() => fold(group.name!)}>
                    {group.name}<ChevronDown className="side-fold" size={15} aria-hidden="true" />
                  </button>
                )}
                {!isFolded && group.items.map((item) => <MenuItem key={item.name} item={item} />)}
              </section>
            );
          })}
        </div>
      </nav>

      <main className={`main ${className && `${className}-main`}`} inert={isOpen}>{children}</main>

      <div className="nav" role="navigation" aria-label="Quick menu" inert={isOpen}>
        <Glide at={pathname} />
        {quick.map(({ name: page, to, icon: Icon, isExact = false, count = 0 }) => (
          <NavLink key={to} to={to} end={isExact}>
            <Icon size={21} aria-hidden="true" /> {page}
            {count > 0 && <span className="unread">{count}<span className="sr"> new messages</span></span>}
          </NavLink>
        ))}
        <button type="button" ref={opener} aria-expanded={isOpen} aria-controls="menu" onClick={() => setIsOpen(true)}>
          <Menu size={21} aria-hidden="true" /> Menu
          {hidden > 0 && <span className="unread">{hidden}</span>}
        </button>
      </div>
    </div>
  );
}
