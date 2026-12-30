import { useCallback, useEffect, useState } from "react";
import { Link, useLocation } from "react-router";
import { Bell, BellRing, Check, ChevronDown, ChevronRight, CreditCard, Images, IndianRupee, X, type LucideIcon } from "lucide-react";

import { alertState } from "./alerts.ts";
import { api, dateOf, rupees, type Plan, type Studio } from "./api.ts";
import { useDropdown } from "./dropdown.ts";
import { daysLeft } from "./pages/Plan.tsx";

export interface Todo {
  id: string;
  icon: LucideIcon;
  title: string;
  text: string;
  button: string;
  to: string;
  isUrgent?: boolean;
}

/* The plan, when there is something to do about it. The id changes when the
   end comes closer, so somebody who read it is reminded again. */
function planTodo(plan: Plan): Todo | undefined {
  const { state, until, autopay } = plan;
  const left = daysLeft(plan);
  const about = { icon: CreditCard, to: "/billing" };
  const id = (stage: string | number) => `plan ${until.slice(0, 10)} ${stage}`;
  const price = `${rupees(plan.prices.month)} a month`;
  if (state === "over") {
    return { ...about, id: id("over"), isUrgent: true, title: "Your plan has ended", text: `You can still read everything and answer your chats. Continue for ${price} to make quotes, designs and bookings again.`, button: "Continue" };
  }
  if (autopay) {
    if (!autopay.isRetrying) return undefined;
    return { ...about, id: id("retry"), isUrgent: true, title: "Your automatic payment didn’t go through", text: "It is tried again. Check that there is enough money in your account.", button: "See the plan" };
  }
  const isTrial = state === "trial";
  const what = isTrial ? "Your free trial" : "Your plan";
  if (left <= 5) {
    return { ...about, id: id(left <= 1 ? 1 : left <= 3 ? 3 : 5), isUrgent: true, title: `${what} ends ${left <= 1 ? "within a day" : `in ${left} days`}`, text: `Continue before ${dateOf(until)} for ${price}. You keep the days you have left.`, button: isTrial ? "See the plan" : "Pay now" };
  }
  if (!isTrial) return undefined;
  return { ...about, id: id("trial"), title: `Your free trial: ${left} days left`, text: `Everything is open until ${dateOf(until)}. After that it’s ${price}.`, button: "See the plan" };
}

const KEY = "ink-read-todos";
function readRead(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(saved) ? saved.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
}

/* What the artist still has to do, the most urgent first. */
export function useTodos(studio: Studio | undefined, plan: Plan | undefined, setPlan: (plan: Plan | undefined) => void) {
  const { pathname } = useLocation();
  const [missing, setMissing] = useState<string[]>();
  const [wantsAlerts, setWantsAlerts] = useState(false);
  const [read, setRead] = useState(readRead);
  const [isReady, setIsReady] = useState(false); // Known, or it takes too long
  const slug = studio?.slug;

  useEffect(() => {
    if (!slug) return undefined;
    const timer = setTimeout(() => setIsReady(true), 1200);
    return () => clearTimeout(timer);
  }, [slug]);

  useEffect(() => {
    if (!slug) return undefined;
    const controller = new AbortController();
    const load = () => {
      if (document.visibilityState !== "visible") return;
      api<{ plan?: Plan; missing: string[] }>("/todos", { signal: controller.signal })
        .then((data) => {
          setPlan(data.plan);
          setMissing(data.missing);
        })
        .catch(() => {})
        .finally(() => !controller.signal.aborted && setIsReady(true));
      alertState()
        .then((state) => !controller.signal.aborted && setWantsAlerts(state === "off" || state === "needs_home_screen"))
        .catch(() => {});
    };
    load();
    document.addEventListener("visibilitychange", load);
    return () => {
      controller.abort();
      document.removeEventListener("visibilitychange", load);
    };
  }, [slug, pathname, setPlan]);

  const todos: Todo[] = [];
  if (studio && missing) {
    const forPlan = plan && planTodo(plan);
    if (forPlan) todos.push(forPlan);
    if (missing.length) {
      todos.push({ id: "page", icon: Images, title: "Finish your page", text: `Still missing: ${missing.map((name) => name[0]!.toLowerCase() + name.slice(1)).join(", ")}. Then clients also see you in “Find an artist”.`, button: "Go to my page", to: "/my-page" });
    }
    if (!studio.upiId) {
      todos.push({ id: "upi", icon: IndianRupee, title: "Add your UPI ID", text: "Clients then pay their deposit straight to you.", button: "Add UPI ID", to: "/settings/deposit" });
    }
    if (wantsAlerts) {
      todos.push({ id: "alerts", icon: BellRing, title: "Turn on alerts", text: "Know at once when a client writes, also when Ink Convention is closed.", button: "Turn on", to: "/settings/alerts" });
    }
    if (forPlan && !forPlan.isUrgent) todos.push(todos.shift()!);
  }

  // Two artists can share a computer.
  const keyOf = (todo: Todo) => `${slug} ${todo.id}`;
  const unread = todos.filter((todo) => !read.includes(keyOf(todo)));
  const markRead = useCallback((keys: string[]) => {
    setRead((old) => {
      const next = [...new Set([...old, ...keys])].slice(-50);
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        // Private windows can't keep it. It still works until the page closes.
      }
      return next;
    });
  }, []);
  return { todos, unread, isReady, readAll: () => markRead(todos.map(keyOf)) };
}

