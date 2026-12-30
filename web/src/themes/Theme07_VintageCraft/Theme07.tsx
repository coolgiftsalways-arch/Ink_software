import { useEffect, useRef, useState } from "react";
import Lenis from "lenis";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { ArrowLeft, ArrowRight, ArrowUpRight, Camera, Diamond, Layers, Mail, MapPin, Menu, MessageCircle, PenTool, Phone, ShieldCheck, Star, X } from "lucide-react";

import type { Photo } from "../../api.ts";
import { photoUrl } from "../../photo.ts";
import { useEndlessScroll } from "../../useEndlessScroll.ts";
import "./Theme07.css";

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

const TILT = [-3, 2.5, -1.5, 3];

/* Theme 07, light editorial. Warm paper, gold accents, a torn-paper stats strip,
   printed-style photographs and a brush-edged studio picture. Only the artist's text
   and photos are shown; the design words are fixed. */
export default function Theme07(props: Props) {
  const { slug, name, city, bio, photos, heroTitle, heroText, heroImageId, logoId, aboutPhotoId, contactImageId, styles, awards, contactPhone, contactEmail, address, instagram, onBook } = props;
  const root = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const lenisRef = useRef<Lenis | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [filter, setFilter] = useState("All");

  const sections = [
    { id: "home", label: "Home" },
    ...(photos.length > 0 ? [{ id: "work", label: "My Work" }] : []),
    { id: "about", label: "About" },
    { id: "contact", label: "Contact" },
  ];
  const matching = filter === "All" ? photos : photos.filter((photo) => photo.style.toLowerCase() === filter.toLowerCase());
  const work = (matching.length > 0 ? matching : photos).slice(0, 8);
  const loop = work.length > 1 ? [...work, ...work] : work;
  useEndlessScroll(track, work.length);

  const heroPhoto = heroImageId ?? photos[0]?.id ?? null;
  const aboutPhoto = aboutPhotoId ?? photos[1]?.id ?? photos[0]?.id ?? null;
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
      lenisRef.current.scrollTo(target, { offset: -60, duration: 1.2 });
      return;
    }
    target.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function slide(direction: number) {
    track.current?.scrollBy({ left: direction * 300, behavior: "smooth" });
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
        .from(".aw7-nav", { y: -20, opacity: 0, duration: 0.8 })
        .from(".aw7-eyebrow", { y: 16, opacity: 0, duration: 0.7 }, "-=0.3")
        .from(".aw7-title span", { y: "60%", opacity: 0, duration: 1.1, stagger: 0.14 }, "-=0.4")
        .from(".aw7-lead, .aw7-actions > *", { y: 20, opacity: 0, duration: 0.8, stagger: 0.1 }, "-=0.6");

      gsap.fromTo(".aw7-hero-img", { clipPath: "inset(0% 0% 100% 0%)" }, { clipPath: "inset(0% 0% 0% 0%)", duration: 1.6, ease: "power4.inOut" });
      gsap.to(".aw7-hero-img", {
        yPercent: 6,
        ease: "none",
        scrollTrigger: { trigger: ".aw7-hero", start: "top top", end: "bottom top", scrub: true },
      });

      gsap.utils.toArray<HTMLElement>(".aw7-reveal").forEach((node) => {
        gsap.from(node, {
          y: 36,
          opacity: 0,
          duration: 1,
          ease: "power3.out",
          scrollTrigger: { trigger: node, start: "top 85%", once: true },
        });
      });

      gsap.utils.toArray<HTMLElement>(".aw7-tile").forEach((tile, index) => {
        gsap.from(tile, {
          y: 50,
          opacity: 0,
          duration: 1.1,
          delay: index * 0.12,
          ease: "power3.out",
          scrollTrigger: { trigger: ".aw7-gallery", start: "top 85%", once: true },
        });
      });

      gsap.utils.toArray<HTMLElement>(".aw7-count").forEach((node) => {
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
        onToggle: (self) => el.querySelector(".aw7-nav")?.classList.toggle("is-scrolled", self.isActive),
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
    <div className="aw7" ref={root}>
      <header className="aw7-nav">
        <button type="button" className="aw7-brand" onClick={() => go("home")}>
          {logoId ? <img src={photoUrl(slug, logoId, "large")} alt={name} /> : (
            <>
              <Star size={26} aria-hidden="true" />
              <span>
                <strong>{name}<sup>®</sup></strong>
                <small>Tattoo atelier</small>
              </span>
            </>
          )}
        </button>

        <nav className="aw7-links" aria-label="Sections">
          {sections.map((item) => (
            <button key={item.id} type="button" onClick={() => go(item.id)}>{item.label}</button>
          ))}
        </nav>

        <button type="button" className="aw7-cta" onClick={onBook}>
          Book session <ArrowUpRight size={15} aria-hidden="true" />
        </button>

        <button type="button" className="aw7-menu" aria-label="Open menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>
          {menuOpen ? <X size={24} /> : <Menu size={24} />}
        </button>
      </header>

      <div className={`aw7-overlay ${menuOpen ? "is-open" : ""}`} aria-hidden={!menuOpen}>
        <nav>
          {sections.map((item) => (
            <button key={item.id} type="button" onClick={() => go(item.id)}>{item.label}</button>
          ))}
          <button type="button" className="aw7-overlay-book" onClick={onBook}>Book session</button>
        </nav>
      </div>

      <section className="aw7-hero" id="sec-home">
        <div className="aw7-hero-copy">
          <p className="aw7-eyebrow">Tattoo atelier{city ? ` • ${city}` : ""}</p>
          <h1 className="aw7-title">
            <span className="aw7-l1">{titleWords[0]}</span>
            {titleWords.length > 1 && <span className="aw7-l2">{titleWords.slice(1).join(" ")}<em className="aw7-dot">.</em></span>}
          </h1>
          <span className="aw7-mark" aria-hidden="true" />
          {heroText.trim() && <p className="aw7-lead">{heroText}</p>}
          <div className="aw7-actions">
            <button type="button" className="aw7-link" onClick={onBook}>Book session <ArrowRight size={16} aria-hidden="true" /></button>
            {photos.length > 0 && <button type="button" className="aw7-link" onClick={() => go("work")}>View my work</button>}
          </div>
        </div>

        <div className="aw7-hero-art">
          <span className="aw7-shape" aria-hidden="true" />
          <svg className="aw7-sketch" viewBox="0 0 120 140" aria-hidden="true">
            <path d="M70 10 C90 40 30 60 52 90 C70 116 104 96 96 120" fill="none" stroke="#b87519" strokeWidth="1.4" />
            <path d="M20 60 C40 50 54 70 44 88" fill="none" stroke="#b87519" strokeWidth="1.2" />
          </svg>
          {heroPhoto && <img className="aw7-hero-img" src={photoUrl(slug, heroPhoto, "large")} alt={name} />}
        </div>

        <div className="aw7-rail" aria-label="Sections">
          {sections.map((item, index) => (
            <button key={item.id} type="button" className={index === 0 ? "is-active" : ""} onClick={() => go(item.id)}>
              {String(index + 1).padStart(2, "0")}
            </button>
          ))}
        </div>

        <div className="aw7-social">
          {instaHandle && <a href={`https://www.instagram.com/${encodeURIComponent(instaHandle)}`} target="_blank" rel="noreferrer" aria-label="Instagram"><Camera size={18} /></a>}
          {digits && <a href={`https://wa.me/${digits}`} target="_blank" rel="noreferrer" aria-label="WhatsApp"><MessageCircle size={18} /></a>}
          {contactEmail.trim() && <a href={`mailto:${contactEmail}`} aria-label="Email"><Mail size={18} /></a>}
        </div>
      </section>

      <section className="aw7-stats" aria-label="Studio at a glance">
        {styles.length > 0 && <div className="aw7-stat"><Layers size={30} aria-hidden="true" /><div><strong><span className="aw7-count" data-to={styles.length}>{styles.length}</span>+</strong><small>Styles</small></div></div>}
        {photos.length > 0 && <div className="aw7-stat"><Diamond size={30} aria-hidden="true" /><div><strong><span className="aw7-count" data-to={photos.length}>{photos.length}</span>+</strong><small>Work shown</small></div></div>}
        <div className="aw7-stat"><ShieldCheck size={30} aria-hidden="true" /><div><strong className="aw7-safe">Safe</strong><small>&amp; Hygienic</small></div></div>
      </section>

      {photos.length > 0 && (
        <section className="aw7-work" id="sec-work">
          <div className="aw7-work-head aw7-reveal">
            <p className="aw7-kicker">My work</p>
            <p className="aw7-bio">A curated collection of our finest work across styles and concepts.</p>
            {styles.length > 0 && (
              <div className="aw7-filters" role="group" aria-label="Filter by style">
                {["All", ...styles].map((item) => (
                  <button key={item} type="button" aria-pressed={filter === item} onClick={() => setFilter(item)}>{item}</button>
                ))}
              </div>
            )}
            <button type="button" className="aw7-link" onClick={() => go("contact")}>Explore all <ArrowRight size={16} aria-hidden="true" /></button>
          </div>
          <div className="aw7-gallery">
            <div className="aw7-track" ref={track}>
              {loop.map((photo, index) => (
                <figure key={`${photo.id}-${index}`} className="aw7-tile" aria-hidden={index >= work.length ? true : undefined} style={{ "--tilt": `${TILT[index % TILT.length]}deg` } as React.CSSProperties}>
                  <img src={photoUrl(slug, photo.id)} alt={photo.title || "Tattoo artwork"} loading="lazy" />
                </figure>
              ))}
            </div>
            <div className="aw7-arrows">
              <button type="button" aria-label="Previous" onClick={() => slide(-1)}><ArrowLeft size={18} /></button>
              <button type="button" aria-label="Next" onClick={() => slide(1)}><ArrowRight size={18} /></button>
            </div>
          </div>
        </section>
      )}

      <section className="aw7-about" id="sec-about">
        <div className="aw7-about-art">
          {aboutPhoto && <img src={photoUrl(slug, aboutPhoto, "large")} alt={`${name} studio`} loading="lazy" />}
        </div>
        <div className="aw7-about-copy aw7-reveal">
          <p className="aw7-kicker">About the studio</p>
          <h2>The Studio <span>Story</span><span className="aw7-dot">.</span></h2>
          <p className="aw7-bio">{bio || "A creative tattoo studio bringing custom designs, expert artists and a safe, hygienic experience for every tattoo lover."}</p>
          <button type="button" className="aw7-btn" onClick={() => go("contact")}>Learn more <ArrowRight size={16} aria-hidden="true" /></button>
        </div>
        <ul className="aw7-features aw7-reveal">
          <li><PenTool size={28} aria-hidden="true" /><div><strong>Custom designs</strong><small>Made for you.</small></div></li>
          <li><Layers size={28} aria-hidden="true" /><div><strong>All tattoo styles</strong><small>Minimal to realism.</small></div></li>
          <li><ShieldCheck size={28} aria-hidden="true" /><div><strong>Safe &amp; hygienic</strong><small>Professional care.</small></div></li>
          {shownAwards.map((award, index) => (
            <li key={`${award.title}-${index}`}><Star size={28} aria-hidden="true" /><div><strong>{award.title}</strong>{award.year && <small>{award.year}</small>}</div></li>
          ))}
        </ul>
      </section>

      <section className="aw7-contact" id="sec-contact">
        <h2 className="aw7-reveal">Book Your<br />Session<span className="aw7-dot">.</span></h2>
        <ul className="aw7-details aw7-reveal">
          {(address.trim() || city) && <li><MapPin size={22} aria-hidden="true" />{address.trim() || city}</li>}
          {contactPhone.trim() && <li><Phone size={22} aria-hidden="true" /><a href={`tel:${digits}`}>{contactPhone}</a></li>}
          {contactEmail.trim() && <li><Mail size={22} aria-hidden="true" /><a href={`mailto:${contactEmail}`}>{contactEmail}</a></li>}
        </ul>
        <div className="aw7-contact-cta aw7-reveal">
          <button type="button" className="aw7-btn aw7-btn-gold" onClick={onBook}>Book session <ArrowUpRight size={18} aria-hidden="true" /></button>
        </div>
        {contactImageId && <img className="aw7-contact-art" src={photoUrl(slug, contactImageId, "large")} alt="" loading="lazy" />}
      </section>

      <footer className="aw7-footer">
        <div className="aw7-footer-brand">
          <strong>{name}<sup>®</sup></strong>
          <small>Tattoo atelier</small>
        </div>
        <nav>
          {sections.map((item) => (
            <button key={item.id} type="button" onClick={() => go(item.id)}>{item.label}</button>
          ))}
        </nav>
        <div className="aw7-footer-social">
          {digits && <a href={`https://wa.me/${digits}`} target="_blank" rel="noreferrer">WhatsApp <MessageCircle size={16} aria-hidden="true" /></a>}
        </div>
        <p className="aw7-copy">© {yearNow} {name}. All rights reserved.</p>
      </footer>
    </div>
  );
}
