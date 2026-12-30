import { useEffect, useRef, useState } from "react";
import Lenis from "lenis";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { ScrollToPlugin } from "gsap/ScrollToPlugin";
import { ArrowLeft, ArrowRight, ArrowUpRight, Award, Camera, Clock, Diamond, Mail, MapPin, Menu, MessageCircle, Phone, ShieldCheck, Star, Users, X } from "lucide-react";

import type { Photo } from "../../api.ts";
import { photoUrl } from "../../photo.ts";
import { useEndlessScroll } from "../../useEndlessScroll.ts";
import "./Theme04.css";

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
  onPage: (page: string) => void;
  onBook: () => void;
}

/* Theme 04, Neo Brutalist. Black, ivory and red: a red-accented hero, a full-bleed
   work strip, a cream about band, a three-style picker and a booking block.
   Only the text and the pictures come from the artist. */
export default function Theme04(props: Props) {
  const { slug, name, city, bio, photos, years, heroTitle, heroText, heroImageId, logoId, aboutPhotoId, contactImageId, styles, awards, contactPhone, contactEmail, address, instagram, hours, onBook } = props;
  const root = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const lenisRef = useRef<Lenis | null>(null);
  const [filter, setFilter] = useState("All");
  const [menuOpen, setMenuOpen] = useState(false);

  const sections = [
    { id: "home", label: "Home" },
    ...(photos.length > 0 ? [{ id: "work", label: "My Work" }] : []),
    { id: "about", label: "About" },
    { id: "contact", label: "Contact" },
  ];
  const matching = filter === "All" ? photos : photos.filter((photo) => photo.style.toLowerCase() === filter.toLowerCase());
  const work = (matching.length > 0 ? matching : photos).slice(0, 10);
  const loop = work.length > 1 ? [...work, ...work] : work;
  useEndlessScroll(track, work.length);
  const heroPhoto = heroImageId ?? photos[0]?.id ?? null;
  const aboutPhoto = aboutPhotoId ?? photos[1]?.id ?? photos[0]?.id ?? null;
  const shownAwards = awards.filter((award) => award.title.trim() !== "");
  const digits = contactPhone.replace(/[^0-9]/g, "");
  const title = heroTitle.trim() || name;
  const styleCards = styles
    .slice(0, 3)
    .map((style, index) => ({
      style,
      photo: photos.find((p) => p.style.toLowerCase() === style.toLowerCase())?.id ?? photos[index]?.id ?? null,
    }))
    .filter((card): card is { style: string; photo: string } => card.photo !== null);
  const instaHandle = instagram.replace(/^@/, "");
  const yearNow = new Date().getFullYear();

  function go(id: string) {
    const target = document.getElementById(`sec-${id}`);
    if (!target) return;
    setMenuOpen(false);
    props.onPage(id);
    if (lenisRef.current) {
      lenisRef.current.scrollTo(target, { offset: 0, duration: 1.2 });
      return;
    }
    gsap.to(window, { duration: 1, scrollTo: { y: target }, ease: "power3.inOut" });
  }

  function slide(direction: number) {
    track.current?.scrollBy({ left: direction * 360, behavior: "smooth" });
  }

  useEffect(() => {
    const el = root.current;
    if (!el) return undefined;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    // Smooth scroll: Lenis drives the page, GSAP keeps time with it.
    let tick: ((time: number) => void) | null = null;
    if (!reduce) {
      const lenis = new Lenis({ duration: 1.15, smoothWheel: true, touchMultiplier: 1.4 });
      lenisRef.current = lenis;
      lenis.on("scroll", () => ScrollTrigger.update());
      tick = (time: number) => lenis.raf(time * 1000);
      gsap.ticker.add(tick);
      gsap.ticker.lagSmoothing(0);
    }

    const ctx = gsap.context(() => {
      if (reduce) return;

      const intro = gsap.timeline({ defaults: { ease: "power3.out" } });
      intro
        .from(".aw4-nav", { y: -24, opacity: 0, duration: 0.8 })
        .from(".aw4-eyebrow", { y: 18, opacity: 0, duration: 0.7 }, "-=0.3")
        .from(".aw4-title span", { y: "100%", opacity: 0, duration: 1.1, stagger: 0.14 }, "-=0.4")
        .from(".aw4-lead", { y: 24, opacity: 0, duration: 0.8 }, "-=0.6")
        .from(".aw4-actions > *", { y: 20, opacity: 0, duration: 0.7, stagger: 0.1 }, "-=0.5");

      gsap.fromTo(".aw4-hero-img", { clipPath: "inset(0% 0% 100% 0%)" }, { clipPath: "inset(0% 0% 0% 0%)", duration: 1.5, ease: "power4.inOut" });
      gsap.from(".aw4-ring", { scale: 0.7, opacity: 0, duration: 1.6, ease: "power3.out" });
      gsap.to(".aw4-hero-img", {
        yPercent: 8,
        ease: "none",
        scrollTrigger: { trigger: ".aw4-hero", start: "top top", end: "bottom top", scrub: true },
      });

      gsap.utils.toArray<HTMLElement>(".aw4-block").forEach((block) => {
        gsap.from(block.querySelectorAll(".aw4-kicker, h2, .aw4-bio, .aw4-feature, .aw4-stat, .aw4-field, .aw4-style-card"), {
          y: 40,
          opacity: 0,
          duration: 0.9,
          stagger: 0.08,
          ease: "power3.out",
          scrollTrigger: { trigger: block, start: "top 80%", once: true },
        });
      });

      gsap.utils.toArray<HTMLElement>(".aw4-tile").forEach((tile, index) => {
        gsap.fromTo(tile, { clipPath: "inset(100% 0% 0% 0%)" }, {
          clipPath: "inset(0% 0% 0% 0%)",
          duration: 1,
          delay: index * 0.08,
          ease: "power4.out",
          scrollTrigger: { trigger: ".aw4-track", start: "top 85%", once: true },
        });
      });

      // Counters count up from zero when the About band arrives.
      gsap.utils.toArray<HTMLElement>(".aw4-count").forEach((node) => {
        const to = Number(node.dataset.to ?? 0);
        const counter = { value: 0 };
        gsap.to(counter, {
          value: to,
          duration: 1.5,
          ease: "power2.out",
          scrollTrigger: { trigger: node, start: "top 85%", once: true },
          onUpdate: () => {
            node.textContent = String(Math.round(counter.value));
          },
        });
      });

      ScrollTrigger.create({
        start: 40,
        onToggle: (self) => el.querySelector(".aw4-nav")?.classList.toggle("is-scrolled", self.isActive),
      });
    }, el);

    const refresh = () => ScrollTrigger.refresh();
    window.addEventListener("load", refresh);
    return () => {
      window.removeEventListener("load", refresh);
      ctx.revert();
      if (tick) gsap.ticker.remove(tick);
      gsap.ticker.lagSmoothing(500, 33);
      lenisRef.current?.destroy();
      lenisRef.current = null;
    };
    // The page's sections are fixed for its data; the effect runs once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="aw4" ref={root}>
      <header className="aw4-nav">
        <button type="button" className="aw4-brand" onClick={() => go("home")}>
          {logoId ? <img src={photoUrl(slug, logoId, "large")} alt={name} /> : (
            <>
              <span>{name}<sup>®</sup></span>
              <small>Tattoo atelier</small>
            </>
          )}
        </button>

        <nav className="aw4-links" aria-label="Sections">
          {sections.map((item) => (
            <button key={item.id} type="button" onClick={() => go(item.id)}>{item.label}</button>
          ))}
        </nav>

        <button type="button" className="aw4-cta" onClick={onBook}>
          Book session <ArrowUpRight size={15} aria-hidden="true" />
        </button>

        <button type="button" className="aw4-menu" aria-label="Open menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>
          {menuOpen ? <X size={24} /> : <Menu size={24} />}
        </button>
      </header>

      <div className={`aw4-overlay ${menuOpen ? "is-open" : ""}`} aria-hidden={!menuOpen}>
        <nav>
          {sections.map((item) => (
            <button key={item.id} type="button" onClick={() => go(item.id)}>{item.label}</button>
          ))}
          <button type="button" className="aw4-overlay-book" onClick={onBook}>Book session</button>
        </nav>
      </div>

      <section className="aw4-hero aw4-block" id="sec-home">
        <div className="aw4-social">
          {instaHandle && <a href={`https://www.instagram.com/${encodeURIComponent(instaHandle)}`} target="_blank" rel="noreferrer" aria-label="Instagram"><Camera size={17} /></a>}
          {digits && <a href={`https://wa.me/${digits}`} target="_blank" rel="noreferrer" aria-label="WhatsApp"><MessageCircle size={17} /></a>}
          {contactEmail.trim() && <a href={`mailto:${contactEmail}`} aria-label="Email"><Mail size={17} /></a>}
        </div>

        <div className="aw4-hero-copy">
          <p className="aw4-eyebrow">Tattoo atelier{city ? ` • ${city}` : ""} • Custom ink</p>
          <h1 className="aw4-title">
            <span className="aw4-l1">{title.split(" ")[0]}</span>
            <span className="aw4-l2">{title.split(" ").slice(1).join(" ") || "STUDIO"}</span>
          </h1>
          <p className="aw4-lead">{heroText.trim() || "Bespoke tattoos for modern souls."}</p>
          <div className="aw4-actions">
            <button type="button" className="aw4-btn" onClick={onBook}>Book session <ArrowRight size={16} aria-hidden="true" /></button>
            {photos.length > 0 && <button type="button" className="aw4-btn aw4-btn-line" onClick={() => go("work")}>View my work</button>}
          </div>
        </div>

        <div className="aw4-hero-art">
          <span className="aw4-brush" aria-hidden="true" />
          <span className="aw4-ring" aria-hidden="true" />
          {heroPhoto && <img className="aw4-hero-img" src={photoUrl(slug, heroPhoto, "large")} alt={name} />}
        </div>

        <div className="aw4-rail" aria-label="Sections">
          {sections.map((item, index) => (
            <button key={item.id} type="button" className={index === 0 ? "is-active" : ""} onClick={() => go(item.id)}>
              {String(index + 1).padStart(2, "0")}
            </button>
          ))}
        </div>
      </section>

      {photos.length > 0 && (
        <section className="aw4-block aw4-work" id="sec-work">
          <div className="aw4-work-head">
            <div>
              <p className="aw4-kicker">Selected works</p>
              <h2>My Work<span className="aw4-dot">.</span></h2>
            </div>
            {styles.length > 0 && (
              <div className="aw4-tabs" role="group" aria-label="Filter by style">
                {["All", ...styles].map((item) => (
                  <button key={item} type="button" aria-pressed={filter === item} onClick={() => setFilter(item)}>{item}</button>
                ))}
              </div>
            )}
            <div className="aw4-arrows">
              <button type="button" aria-label="Previous" onClick={() => slide(-1)}><ArrowLeft size={18} /></button>
              <button type="button" aria-label="Next" className="is-red" onClick={() => slide(1)}><ArrowRight size={18} /></button>
            </div>
          </div>
          <div className="aw4-track" ref={track}>
            {loop.map((photo, index) => (
              <figure key={`${photo.id}-${index}`} aria-hidden={index >= work.length ? true : undefined} className="aw4-tile">
                <img src={photoUrl(slug, photo.id)} alt={photo.title || "Tattoo artwork"} loading="lazy" />
              </figure>
            ))}
          </div>
        </section>
      )}

      <section className="aw4-block aw4-about" id="sec-about">
        <div className="aw4-about-art">
          {aboutPhoto && <img src={photoUrl(slug, aboutPhoto, "large")} alt={`${name} at work`} loading="lazy" />}
        </div>
        <div className="aw4-about-copy">
          <p className="aw4-kicker">About the studio</p>
          <h2>The Studio<span className="aw4-dot">.</span></h2>
          <p className="aw4-bio">{bio || "A creative tattoo studio bringing custom designs, expert artists and a safe, hygienic experience for every tattoo lover."}</p>
          <button type="button" className="aw4-btn" onClick={() => go("contact")}>Learn more <ArrowRight size={16} aria-hidden="true" /></button>
        </div>
        <div className="aw4-about-stats">
          {years > 0 && <div className="aw4-stat"><Star size={26} aria-hidden="true" /><div><strong><span className="aw4-count" data-to={years}>{years}</span>+</strong><small>Years</small></div></div>}
          <div className="aw4-stat"><Users size={26} aria-hidden="true" /><div><strong><span className="aw4-count" data-to={styles.length}>{styles.length}</span>+</strong><small>Styles</small></div></div>
          <div className="aw4-stat"><Diamond size={26} aria-hidden="true" /><div><strong><span className="aw4-count" data-to={photos.length}>{photos.length}</span>+</strong><small>Works shown</small></div></div>
          <ul className="aw4-features">
            <li className="aw4-feature"><ShieldCheck size={20} aria-hidden="true" />Hygienic &amp; safe</li>
            <li className="aw4-feature"><Diamond size={20} aria-hidden="true" />Custom designs</li>
            <li className="aw4-feature"><Users size={20} aria-hidden="true" />Experienced artists</li>
          </ul>
          {shownAwards.length > 0 && (
            <ul className="aw4-awards">
              {shownAwards.map((award, index) => (
                <li key={`${award.title}-${index}`}><Award size={18} aria-hidden="true" /><strong>{award.title}</strong>{award.year && <span>{award.year}</span>}</li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {styleCards.length > 0 && (
        <section className="aw4-block aw4-styles" id="sec-styles">
          <div className="aw4-styles-head">
            <h2>Pick your<br /><span>tattoo style</span><span className="aw4-dot">.</span></h2>
            <p className="aw4-bio">From minimal to realism, we bring your ideas to life.</p>
            <button type="button" className="aw4-link" onClick={() => go("contact")}>Explore all <ArrowRight size={16} aria-hidden="true" /></button>
          </div>
          <div className="aw4-style-cards">
            {styleCards.map((card) => (
              <figure key={card.style} className="aw4-style-card">
                <img src={photoUrl(slug, card.photo)} alt={card.style} loading="lazy" />
                <figcaption>{card.style}</figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}

      <section className="aw4-block aw4-contact" id="sec-contact">
        <div className="aw4-contact-head">
          <h2>Book your<br /><span>session</span><span className="aw4-dot">.</span></h2>
          <p className="aw4-bio">Let’s create something timeless together.</p>
          <ul className="aw4-details">
            {(address.trim() || city) && <li><MapPin size={18} aria-hidden="true" />{address.trim() || city}</li>}
            {contactPhone.trim() && <li><Phone size={18} aria-hidden="true" /><a href={`tel:${digits}`}>{contactPhone}</a></li>}
            {contactEmail.trim() && <li><Mail size={18} aria-hidden="true" /><a href={`mailto:${contactEmail}`}>{contactEmail}</a></li>}
            {hours.trim() && <li><Clock size={18} aria-hidden="true" />{hours}</li>}
          </ul>
        </div>
        <form className="aw4-form" onSubmit={(event) => { event.preventDefault(); onBook(); }}>
          <div className="aw4-row">
            <label className="aw4-field"><span>Full name</span><input type="text" name="name" autoComplete="name" /></label>
            <label className="aw4-field"><span>Phone number</span><input type="tel" name="phone" autoComplete="tel" /></label>
          </div>
          <label className="aw4-field"><span>Email</span><input type="email" name="email" autoComplete="email" /></label>
          <label className="aw4-field"><span>Tattoo description</span><textarea name="message" rows={4} /></label>
          <button type="submit" className="aw4-send">Send request <ArrowRight size={16} aria-hidden="true" /></button>
        </form>
        {contactImageId && (
          <div className="aw4-contact-art">
            <img src={photoUrl(slug, contactImageId, "large")} alt="" loading="lazy" />
          </div>
        )}
      </section>

      <footer className="aw4-footer">
        <div className="aw4-footer-brand">
          <span>{name}<sup>®</sup></span>
          <small>Tattoo atelier</small>
        </div>
        <nav>
          {sections.map((item) => (
            <button key={item.id} type="button" onClick={() => go(item.id)}>{item.label}</button>
          ))}
        </nav>
        <div className="aw4-footer-social">
          {instaHandle && <a href={`https://www.instagram.com/${encodeURIComponent(instaHandle)}`} target="_blank" rel="noreferrer" aria-label="Instagram"><Camera size={17} /></a>}
          {digits && <a href={`https://wa.me/${digits}`} target="_blank" rel="noreferrer" aria-label="WhatsApp"><MessageCircle size={17} /></a>}
          {contactEmail.trim() && <a href={`mailto:${contactEmail}`} aria-label="Email"><Mail size={17} /></a>}
        </div>
        <p className="aw4-copy">© {yearNow} {name}. All rights reserved.</p>
      </footer>
    </div>
  );
}