type Todos = Pick<ReturnType<typeof useTodos>, "todos" | "unread" | "readAll">;

/* The bell at the top. On a phone the list comes up from below. */
export function TodoBell({ todos, unread, readAll }: Todos) {
  const { isOpen, setIsOpen, box, opener } = useDropdown();
  return (
    <div className="bell" ref={box}>
      <button type="button" className="bell-open" ref={opener} aria-label={`Your to-dos${unread.length ? `, ${unread.length} new` : ""}`} aria-expanded={isOpen} aria-controls="todos" onClick={() => setIsOpen(!isOpen)}>
        <Bell size={21} aria-hidden="true" />
        {unread.length > 0 && <span aria-hidden="true">{unread.length}</span>}
      </button>
      {isOpen && (
        <>
          <div className="bell-shade" onClick={() => setIsOpen(false)} />
          <section className="bell-menu" id="todos" aria-label="Your to-dos">
            <header>
              <h2>Your to-dos</h2>
              {unread.length > 0 && <button type="button" className="link" onClick={readAll}>Mark all as read</button>}
            </header>
            {todos.length === 0 && <p className="bell-none"><Check size={20} aria-hidden="true" /> All done. Nothing to do right now.</p>}
            <ul>
              {todos.map((todo) => (
                <li key={todo.id} className={todo.isUrgent ? "is-urgent" : ""}>
                  <i aria-hidden="true"><todo.icon size={18} /></i>
                  <div>
                    <strong>{unread.includes(todo) && <b><span className="sr">New: </span></b>}{todo.title}</strong>
                    <p>{todo.text}</p>
                    <Link className="button button--light" to={todo.to} onClick={() => setIsOpen(false)}>{todo.button}</Link>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}

const greeting = () => {
  const hour = new Date().getHours();
  return hour < 5 || hour >= 17 ? "Good evening!" : hour < 12 ? "Good morning!" : "Good afternoon!";
};

/* The same list on the first page: the next step, and the others behind one tap. */
export function TodoCards({ unread, readAll }: Todos) {
  const [isAll, setIsAll] = useState(false);
  const [first, ...rest] = unread;
  if (!first) return null;
  return (
    <section className={`todo-cards ${first.isUrgent ? "is-urgent" : ""}`} aria-labelledby="todo-cards">
      <header>
        <h2 id="todo-cards">{greeting()}</h2>
        <button type="button" className="todo-hide" aria-label="Hide the to-dos" onClick={readAll}><X size={18} aria-hidden="true" /></button>
      </header>
      <div className="todo-next">
        <i aria-hidden="true"><first.icon size={20} /></i>
        <div>
          <h3>{first.title}</h3>
          <p>{first.text}</p>
        </div>
        <Link className={`button button--${first.isUrgent ? "coral" : "dark"}`} to={first.to}>{first.button}</Link>
      </div>
      {rest.length > 0 && (
        <>
          <button type="button" className="todo-more" aria-expanded={isAll} aria-controls="todo-rest" onClick={() => setIsAll(!isAll)}>
            {isAll ? "Show less" : `${rest.length} more to do`} <ChevronDown size={17} aria-hidden="true" />
          </button>
          <ul id="todo-rest" hidden={!isAll}>
            {rest.map((todo) => (
              <li key={todo.id}>
                <Link to={todo.to}>
                  <i aria-hidden="true"><todo.icon size={18} /></i>
                  <span>{todo.title}</span>
                  <ChevronRight size={18} aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
