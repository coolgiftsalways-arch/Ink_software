import { Suspense, useCallback, useEffect, useState } from "react";
import { Link, Navigate, Outlet, useLocation, useOutletContext } from "react-router";
import { BarChart3, Bell, CalendarDays, CircleUser, ClipboardList, CreditCard, LifeBuoy, Eye, Images, MessagesSquare, Settings as SettingsIcon, ShieldCheck, ShieldUser, Star, Users, Zap } from "lucide-react";

import { api, ApiError, LOGGED_OUT, type Plan, type Studio } from "./api.ts";
import { loadSoon } from "./load.ts";
import { showPhone } from "./pages/Account.tsx";
import { daysLeft, planText } from "./pages/Plan.tsx";
import { BILLING_PARTS } from "./pages/Billing.tsx";
import { CopyLink, settingsParts } from "./pages/Settings.tsx";
import { Shell } from "./Shell.tsx";
import { SiteNotice } from "./SiteNotice.tsx";
import { TodoBell, TodoCards, useTodos } from "./Todos.tsx";
import { useThemeColors } from "./theme.ts";
import { Button, Loading, Notice } from "./ui.tsx";

interface Account {
  phone: string;
  email: string | null;
  since: string;
}
interface StudioContext {
  account?: Account;
  setAccount: (account: Account) => void;
  studio: Studio;
  setStudio: (studio: Studio) => void;
  testMode: boolean;
  setUnread: (unread: number) => void; // New messages, next to Inbox
  plan?: Plan; // Missing while everything is free
  setPlan: (plan: Plan) => void;
  isAdmin: boolean;
  hasForms: boolean; // The database knows consent forms and reviews
}

export const useStudio = () => useOutletContext<StudioContext>();

const UNREAD_MS = 15_000;

