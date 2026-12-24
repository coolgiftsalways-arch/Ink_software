import { useCallback, useEffect, useState } from "react";
import { Link, Navigate, NavLink, Outlet, Route, Routes, useOutletContext } from "react-router";
import { BarChart3, CalendarDays, Images, Inbox, Settings as SettingsIcon, Zap } from "lucide-react";

import { api, ApiError, LOGGED_OUT, type Studio } from "./api.ts";
import { Login, ResetPassword, SignUp } from "./pages/Auth.tsx";
import Automations from "./pages/Automations.tsx";
import Booking from "./pages/Booking.tsx";
import Calendar from "./pages/Calendar.tsx";
import Enquiries, { EnquiryPanel, PickEnquiry } from "./pages/Enquiries.tsx";
import MyPage from "./pages/MyPage.tsx";
import Settings from "./pages/Settings.tsx";
import StatsPage from "./pages/Stats.tsx";
import { Button, Loading, Logo, Notice } from "./ui.tsx";

interface StudioContext {
  studio: Studio;
  setStudio: (studio: Studio) => void;
  testMode: boolean;
}

export const useStudio = () => useOutletContext<StudioContext>();

/* Everything behind the login. */
function StudioApp() {
  const [studio, setStudio] = useState<Studio>();
  const [testMode, setTestMode] = useState(false);
  const [loggedOut, setLoggedOut] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    setError("");
    api<{ studio: Studio; testMode: boolean }>("/me")
      .then((data) => {
        setTestMode(data.testMode);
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
        <Logo />
        <NavLink to="/enquiries">
          <Inbox size={21} aria-hidden="true" /> Enquiries
        </NavLink>
        <NavLink to="/calendar">
          <CalendarDays size={21} aria-hidden="true" /> Calendar
        </NavLink>
        <NavLink to="/my-page">
          <Images size={21} aria-hidden="true" /> My page
        </NavLink>
        <NavLink className="wide-only" to="/automations">
          <Zap size={21} aria-hidden="true" /> Automations
        </NavLink>
        <NavLink className="wide-only" to="/stats">
          <BarChart3 size={21} aria-hidden="true" /> Stats
        </NavLink>
        <NavLink to="/settings">
          <SettingsIcon size={21} aria-hidden="true" /> Settings
        </NavLink>
        <p>{studio.name}</p>
      </nav>
      <main className="main">
        <Outlet context={{ studio, setStudio, testMode } satisfies StudioContext} />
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
      <Route path="/book/:slug" element={<Booking />} />
      <Route path="/login" element={<Login />} />
      <Route path="/signup" element={<SignUp />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route element={<StudioApp />}>
        <Route index element={<Navigate to="/enquiries" replace />} />
        <Route path="/enquiries" element={<Enquiries />}>
          <Route index element={<PickEnquiry />} />
          <Route path=":id" element={<EnquiryPanel />} />
        </Route>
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
