import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { Link, Navigate, Outlet, Route, Routes, useLocation, useOutletContext } from "react-router";
import { BarChart3, Bell, CalendarDays, CircleUser, ClipboardList, CreditCard, LifeBuoy, Eye, Images, MessagesSquare, Settings as SettingsIcon, ShieldCheck, ShieldUser, Star, Users, Zap } from "lucide-react";

import { api, ApiError, LOGGED_OUT, type Plan, type Studio } from "./api.ts";
import { Login, ResetPassword, SignUp } from "./pages/Auth.tsx";
import Automations from "./pages/Automations.tsx";
import Booking from "./pages/Booking.tsx";
import Calendar from "./pages/Calendar.tsx";
import Clients, { ClientPage, ConsentPage } from "./pages/Clients.tsx";
import Enquiries, { EnquiryPanel, PickEnquiry } from "./pages/Enquiries.tsx";
import Inbox from "./pages/Inbox.tsx";
import MyChats from "./pages/MyChats.tsx";
import MyPage from "./pages/MyPage.tsx";
import { showPhone } from "./pages/Account.tsx";
import { daysLeft, planText } from "./pages/Plan.tsx";
import Reviews from "./pages/Reviews.tsx";
import { ArtistRoom, ClientRoom } from "./pages/Room.tsx";
import Billing, { BILLING_PARTS } from "./pages/Billing.tsx";
import Settings, { CopyLink, settingsParts } from "./pages/Settings.tsx";
import StatsPage from "./pages/Stats.tsx";
import { Shell } from "./Shell.tsx";
import { TodoBell, TodoCards, useTodos } from "./Todos.tsx";
import { useThemeColors } from "./theme.ts";
import { Button, Loading, Notice } from "./ui.tsx";

// Their photos and fonts only load on these pages.
const Cover = lazy(() => import("./cover/Cover.tsx"));
const FindArtist = lazy(() => import("./cover/FindArtist.tsx"));
const Example = lazy(() => import("./pages/Example.tsx"));
const Contact = lazy(() => import("./cover/Contact.tsx"));
const About = lazy(() => import("./cover/About.tsx"));
const Privacy = lazy(() => import("./cover/Legal.tsx").then((file) => ({ default: file.Privacy })));
const DataDeletion = lazy(() => import("./cover/Legal.tsx").then((file) => ({ default: file.DataDeletion })));
const Refunds = lazy(() => import("./cover/Legal.tsx").then((file) => ({ default: file.Refunds })));
const Admin = lazy(() => import("./pages/Admin.tsx"));
const Terms = lazy(() => import("./cover/Legal.tsx").then((file) => ({ default: file.Terms })));

interface Account {
  phone: string;
  since: string;
}
interface StudioContext {
  account?: Account;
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
function StudioApp() {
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
        {isHome && <TodoCards {...todos} />}
        {plan && !isPlanInCards && !pathname.startsWith("/billing") && (plan.state === "over" || (daysLeft(plan) <= 5 && (!plan.autopay || plan.autopay.isRetrying))) && (
          <p className={`plan-bar ${plan.state === "over" ? "plan-bar--over" : ""}`}>
            <span>{planText(plan)}.{plan.state === "over" && " You can still read everything and answer your chats."}</span>
            <Link to="/billing">{plan.state === "trial" ? "See the plan" : "Pay now"}</Link>
          </p>
        )}
        <Outlet context={{ account, studio, setStudio, testMode, setUnread, plan, setPlan, hasForms, isAdmin } satisfies StudioContext} />
    </Shell>
  );
}

function NotFound() {
  return (
    <div className="message">
      <h1>Page not found</h1>
      <Link to="/">Go to the start</Link>
    </div>
  );
}

export default function App() {
  return (
    <Routes>
      <Route element={<Suspense fallback={null}><Outlet /></Suspense>}>
        <Route index element={<Cover />} />
        <Route path="/artists" element={<FindArtist />} />
        <Route path="/about" element={<About />} />
        <Route path="/contact" element={<Contact />} />
        <Route path="/privacy-policy" element={<Privacy />} />
        <Route path="/data-deletion" element={<DataDeletion />} />
        <Route path="/admin/*" element={<Admin />} />
        <Route path="/terms" element={<Terms />} />
        <Route path="/refund-policy" element={<Refunds />} />
      </Route>
      <Route path="/book/:slug" element={<Booking />} />
<<<<<<< HEAD
      <Route path="/example" element={<Suspense fallback={<Loading />}><Example /></Suspense>} />
=======
        <Route path="/book/:slug/:page" element={<Booking />} />
>>>>>>> 2766575 (Add website themes and artist page customization)
      <Route path="/my-chats" element={<MyChats />} />
      <Route path="/room/:token" element={<ClientRoom />} />
      <Route path="/login" element={<Login />} />
      <Route path="/signup" element={<SignUp />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route element={<StudioApp />}>
        <Route path="/enquiries" element={<Enquiries />}>
          <Route index element={<PickEnquiry />} />
          <Route path=":id" element={<EnquiryPanel />} />
        </Route>
        <Route path="/inbox/:id?" element={<Inbox />} />
        <Route path="/rooms/:id" element={<ArtistRoom />} />
        <Route path="/clients" element={<Clients />} />
        <Route path="/clients/:id" element={<ClientPage />} />
        <Route path="/consents/:id" element={<ConsentPage />} />
        <Route path="/reviews" element={<Reviews />} />
        <Route path="/calendar" element={<Calendar />} />
        <Route path="/my-page" element={<MyPage />} />
        <Route path="/automations" element={<Automations />} />
        <Route path="/stats" element={<StatsPage />} />
        <Route path="/billing/:part?" element={<Billing />} />
        <Route path="/settings/:part?" element={<Settings />} />
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
