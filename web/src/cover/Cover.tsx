import { Fragment, useEffect, useState } from "react";
import { Link } from "react-router";

import { HOME_TITLE } from "../../../server/company.ts";
import { PRICES, trialDays } from "../../../server/prices.ts";
import { site } from "../../../server/site.ts";
import { Icon, SiteFooter, SiteTop } from "./Site.tsx";
import Tour from "./Tour.tsx";
import { homePhotos } from "./photos.ts";

const NEXT_PHOTO_MS = 4000;

const two = (value: number) => String(value).padStart(2, "0");

/* The first page of inkconvention.com. */
export default function Cover() {
  const photos = homePhotos();
  const [shown, setShown] = useState(0);
  const [hasAll, setHasAll] = useState(false); // The first photo comes alone, the others after the page
  const step = (by: number) => setShown((now) => (now + by + photos.length) % photos.length);

  // Starts again after every change, so a photo someone picked stays a while.
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setTimeout(() => step(1), NEXT_PHOTO_MS);
    return () => clearTimeout(timer);
  }, [shown]);

  useEffect(() => {
    const loadAll = () => setHasAll(true);
    if (document.readyState === "complete") return loadAll();
    window.addEventListener("load", loadAll, { once: true });
    return () => window.removeEventListener("load", loadAll);
  }, []);

  useEffect(() => {
    document.title = HOME_TITLE;
  }, []);

  return (
    <div className="front">
      <SiteTop />
      <main>
        <div className="front-main">
          <section className="front-photos" aria-label="Photos">
            {photos.map((photo, index) => (
              <img key={photo} src={index === 0 || hasAll ? photo : undefined} fetchPriority={index === 0 ? "high" : "low"} alt="" className={index === shown ? "is-shown" : ""} />
            ))}
            <p className="front-more" aria-hidden="true">More<br />than<br />ink.</p>
            <div className="front-steps">
              <span>{two(shown + 1)} / {two(photos.length)}</span>
              <button type="button" onClick={() => step(-1)} aria-label="Previous photo"><Icon name="left" /></button>
              <button type="button" onClick={() => step(1)} aria-label="Next photo"><Icon name="right" /></button>
            </div>
          </section>

          <div className="front-text">
            <h1>
              <span className="sr">Ink Convention, for tattoo artists and their clients</span>
              <span aria-hidden="true">INK</span>
              <span aria-hidden="true" className="front-cut" style={{ backgroundImage: `url("${photos[2]}")` }}>CONVENTION</span>
            </h1>
            <p className="front-words">{site.home.words.split("/").map((word, index) => <Fragment key={index}>{index > 0 && <> <i>/</i> </>}{word.trim()}</Fragment>)}</p>
            <h2 className="front-promise">{(site.home.headline.match(/[^.!?]+[.!?]*/g) ?? []).map((part, index) => <Fragment key={index}>{index > 0 && " "}<span>{part.trim()}</span></Fragment>)}</h2>
            <p className="front-about">{site.home.about}</p>
            <p className="front-price"><a href="#price">{trialDays()} {trialDays() === 1 ? "day" : "days"} free, then ₹{(PRICES.month / 100).toLocaleString("en-IN")} a month.</a> No card needed.</p>
            <nav className="front-actions" aria-label="Start here">
              <Link className="is-dark" to="/signup">Start free as an artist <Icon name="right" /></Link>
              <Link to="/artists">Find an artist <Icon name="right" /></Link>
              <Link to="/enquiries">Artist log in <Icon name="right" /></Link>
              <Link to="/my-chats">Client? Open my chats <Icon name="right" /></Link>
            </nav>
          </div>
        </div>
        <Tour />
      </main>
      <SiteFooter />
    </div>
  );
}
