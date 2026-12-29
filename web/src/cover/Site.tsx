import { useEffect, type ReactNode } from "react";
import { Link } from "react-router";

import { SiteNotice } from "../SiteNotice.tsx";
import { COMPANY } from "../../../server/company.ts";
import { site } from "../../../server/site.ts";
import "@fontsource/anton/latin-400.css";
import "@fontsource/barlow-condensed/latin-900-italic.css";
import "@fontsource-variable/manrope";
import "./cover.css";


const NAMES: Record<string, string> = { instagram: "Instagram", facebook: "Facebook", youtube: "YouTube", linkedin: "LinkedIn", x: "X", threads: "Threads", pinterest: "Pinterest" };
/* "Instagram", from https://www.instagram.com/… */
const nameOf = (url: string) => {
  const host = new URL(url).hostname.replace(/^www\./, "");
  return NAMES[host.split(".")[0]!] ?? host;
};

/* Drawn by the CSS, so the HTML of these pages stays short for AI agents. */
export const Icon = ({ name }: { name: "left" | "right" | "up" | "mail" | "chat" }) => <i className={`icon icon-${name}`} />;

function Contacts() {
  return (
    <>
      <a className="front-round" href={COMPANY.whatsapp} target="_blank" rel="noreferrer" aria-label="WhatsApp">
        <Icon name="chat" />
      </a>
      <a className="front-round" href={`mailto:${COMPANY.email}`} aria-label="Email">
        <Icon name="mail" />
      </a>
    </>
  );
}

export function SiteTop() {
  return (
    <>
    <SiteNotice place="site" />
    <header className="front-top">
      <Link className="front-logo" to="/">
        INKCONVENTION<i>.</i>
        <small>Real art / Real artists / One community</small>
      </Link>
      <Link className="front-login front-find" to="/artists">Find an artist</Link>
      <Contacts />
      <Link className="front-login" to="/enquiries">Log in</Link>
      <Link className="front-join" to="/signup">
        Join free <Icon name="up" />
      </Link>
    </header>
    </>
  );
}

export function SiteFooter() {
  return (
    <footer className="foot">
      <div className="foot-grid">
        <div>
          <Link className="foot-logo" to="/">INKCONVENTION<i>.</i></Link>
          <p>For tattoo artists and the people who love their work.</p>
          <p className="foot-line">Real art • Real artists • One community</p>
        </div>
        <div>
          <h2>Office</h2>
          <address>
            {COMPANY.street},{" "}<br />
            {COMPANY.city},{" "}<br />
            {COMPANY.region} {COMPANY.postcode}, India
          </address>
          <a className="foot-email" href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a>
        </div>
        <nav aria-label="Pages">
          <h2>Links</h2>
          <Link to="/" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}>Home</Link>
          <Link to="/artists">Find an artist</Link>
          <Link to="/about">About</Link>
          <Link to="/contact">Contact</Link>
          <Link to="/example">Example page</Link>
          <Link to="/signup">Join as an artist</Link>
          <Link to="/enquiries">Artist log in</Link>
          <Link to="/my-chats">My chats</Link>
        </nav>
        <div>
          <h2>Talk to us</h2>
          <p>A question about your page, a booking or your account? Send us a message.</p>
          <div className="foot-round"><Contacts /></div>
          {site.contact.profiles.map((url) => <a key={url} className="foot-profile" href={url} target="_blank" rel="noreferrer">{nameOf(url)}</a>)}
        </div>
      </div>
      <div className="foot-end">
        <p>© {new Date().getFullYear()} INKCONVENTION. All rights reserved.</p>
        <nav aria-label="Legal">
          <Link to="/privacy-policy">Privacy Policy</Link>
          <Link to="/data-deletion">Data Deletion</Link>
          <Link to="/terms">Terms</Link>
          <Link to="/refund-policy">Refund Policy</Link>
        </nav>
      </div>
    </footer>
  );
}

/* A page with the same top and footer as the cover. */
export function SitePage({ title, intro, children }: {
  title: string;
  intro: string;
  children: ReactNode;
}) {
  useEffect(() => {
    document.title = `${title} | Ink Convention`;
    window.scrollTo(0, 0);
  }, [title]);

  return (
    <div className="front">
      <SiteTop />
      <main className="page">
        <h1>{title}</h1>
        <p className="page-intro">{intro}</p>
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}
