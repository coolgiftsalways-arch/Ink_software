import { useEffect, useRef, useState, type RefObject } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { ScrollToPlugin } from "gsap/ScrollToPlugin";
import { ArrowUpRight, Camera, Clock, Mail, MapPin, Menu, Phone, X } from "lucide-react";

import { rupees, type Photo } from "../../api.ts";
import { photoUrl } from "../../photo.ts";
import "./Theme02.css";

gsap.registerPlugin(ScrollTrigger, ScrollToPlugin);

interface Props {
  slug: string;
  name: string;
  city: string;
  bio: string;
  photos: Photo[];
  reviews: number;
  years: number;
  heroTitle: string;
  heroText: string;
  heroImageId: string | null;
  logoId: string | null;
  aboutPhotoId: string | null;
  contactImageId: string | null;
  styles: string[];
  awards: { title: string; year: string }[];
  contactPhone: string;
  contactEmail: string;
  address: string;
  instagram: string;
  hours: string;
  startingPricePaise: number | null;
  onPage: (page: string) => void;
  onBook: () => void;
  onPhoto: (photo: Photo) => void;
}

/* The parts of a block rise as it comes into view. */
function riseBlocks() {
  gsap.utils.toArray<HTMLElement>(".aw-block").forEach((block) => {
    gsap.from(block.querySelectorAll(".aw-kicker, h2, .aw-bio, .aw-years, .aw-details li, .aw-awards li, .aw-tile"), {
      y: 36,
      opacity: 0,
      duration: 0.9,
      stagger: 0.08,
      ease: "power3.out",
      scrollTrigger: { trigger: block, start: "top 80%", once: true },
    });
  });
}

/* Runs the animations inside `root`. Off for people who ask their device for less motion. */
function useMotion(root: RefObject<HTMLDivElement | null>, animate: (el: HTMLDivElement) => void) {
  useEffect(() => {
    const el = root.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return undefined;
    const ctx = gsap.context(() => animate(el), el);
    return () => ctx.revert();
  }, []);
}

/* Awwads Wing. A cream and maroon single page: Home, My work, the request form
   (pages/Booking.tsx), then About, Awards and Contact (AwwadsWingMore). Only the
   text and the pictures come from the artist. */
export default function AwwadsWing(props: Props) {
  const { slug, name, city, photos, heroTitle, heroText, heroImageId, logoId, styles, awards, startingPricePaise, onBook, onPhoto, onPage } = props;
  const root = useRef<HTMLDivElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const work = photos.slice(0, 6);
  const heroPhoto = heroImageId ?? photos[0]?.id ?? null;
  const hasAwards = awards.some((award) => award.title.trim() !== "");
  const sections = [
    { id: "home", label: "Home" },
    ...(work.length > 0 ? [{ id: "work", label: "My work" }] : []),
    { id: "about", label: "About" },
    ...(hasAwards ? [{ id: "awards", label: "Awards" }] : []),
    { id: "contact", label: "Contact" },
  ];

  function go(id: string) {
    setMenuOpen(false);
    if (id === "booking") {
      onBook();
      return;
    }
    const target = document.getElementById(`sec-${id}`);
    if (!target) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    gsap.to(window, { duration: reduce ? 0 : 1, scrollTo: { y: target }, ease: "power2.inOut" });
  }

  useMotion(root, (el) => {
    gsap.from(".aw-hero-copy > *", { y: 28, opacity: 0, duration: 1, stagger: 0.12, ease: "power3.out" });
    gsap.fromTo(".aw-hero-img", { clipPath: "inset(100% 0% 0% 0%)" }, { clipPath: "inset(0% 0% 0% 0%)", duration: 1.6, ease: "power4.inOut" });
    gsap.to(".aw-hero-img", {
      yPercent: 10,
      ease: "none",
      scrollTrigger: { trigger: ".aw-hero", start: "top top", end: "bottom top", scrub: true },
    });
    riseBlocks();
    ScrollTrigger.create({
      start: 40,
      onToggle: (self) => el.querySelector(".aw-nav")?.classList.toggle("is-scrolled", self.isActive),
    });
  });

  return (
    <div className="aw" ref={root}>
      <header className="aw-nav">
        <button type="button" className="aw-brand" onClick={() => go("home")}>
          {logoId ? <img src={photoUrl(slug, logoId, "large")} alt={name} /> : <span>{name}</span>}
        </button>
        <nav className={`aw-links${menuOpen ? " is-open" : ""}`} aria-label="Sections">
          {sections.map((item) => (
            <button key={item.id} type="button" onClick={() => go(item.id)}>{item.label}</button>
          ))}
        </nav>
        <button type="button" className="aw-burger" aria-label="Menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>
          {menuOpen ? <X size={24} aria-hidden="true" /> : <Menu size={24} aria-hidden="true" />}
        </button>
        <button type="button" className="aw-cta" onClick={onBook}>
          Book a session <ArrowUpRight size={15} aria-hidden="true" />
        </button>
      </header>

      <section className="aw-hero" id="sec-home">
        <div className="aw-hero-copy">
          {city && <p className="aw-kicker">{city}</p>}
          <h1>{heroTitle.trim() || name}</h1>
          {styles.length > 0 && <p className="aw-styles">{styles.join(" · ")}</p>}
          {startingPricePaise && <p className="aw-price">Tattoos from <strong>{rupees(startingPricePaise)}</strong></p>}
          {heroText.trim() && <p className="aw-lead">{heroText}</p>}
          <div className="aw-actions">
            <button type="button" className="aw-btn" onClick={onBook}>Book a session</button>
            {work.length > 0 && <button type="button" className="aw-link" onClick={() => go("work")}>See my work</button>}
          </div>
        </div>
        {heroPhoto && (
          <div className="aw-hero-art">
            <img className="aw-hero-img" src={photoUrl(slug, heroPhoto, "large")} alt="" />
          </div>
        )}
      </section>

      {work.length > 0 && (
        <section className="aw-block aw-work" id="sec-work">
          <div className="aw-head">
            <p className="aw-kicker">My work</p>
            <h2>Recent tattoos</h2>
            {photos.length > work.length && <button type="button" className="aw-link" onClick={() => onPage("work")}>See all {photos.length}</button>}
          </div>
          <div className="aw-grid">
            {work.map((photo) => (
              <figure key={photo.id} className="aw-tile">
                <button type="button" onClick={() => onPhoto(photo)}><img src={photoUrl(slug, photo.id)} alt={photo.title || "Tattoo"} loading="lazy" /></button>
              </figure>
            ))}
          </div>
        </section>
      )}

    </div>
  );
}

