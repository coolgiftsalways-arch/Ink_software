import { useEffect, useRef, useState } from "react";
import Lenis from "lenis";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { ArrowLeft, ArrowRight, ArrowUpRight, Award, Camera, Clock, Diamond, Mail, MapPin, Menu, MessageCircle, PenTool, Phone, ShieldCheck, Star, Users, X } from "lucide-react";

import type { Photo } from "../../api.ts";
import { photoUrl } from "../../photo.ts";
import { useEndlessScroll } from "../../useEndlessScroll.ts";
import "./Theme06.css";

gsap.registerPlugin(ScrollTrigger);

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

/* Theme 06, dark studio with an amber accent. A round hero portrait, a skewed
   featured strip, a torn cream About band and a corner-framed booking block.
   Only the artist's text and photos are shown; the design words are fixed. */
export default function Theme06(props: Props) {
  const { slug, name, city, bio, photos, years, heroTitle, heroText, heroImageId, logoId, contactImageId, styles, awards, contactPhone, contactEmail, address, instagram, hours, onBook } = props;
  const root = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const lenisRef = useRef<Lenis | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  const sections = [
    { id: "home", label: "Home" },
    ...(photos.length > 0 ? [{ id: "work", label: "My Work" }] : []),
    { id: "about", label: "About" },
    { id: "contact", label: "Contact" },
  ];
  const work = photos.slice(0, 10);
  const loop = work.length > 1 ? [...work, ...work] : work;
  useEndlessScroll(track, work.length);
  const heroPhoto = heroImageId ?? photos[0]?.id ?? null;
  const studioPhoto = contactImageId ?? photos[2]?.id ?? photos[0]?.id ?? null;
  const shownAwards = awards.filter((award) => award.title.trim() !== "");
  const digits = contactPhone.replace(/[^0-9]/g, "");
  const instaHandle = instagram.replace(/^@/, "");
  const title = heroTitle.trim() || name;
  const titleWords = title.split(" ");
  const yearNow = new Date().getFullYear();

  function go(id: string) {
    const target = document.getElementById(`sec-${id}`);
    if (!target) return;
    setMenuOpen(false);
    if (lenisRef.current) {
      lenisRef.current.scrollTo(target, { offset: 0, duration: 1.2 });
      return;
    }
    target.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function slide(direction: number) {
    track.current?.scrollBy({ left: direction * 320, behavior: "smooth" });
  }

  useEffect(() => {
    const el = root.current;
    if (!el) return undefined;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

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

      gsap.timeline({ defaults: { ease: "power3.out" } })
        .from(".aw6-nav", { y: -24, opacity: 0, duration: 0.8 })
        .from(".aw6-title span", { y: "100%", opacity: 0, duration: 1.1, stagger: 0.14 }, "-=0.4")
        .from(".aw6-lead, .aw6-actions > *", { y: 22, opacity: 0, duration: 0.8, stagger: 0.1 }, "-=0.6");

      gsap.fromTo(".aw6-hero-img", { clipPath: "circle(0% at 50% 40%)" }, { clipPath: "circle(75% at 50% 40%)", duration: 1.6, ease: "power4.inOut" });
      gsap.to(".aw6-hero-img", {
        yPercent: 8,
        ease: "none",
        scrollTrigger: { trigger: ".aw6-hero", start: "top top", end: "bottom top", scrub: true },
      });

      gsap.utils.toArray<HTMLElement>(".aw6-reveal").forEach((node) => {
        gsap.from(node, {
          y: 40,
          opacity: 0,
          duration: 0.9,
          ease: "power3.out",
          scrollTrigger: { trigger: node, start: "top 85%", once: true },
        });
      });

      gsap.utils.toArray<HTMLElement>(".aw6-tile").forEach((tile, index) => {
        gsap.fromTo(tile, { clipPath: "inset(100% 0% 0% 0%)" }, {
          clipPath: "inset(0% 0% 0% 0%)",
          duration: 1,
          delay: index * 0.08,
          ease: "power4.out",
          scrollTrigger: { trigger: ".aw6-track", start: "top 85%", once: true },
        });
      });

      gsap.utils.toArray<HTMLElement>(".aw6-count").forEach((node) => {
        const to = Number(node.dataset.to ?? 0);
        const counter = { value: 0 };
        gsap.to(counter, {
          value: to,
          duration: 1.5,
          ease: "power2.out",
          scrollTrigger: { trigger: node, start: "top 90%", once: true },
          onUpdate: () => {
            node.textContent = String(Math.round(counter.value));
          },
        });
      });

      ScrollTrigger.create({
        start: 40,
        onToggle: (self) => el.querySelector(".aw6-nav")?.classList.toggle("is-scrolled", self.isActive),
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
    // The page sections follow the artist's data; the effect runs once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="aw6" ref={root}>
      <header className="aw6-nav">
        <button type="button" className="aw6-brand" onClick={() => go("home")}>
          {logoId ? <img src={photoUrl(slug, logoId, "large")} alt={name} /> : (
            <>
              <span>{name}<sup>®</sup></span>
              <small>Tattoo atelier</small>
            </>
          )}
        </button>

        <nav className="aw6-links" aria-label="Sections">
          {sections.map((item) => (
            <button key={item.id} type="button" onClick={() => go(item.id)}>{item.label}</button>
          ))}
        </nav>

        <button type="button" className="aw6-cta" onClick={onBook}>
          Book session <ArrowUpRight size={15} aria-hidden="true" />
        </button>

        <button type="button" className="aw6-menu" aria-label="Open menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>
          {menuOpen ? <X size={24} /> : <Menu size={24} />}
        </button>
      </header>

      <div className={`aw6-overlay ${menuOpen ? "is-open" : ""}`} aria-hidden={!menuOpen}>
        <nav>
          {sections.map((item) => (
            <button key={item.id} type="button" onClick={() => go(item.id)}>{item.label}</button>
          ))}
          <button type="button" className="aw6-overlay-book" onClick={onBook}>Book session</button>
        </nav>
      </div>

      <section className="aw6-hero" id="sec-home">
        <div className="aw6-side">
          <p>Tattoo atelier{city ? ` • ${city}` : ""}</p>
        </div>

        <div className="aw6-hero-art">
          {heroPhoto && <img className="aw6-hero-img" src={photoUrl(slug, heroPhoto, "large")} alt={name} />}
        </div>

        <div className="aw6-hero-copy">
          <h1 className="aw6-title">
            <span className="aw6-l1">{titleWords[0]}</span>
            <span className="aw6-l2">{titleWords.slice(1).join(" ") || " "}<em className="aw6-dot">.</em></span>
          </h1>
          {heroText.trim() && <p className="aw6-lead">{heroText}</p>}
          <div className="aw6-actions">
            <button type="button" className="aw6-btn" onClick={onBook}>Book session <ArrowRight size={16} aria-hidden="true" /></button>
            {photos.length > 0 && <button type="button" className="aw6-btn aw6-btn-line" onClick={() => go("work")}>View my work</button>}
          </div>
        </div>

        <div className="aw6-rail" aria-label="Sections">
          {sections.map((item, index) => (
            <button key={item.id} type="button" className={index === 0 ? "is-active" : ""} onClick={() => go(item.id)}>
              {String(index + 1).padStart(2, "0")}
            </button>
          ))}
        </div>

        <div className="aw6-social">
          {instaHandle && <a href={`https://www.instagram.com/${encodeURIComponent(instaHandle)}`} target="_blank" rel="noreferrer" aria-label="Instagram"><Camera size={18} /></a>}
          {digits && <a href={`https://wa.me/${digits}`} target="_blank" rel="noreferrer" aria-label="WhatsApp"><MessageCircle size={18} /></a>}
          {contactEmail.trim() && <a href={`mailto:${contactEmail}`} aria-label="Email"><Mail size={18} /></a>}
        </div>
      </section>

      <section className="aw6-stats" aria-label="Studio at a glance">
        {years > 0 && <div className="aw6-stat"><Star size={28} aria-hidden="true" /><div><strong><span className="aw6-count" data-to={years}>{years}</span>+</strong><small>Years</small></div></div>}
        {styles.length > 0 && <div className="aw6-stat"><Diamond size={28} aria-hidden="true" /><div><strong><span className="aw6-count" data-to={styles.length}>{styles.length}</span>+</strong><small>Styles</small></div></div>}
        {photos.length > 0 && <div className="aw6-stat"><Camera size={28} aria-hidden="true" /><div><strong><span className="aw6-count" data-to={photos.length}>{photos.length}</span>+</strong><small>Works shown</small></div></div>}
        <div className="aw6-stat"><ShieldCheck size={28} aria-hidden="true" /><div><strong className="aw6-safe">Safe</strong><small>&amp; Hygienic</small></div></div>
      </section>

      {photos.length > 0 && (
        <section className="aw6-work" id="sec-work">
          <div className="aw6-work-head aw6-reveal">
            <p className="aw6-kicker">Selected works</p>
            <h2>Featured<br />Tattoos<span className="aw6-dot">.</span></h2>
            <p className="aw6-bio">A curated collection of our finest work across styles.</p>
            <button type="button" className="aw6-link" onClick={() => go("contact")}>Explore all <ArrowRight size={15} aria-hidden="true" /></button>
          </div>
          <div className="aw6-track-wrap">
            <div className="aw6-track" ref={track}>
              {loop.map((photo, index) => (
                <figure key={`${photo.id}-${index}`} aria-hidden={index >= work.length ? true : undefined} className="aw6-tile">
                  <img src={photoUrl(slug, photo.id)} alt={photo.title || "Tattoo artwork"} loading="lazy" />
                </figure>
              ))}
            </div>
            <div className="aw6-arrows">
              <button type="button" aria-label="Next" onClick={() => slide(1)}><ArrowRight size={18} /></button>
              <button type="button" aria-label="Previous" onClick={() => slide(-1)}><ArrowLeft size={18} /></button>
            </div>
          </div>
        </section>
      )}

      <section className="aw6-about" id="sec-about">
        <div className="aw6-about-art">
          {studioPhoto && <img src={photoUrl(slug, studioPhoto, "large")} alt="" loading="lazy" />}
        </div>
        <div className="aw6-about-copy aw6-reveal">
          <p className="aw6-kicker">About {name}</p>
          <h2>More than<br /><span>ink.</span></h2>
          <p className="aw6-bio">{bio || "A creative tattoo studio bringing custom designs, expert artists and a safe, hygienic experience for every tattoo lover."}</p>
          <button type="button" className="aw6-btn aw6-btn-dark" onClick={() => go("contact")}>Learn more <ArrowRight size={16} aria-hidden="true" /></button>
        </div>
        <ul className="aw6-features aw6-reveal">
          <li><PenTool size={26} aria-hidden="true" /><div><strong>Custom designs</strong><small>Tailored to you</small></div></li>
          <li><Users size={26} aria-hidden="true" /><div><strong>Expert artists</strong><small>Skilled &amp; experienced</small></div></li>
          <li><ShieldCheck size={26} aria-hidden="true" /><div><strong>Safe &amp; hygienic</strong><small>Studio grade care</small></div></li>
          {shownAwards.map((award, index) => (
            <li key={`${award.title}-${index}`}><Award size={26} aria-hidden="true" /><div><strong>{award.title}</strong>{award.year && <small>{award.year}</small>}</div></li>
          ))}
        </ul>
      </section>

      <section className="aw6-contact" id="sec-contact">
        <h2 className="aw6-script aw6-reveal">Book Your Session</h2>
        <ul className="aw6-details aw6-reveal">
          {(address.trim() || city) && <li><MapPin size={20} aria-hidden="true" />{address.trim() || city}</li>}
          {contactEmail.trim() && <li><Mail size={20} aria-hidden="true" /><a href={`mailto:${contactEmail}`}>{contactEmail}</a></li>}
          {contactPhone.trim() && <li><Phone size={20} aria-hidden="true" /><a href={`tel:${digits}`}>{contactPhone}</a></li>}
          {hours.trim() && <li><Clock size={20} aria-hidden="true" />{hours}</li>}
        </ul>
        <div className="aw6-contact-cta aw6-reveal">
          <button type="button" className="aw6-btn" onClick={onBook}>Book session <ArrowRight size={16} aria-hidden="true" /></button>
        </div>
      </section>

      <footer className="aw6-footer">
        <div className="aw6-footer-brand">
          <span>{name}<sup>®</sup></span>
          <small>Tattoo atelier</small>
        </div>
        <nav>
          {sections.map((item) => (
            <button key={item.id} type="button" onClick={() => go(item.id)}>{item.label}</button>
          ))}
        </nav>
        <p className="aw6-copy">© {yearNow} {name}. All rights reserved.</p>
      </footer>
    </div>
  );
}