/* Everything behind the login. */
export default function Dashboard() {
  useThemeColors();
  const { pathname } = useLocation();
  const [studio, setStudio] = useState<Studio>();
  const [account, setAccount] = useState<Account>();
  const [testMode, setTestMode] = useState(false);
  const [plan, setPlan] = useState<Plan>();
  const [isAdmin, setIsAdmin] = useState(false);
  const [hasForms, setHasForms] = useState(false);
  const [unread, setUnread] = useState(0);
  const [loggedOut, setLoggedOut] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    setError("");
    api<{ studio: Studio; account?: Account; testMode: boolean; plan?: Plan; isAdmin: boolean; hasForms: boolean }>("/me")
      .then((data) => {
        setAccount(data.account);
        setTestMode(data.testMode);
        setPlan(data.plan);
        setIsAdmin(data.isAdmin);
        setHasForms(data.hasForms);
        setStudio(data.studio);
      })
      .catch((loadError: ApiError) => {
        if (loadError.status !== 401) setError(loadError.message);
      });
  }, []);

  useEffect(() => {
    const leave = () => setLoggedOut(true);
    window.addEventListener(LOGGED_OUT, leave);
    load();
    return () => window.removeEventListener(LOGGED_OUT, leave);
  }, [load]);

  const todos = useTodos(studio, plan, setPlan);

  // The other pages of the menu, once this one is on the screen.
  const isOpen = Boolean(studio);
  useEffect(() => {
    if (!isOpen) return undefined;
    const timer = setTimeout(() => void loadSoon(), 1500);
    return () => clearTimeout(timer);
  }, [isOpen]);

  useEffect(() => {
    const count = () => {
      if (document.visibilityState !== "visible") return;
      api<{ unread: number }>("/chats/unread").then((data) => setUnread(data.unread)).catch(() => {});
    };
    count();
    const timer = setInterval(count, UNREAD_MS);
    return () => clearInterval(timer);
  }, []);

  async function logOut() {
    try {
      await api("/auth/logout", { method: "POST" });
      setLoggedOut(true);
    } catch (failure) {
      setError((failure as Error).message);
    }
  }

  if (loggedOut) return <Navigate to="/login" replace />;
  if (error) {
    return (
      <div className="message">
        <Notice>{error}</Notice>
        <Button onClick={load}>Try again</Button>
      </div>
    );
  }
  if (!studio) return <Loading />;
  const isHome = pathname === "/enquiries";
  const isPlanInCards = isHome && todos.unread.some((todo) => todo.isUrgent);

  return (
    <Shell
      label="Main"
      name={studio.name}
      home="/enquiries"
      bar={["Enquiries", "Inbox", "Calendar", "My page"]}
      top={<CopyLink slug={studio.slug} />}
      bell={<TodoBell {...todos} />}
      detail={account ? showPhone(account.phone) : studio.city}
      account={[
        ...(plan ? [{ name: "Billing", to: "/billing", icon: CreditCard, note: plan.state === "over" ? "Ended" : `${daysLeft(plan)} ${daysLeft(plan) === 1 ? "day" : "days"} left` }] : []),
        { name: "Account information", to: "/settings", icon: CircleUser },
        { name: "Security", to: "/settings/security", icon: ShieldCheck },
        ...(hasForms ? [{ name: "Alerts", to: "/settings/alerts", icon: Bell }] : []),
        { name: "Get help", to: "/contact", icon: LifeBuoy, isOutside: true },
      ]}
      onLogOut={() => void logOut()}
      groups={[
        {
          items: [
            { name: "Enquiries", to: "/enquiries", icon: ClipboardList },
            { name: "Inbox", to: "/inbox", icon: MessagesSquare, count: unread },
            { name: "Calendar", to: "/calendar", icon: CalendarDays },
            { name: "Clients", to: "/clients", icon: Users },
          ],
        },
        {
          name: "Your page",
          items: [
            { name: "My page", to: "/my-page", icon: Images },
            ...(hasForms ? [{ name: "Reviews", to: "/reviews", icon: Star }] : []),
            { name: "See it as a client", to: `/book/${studio.slug}`, icon: Eye, isOutside: true },
          ],
        },
        {
          name: "Your business",
          items: [
            { name: "Automations", to: "/automations", icon: Zap },
            { name: "Stats", to: "/stats", icon: BarChart3 },
          ],
        },
        {
          name: "Account",
          items: [
            {
              name: "Settings",
              to: "/settings",
              icon: SettingsIcon,
              parts: settingsParts({ hasForms }).map(({ id, name }) => ({ name, to: id ? `/settings/${id}` : "/settings" })),
            },
            ...(plan
              ? [{ name: "Billing", to: "/billing", icon: CreditCard, parts: BILLING_PARTS.map(({ id, name }) => ({ name, to: id ? `/billing/${id}` : "/billing" })) }]
              : []),
            ...(isAdmin ? [{ name: "Admin", to: "/admin", icon: ShieldUser }] : []),
          ],
        },
      ]}
    >
        <SiteNotice place="artists" />
        {isHome && <TodoCards {...todos} />}
        {plan && !isPlanInCards && !pathname.startsWith("/billing") && (plan.state === "over" || (daysLeft(plan) <= 5 && (!plan.autopay || plan.autopay.isRetrying))) && (
          <p className={`plan-bar ${plan.state === "over" ? "plan-bar--over" : ""}`}>
            <span>{planText(plan)}.{plan.state === "over" && " You can still read everything and answer your chats."}</span>
            <Link to="/billing">{plan.state === "trial" ? "See the plan" : "Pay now"}</Link>
          </p>
        )}
        {/* The cards come first, so the list below them doesn't jump down later. */}
        <div className={`page-slot ${isHome && !todos.isReady ? "is-waiting" : ""}`}>
          <Suspense fallback={<Loading />}>
            <Outlet context={{ account, setAccount, studio, setStudio, testMode, setUnread, plan, setPlan, hasForms, isAdmin } satisfies StudioContext} />
          </Suspense>
        </div>
    </Shell>
  );
}
