import { Link } from "react-router";

import { site } from "../../server/site.ts";

/* A short message from the owner, at the top of the website or the dashboard. */
export function SiteNotice({ place }: { place: "site" | "artists" }) {
  const { text, link, where } = site.notice;
  if (!text || (where !== "both" && where !== place)) return null;
  return (
    <p className="site-notice" role="note">
      <span>{text}</span>
      {link && (link.startsWith("/") ? <Link to={link}>Open</Link> : <a href={link} target="_blank" rel="noreferrer">Open</a>)}
    </p>
  );
}
