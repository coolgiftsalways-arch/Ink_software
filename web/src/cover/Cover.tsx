import { useEffect, useState } from "react";
import { Link } from "react-router";
import { ArrowLeft, ArrowRight } from "lucide-react";

import { SiteFooter, SiteTop } from "./Site.tsx";
import photo1 from "./photo-1.webp";
import photo2 from "./photo-2.webp";
import photo3 from "./photo-3.webp";
import photo4 from "./photo-4.webp";

const PHOTOS = [photo1, photo2, photo3, photo4];
const NEXT_PHOTO_MS = 4000;

const two = (value: number) => String(value).padStart(2, "0");

/* The first page of inkconvention.com. */
export default function Cover() {
  const [shown, setShown] = useState(0);
  const step = (by: number) => setShown((now) => (now + by + PHOTOS.length) % PHOTOS.length);

  // Starts again after every change, so a photo someone picked stays a while.
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setTimeout(() => step(1), NEXT_PHOTO_MS);
    return () => clearTimeout(timer);
  }, [shown]);

  useEffect(() => {
    document.title = "Ink Convention";
  }, []);

  return (
    <div className="front">
      <div className="front-screen">
        <SiteTop />

        <main className="front-main">
          <section className="front-photos" aria-label="Photos">
            {PHOTOS.map((photo, index) => (
              <img key={photo} src={photo} alt="" className={index === shown ? "is-shown" : ""} />
            ))}
            <p className="front-more" aria-hidden="true">More<br />than<br />ink.</p>
            <div className="front-steps">
              <span>{two(shown + 1)} / {two(PHOTOS.length)}</span>
              <button type="button" onClick={() => step(-1)} aria-label="Previous photo"><ArrowLeft size={19} /></button>
              <button type="button" onClick={() => step(1)} aria-label="Next photo"><ArrowRight size={19} /></button>
            </div>
          </section>

          <div className="front-text">
            <h1 aria-label="Ink Convention">
              <span aria-hidden="true">INK</span>
              <span aria-hidden="true" className="front-cut" style={{ backgroundImage: `url("${photo3}")` }}>CONVENTION</span>
            </h1>
            <p className="front-words">Tattoo <i>/</i> Art <i>/</i> Culture <i>/</i> Music</p>
            <p className="front-about">
              Everything a tattoo artist needs in one place: your own page, requests,
              bookings, and designs shown on your client’s skin.
            </p>
            <nav className="front-actions" aria-label="Start here">
              <Link className="is-dark" to="/signup">Join free as an artist <ArrowRight size={17} aria-hidden="true" /></Link>
              <Link to="/artists">Find an artist <ArrowRight size={17} aria-hidden="true" /></Link>
              <Link to="/enquiries">Artist log in <ArrowRight size={17} aria-hidden="true" /></Link>
              <Link to="/my-chats">Client? Open my chats <ArrowRight size={17} aria-hidden="true" /></Link>
            </nav>
          </div>
        </main>
      </div>
      <SiteFooter />
    </div>
  );
}
