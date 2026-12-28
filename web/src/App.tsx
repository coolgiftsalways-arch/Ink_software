import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { Link, Navigate, NavLink, Outlet, Route, Routes, useLocation, useOutletContext } from "react-router";
import { BarChart3, CalendarDays, ClipboardList, Images, MessagesSquare, Settings as SettingsIcon, ShieldCheck, Star, Users, Zap } from "lucide-react";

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
import { daysLeft, planText } from "./pages/Plan.tsx";
import Reviews from "./pages/Reviews.tsx";
import { ArtistRoom, ClientRoom } from "./pages/Room.tsx";
import Settings from "./pages/Settings.tsx";
import StatsPage from "./pages/Stats.tsx";
import { Button, Glide, Loading, Logo, Notice } from "./ui.tsx";

// Their photos and fonts only load on these pages.
const Cover = lazy(() => import("./cover/Cover.tsx"));
const FindArtist = lazy(() => import("./cover/FindArtist.tsx"));
const Contact = lazy(() => import("./cover/Contact.tsx"));
const About = lazy(() => import("./cover/About.tsx"));
const Privacy = lazy(() => import("./cover/Legal.tsx").then((file) => ({ default: file.Privacy })));
const DataDeletion = lazy(() => import("./cover/Legal.tsx").then((file) => ({ default: file.DataDeletion })));
const Refunds = lazy(() => import("./cover/Legal.tsx").then((file) => ({ default: file.Refunds })));
const Admin = lazy(() => import("./pages/Admin.tsx"));
const Terms = lazy(() => import("./cover/Legal.tsx").then((file) => ({ default: file.Terms })));

interface StudioContext {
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
  const { pathname } = useLocation();
  const [studio, setStudio] = useState<Studio>();
  const [testMode, setTestMode] = useState(false);
  const [plan, setPlan] = useState<Plan>();
  const [isAdmin, setIsAdmin] = useState(false);
  const [hasForms, setHasForms] = useState(false);
  const [unread, setUnread] = useState(0);
  const [loggedOut, setLoggedOut] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    setError("");
    api<{ studio: Studio; testMode: boolean; plan?: Plan; isAdmin: boolean; hasForms: boolean }>("/me")
      .then((data) => {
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

  useEffect(() => {
    const count = () => {
      if (document.visibilityState !== "visible") return;
      api<{ unread: number }>("/chats/unread").then((data) => setUnread(data.unread)).catch(() => {});
    };
    count();
    const timer = setInterval(count, UNREAD_MS);
    return () => clearInterval(timer);
  }, []);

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

  return (
    <div className="shell">
      <header className="top">
        <Logo />
        <span>{studio.name}</span>
      </header>
      <nav className="nav" aria-label="Main">
        <Glide at={pathname} />
        <Logo />
        <NavLink to="/enquiries">
          <ClipboardList size={21} aria-hidden="true" /> Enquiries
        </NavLink>
        <NavLink to="/inbox">
          <MessagesSquare size={21} aria-hidden="true" /> Inbox
          {unread > 0 && <span className="unread">{unread}<span className="sr"> new messages</span></span>}
        </NavLink>
        <NavLink to="/calendar">
          <CalendarDays size={21} aria-hidden="true" /> Calendar
        </NavLink>
        <NavLink className="wide-only" to="/clients">
          <Users size={21} aria-hidden="true" /> Clients
        </NavLink>
        <NavLink to="/my-page">
          <Images size={21} aria-hidden="true" /> My page
        </NavLink>
        {hasForms && (
          <NavLink className="wide-only" to="/reviews">
            <Star size={21} aria-hidden="true" /> Reviews
          </NavLink>
        )}
        <NavLink className="wide-only" to="/automations">
          <Zap size={21} aria-hidden="true" /> Automations
        </NavLink>
        <NavLink className="wide-only" to="/stats">
          <BarChart3 size={21} aria-hidden="true" /> Stats
        </NavLink>
        <NavLink to="/settings">
          <SettingsIcon size={21} aria-hidden="true" /> Settings
        </NavLink>
        {isAdmin && (
          <NavLink className="wide-only" to="/admin">
            <ShieldCheck size={21} aria-hidden="true" /> Admin
          </NavLink>
        )}
        <p>{studio.name}</p>
      </nav>
      <main className="main">
        {plan && pathname !== "/settings" && (plan.state === "over" || (daysLeft(plan) <= 5 && (!plan.autopay || plan.autopay.isRetrying))) && (
          <p className={`plan-bar ${plan.state === "over" ? "plan-bar--over" : ""}`}>
            <span>{planText(plan)}.{plan.state === "over" && " You can still read everything and answer your chats."}</span>
            <Link to="/settings#plan">{plan.state === "trial" ? "See the plan" : "Pay now"}</Link>
          </p>
        )}
        <Outlet context={{ studio, setStudio, testMode, setUnread, plan, setPlan, hasForms, isAdmin } satisfies StudioContext} />
      </main>
    </div>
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
        <Route path="/settings" element={<Settings />} />
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
