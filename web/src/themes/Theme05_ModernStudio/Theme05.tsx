import { useEffect, useRef, useState } from "react";
import Lenis from "lenis";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { ArrowLeft, ArrowRight, ArrowUpRight, Award, Camera, Clock, Mail, MapPin, Menu, MessageCircle, Phone, ShieldCheck, Star, Users, X } from "lucide-react";

import type { Photo } from "../../api.ts";
import { photoUrl } from "../../photo.ts";
import { useEndlessScroll } from "../../useEndlessScroll.ts";
import "./Theme05.css";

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

/* Theme 05, Modern Studio. Deep teal-black, ivory type and a bright teal accent.
   A cream About band, a featured-work strip and a stats bar. Only the artist's
   text and photos are shown; the design words are fixed. */
export default function Theme05(props: Props) {
  const { slug, name, city, bio, photos, years, heroTitle, heroText, heroImageId, logoId, aboutPhotoId, contactImageId, styles, awards, contactPhone, contactEmail, address, instagram, hours, onPage, onBook } = props;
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
  const aboutPhoto = aboutPhotoId ?? photos[1]?.id ?? photos[0]?.id ?? null;
  const studioPhoto = contactImageId ?? photos[2]?.id ?? photos[0]?.id ?? null;
  const shownAwards = awards.filter((award) => award.title.trim() !== "");
  const digits = contactPhone.replace(/[^0-9]/g, "");
  const instaHandle = instagram.replace(/^@/, "");
  const title = heroTitle.trim() || name;
  const titleWords = title.split(" ").filter(Boolean);
  const secondTitleLine = titleWords.length > 1 ? titleWords.slice(1).join(" ") : "Studio";
  const yearNow = new Date().getFullYear();

  function go(id: string) {
    const target = root.current?.querySelector<HTMLElement>(`#sec-${id}`);
    if (!target) return;
    setMenuOpen(false);
    onPage(id);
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
        .from(".aw5-nav", { y: -24, opacity: 0, duration: 0.8 })
        .from(".aw5-eyebrow", { y: 18, opacity: 0, duration: 0.7 }, "-=0.3")
        .from(".aw5-title span", { y: "100%", opacity: 0, duration: 1.1, stagger: 0.14 }, "-=0.4")
        .from(".aw5-lead, .aw5-actions > *", { y: 22, opacity: 0, duration: 0.8, stagger: 0.1 }, "-=0.6");

      gsap.fromTo(".aw5-hero-img", { clipPath: "inset(0% 0% 100% 0%)" }, { clipPath: "inset(0% 0% 0% 0%)", duration: 1.5, ease: "power4.inOut" });
      gsap.to(".aw5-hero-img", {
        yPercent: 8,
        ease: "none",
        scrollTrigger: { trigger: ".aw5-hero", start: "top top", end: "bottom top", scrub: true },
      });

      gsap.utils.toArray<HTMLElement>(".aw5-reveal").forEach((node) => {
        gsap.from(node, {
          y: 40,
          opacity: 0,
          duration: 0.9,
          ease: "power3.out",
          scrollTrigger: { trigger: node, start: "top 85%", once: true },
        });
      });

      gsap.utils.toArray<HTMLElement>(".aw5-tile").forEach((tile, index) => {
        gsap.fromTo(tile, { clipPath: "inset(100% 0% 0% 0%)" }, {
          clipPath: "inset(0% 0% 0% 0%)",
          duration: 1,
          delay: index * 0.08,
          ease: "power4.out",
          scrollTrigger: { trigger: ".aw5-track", start: "top 85%", once: true },
        });
      });

      gsap.utils.toArray<HTMLElement>(".aw5-count").forEach((node) => {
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
        onToggle: (self) => el.querySelector(".aw5-nav")?.classList.toggle("is-scrolled", self.isActive),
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
    <div className="aw5" ref={root}>
      <header className="aw5-nav">
        <button type="button" className="aw5-brand" onClick={() => go("home")}>
          {logoId ? <img src={photoUrl(slug, logoId, "large")} alt={name} /> : (
            <>
              <span>{name}<sup>®</sup></span>
              <small>Tattoo atelier</small>
            </>
          )}
        </button>

        <nav className="aw5-links" aria-label="Sections">
          {sections.map((item) => (
            <button key={item.id} type="button" onClick={() => go(item.id)}>{item.label}</button>
          ))}
        </nav>

        <button type="button" className="aw5-cta" onClick={onBook}>
          Book session <ArrowUpRight size={15} aria-hidden="true" />
        </button>

        <button type="button" className="aw5-menu" aria-label="Open menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>
          {menuOpen ? <X size={24} /> : <Menu size={24} />}
        </button>
      </header>

      <div className={`aw5-overlay ${menuOpen ? "is-open" : ""}`} aria-hidden={!menuOpen}>
        <nav>
          {sections.map((item) => (
            <button key={item.id} type="button" onClick={() => go(item.id)}>{item.label}</button>
          ))}
          <button type="button" className="aw5-overlay-book" onClick={onBook}>Book session</button>
        </nav>
      </div>

      <section className="aw5-hero" id="sec-home">
        <div className="aw5-social">
          {instaHandle && <a href={`https://www.instagram.com/${encodeURIComponent(instaHandle)}`} target="_blank" rel="noreferrer" aria-label="Instagram"><Camera size={18} /></a>}
          {digits && <a href={`https://wa.me/${digits}`} target="_blank" rel="noreferrer" aria-label="WhatsApp"><MessageCircle size={18} /></a>}
          {contactEmail.trim() && <a href={`mailto:${contactEmail}`} aria-label="Email"><Mail size={18} /></a>}
        </div>

        <div className="aw5-hero-copy">
          <p className="aw5-eyebrow">Tattoo atelier{city ? ` • ${city}` : ""}</p>
          <h1 className="aw5-title">
            <span className="aw5-l1">{titleWords[0]}</span>
            <span className="aw5-l2">{secondTitleLine}<em className="aw5-dot">.</em></span>
          </h1>
          <p className="aw5-lead">{heroText.trim() || "Bespoke tattoos for modern souls."}</p>
          <div className="aw5-actions">
            <button type="button" className="aw5-btn" onClick={onBook}>Book session <ArrowRight size={16} aria-hidden="true" /></button>
            {photos.length > 0 && <button type="button" className="aw5-btn aw5-btn-line" onClick={() => go("work")}>View my work</button>}
          </div>
        </div>

        <div className="aw5-hero-art" aria-hidden="true">
          <div className="aw5-halo" />
          {heroPhoto && <img className="aw5-hero-img" src={photoUrl(slug, heroPhoto, "large")} alt={name} />}
        </div>

        <div className="aw5-rail" aria-label="Sections">
          {sections.map((item, index) => (
            <button key={item.id} type="button" className={index === 0 ? "is-active" : ""} onClick={() => go(item.id)}>
              {String(index + 1).padStart(2, "0")}
            </button>
          ))}
        </div>
      </section>

      <section className="aw5-stats" aria-label="Studio at a glance">
        <div className="aw5-stat"><Award size={29} aria-hidden="true" /><div><strong>{photos.length > 0 ? `${photos.length}+` : "500+"}</strong><small>Tattoos</small></div></div>
        <div className="aw5-stat"><Users size={29} aria-hidden="true" /><div><strong>{years > 0 ? `${years}+` : "12+"}</strong><small>Years of craft</small></div></div>
        <div className="aw5-stat"><Star size={29} aria-hidden="true" /><div><strong>{styles.length > 0 ? `${styles.length}+` : "20+"}</strong><small>Styles</small></div></div>
        <div className="aw5-stat"><ShieldCheck size={29} aria-hidden="true" /><div><strong className="aw5-safe">100%</strong><small>Safe &amp; hygienic</small></div></div>
      </section>

      {photos.length > 0 && (
        <section className="aw5-work" id="sec-work">
          <div className="aw5-work-head aw5-reveal">
            <p className="aw5-kicker">Selected works</p>
            <h2>Featured<br />Tattoos<span className="aw5-dot">.</span></h2>
            <p className="aw5-bio">A curated collection of our finest work across styles.</p>
            <button type="button" className="aw5-link" onClick={() => go("contact")}>Explore all <ArrowRight size={15} aria-hidden="true" /></button>
          </div>
          <div className="aw5-track-wrap">
            <div className="aw5-track" ref={track}>
              {loop.map((photo, index) => (
                <figure key={`${photo.id}-${index}`} aria-hidden={index >= work.length ? true : undefined} className="aw5-tile">
                  <img src={photoUrl(slug, photo.id)} alt={photo.title || "Tattoo artwork"} loading="lazy" />
                </figure>
              ))}
            </div>
            <div className="aw5-arrows">
              <button type="button" aria-label="Previous" onClick={() => slide(-1)}><ArrowLeft size={18} /></button>
              <button type="button" aria-label="Next" onClick={() => slide(1)}><ArrowRight size={18} /></button>
            </div>
          </div>
        </section>
      )}

      <section className="aw5-about" id="sec-about">
        <div className="aw5-about-art">
          {aboutPhoto && <img src={photoUrl(slug, aboutPhoto, "large")} alt={`${name} at work`} loading="lazy" />}
        </div>
        <div className="aw5-about-copy aw5-reveal">
          <p className="aw5-kicker">About the studio</p>
          <h2>The<br />Studio<span className="aw5-dot">.</span></h2>
          <p className="aw5-bio">{bio || "A creative tattoo studio bringing custom designs, expert artists and a safe, hygienic experience for every tattoo lover."}</p>
          <button type="button" className="aw5-btn aw5-btn-dark" onClick={() => go("contact")}>Learn more <ArrowRight size={16} aria-hidden="true" /></button>
          {shownAwards.length > 0 && (
            <ul className="aw5-awards">
              {shownAwards.map((award, index) => (
                <li key={`${award.title}-${index}`}><Award size={18} aria-hidden="true" /><strong>{award.title}</strong>{award.year && <span>{award.year}</span>}</li>
              ))}
            </ul>
          )}
        </div>
        {studioPhoto && (
          <div className="aw5-studio-art">
            <img src={photoUrl(slug, studioPhoto, "large")} alt="" loading="lazy" />
          </div>
        )}
      </section>

      <section className="aw5-contact" id="sec-contact">
        <div className="aw5-contact-copy aw5-reveal">
          <h2>Book Your<br />Session<span className="aw5-dot">.</span></h2>
          <p className="aw5-bio">Let’s create something timeless together.</p>
        </div>
        <ul className="aw5-details aw5-reveal">
          {(address.trim() || city) && <li><MapPin size={20} aria-hidden="true" />{address.trim() || city}</li>}
          {contactEmail.trim() && <li><Mail size={20} aria-hidden="true" /><a href={`mailto:${contactEmail}`}>{contactEmail}</a></li>}
          {contactPhone.trim() && <li><Phone size={20} aria-hidden="true" /><a href={`tel:${digits}`}>{contactPhone}</a></li>}
          {hours.trim() && <li><Clock size={20} aria-hidden="true" />{hours}</li>}
        </ul>
        <div className="aw5-contact-cta aw5-reveal">
          <button type="button" className="aw5-btn" onClick={onBook}>Book session <ArrowUpRight size={16} aria-hidden="true" /></button>
        </div>
      </section>

      <footer className="aw5-footer">
        <div className="aw5-footer-brand">
          <span>{name}<sup>®</sup></span>
          <small>Tattoo atelier</small>
        </div>
        <nav>
          {sections.map((item) => (
            <button key={item.id} type="button" onClick={() => go(item.id)}>{item.label}</button>
          ))}
        </nav>
        <p className="aw5-copy">© {yearNow} {name}. All rights reserved.</p>
      </footer>
    </div>
  );
}