/* What comes below the request form. */
export function AwwadsWingMore(props: Props) {
  const { slug, name, city, bio, photos, years, aboutPhotoId, contactImageId, awards, contactPhone, contactEmail, address, instagram, hours, onBook } = props;
  const root = useRef<HTMLDivElement>(null);
  const aboutPhoto = aboutPhotoId ?? photos[1]?.id ?? photos[0]?.id ?? null;
  const shownAwards = awards.filter((award) => award.title.trim() !== "");
  useMotion(root, riseBlocks);

  return (
    <div className="aw aw--more" ref={root}>
      <section className="aw-block aw-about" id="sec-about">
        {aboutPhoto && <img className="aw-portrait" src={photoUrl(slug, aboutPhoto, "large")} alt={name} />}
        <div>
          <p className="aw-kicker">About me</p>
          <h2>About the artist</h2>
          <p className="aw-bio">{bio}</p>
          {years > 0 && <p className="aw-years">{years}+ years of tattooing</p>}
        </div>
      </section>

      {shownAwards.length > 0 && (
        <section className="aw-block aw-awards" id="sec-awards">
          <p className="aw-kicker">Recognition</p>
          <h2>Awards</h2>
          <ul>
            {shownAwards.map((award, index) => (
              <li key={`${award.title}-${index}`}>
                <strong>{award.title}</strong>
                {award.year && <span>{award.year}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="aw-block aw-contact" id="sec-contact">
        {contactImageId && <img className="aw-contact-img" src={photoUrl(slug, contactImageId, "large")} alt="" />}
        <div>
          <p className="aw-kicker">Contact</p>
          <h2>Let’s talk about your tattoo</h2>
          <ul className="aw-details">
            {contactPhone.trim() && <li><Phone size={18} aria-hidden="true" /><a href={`tel:${contactPhone.replace(/[^+0-9]/g, "")}`}>{contactPhone}</a></li>}
            {contactEmail.trim() && <li><Mail size={18} aria-hidden="true" /><a href={`mailto:${contactEmail}`}>{contactEmail}</a></li>}
            {(address.trim() || city) && <li><MapPin size={18} aria-hidden="true" />{address.trim() || city}</li>}
            {hours.trim() && <li><Clock size={18} aria-hidden="true" />{hours}</li>}
            {instagram.trim() && (
              <li><Camera size={18} aria-hidden="true" /><a href={`https://www.instagram.com/${encodeURIComponent(instagram)}`} target="_blank" rel="noreferrer">@{instagram}</a></li>
            )}
          </ul>
          <button type="button" className="aw-btn" onClick={onBook}>Book a session</button>
        </div>
      </section>
    </div>
  );
}
