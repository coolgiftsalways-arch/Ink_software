import { useEffect, useMemo, useRef, useState } from "react";
import Lenis from "lenis";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { ScrollToPlugin } from "gsap/ScrollToPlugin";
import {
  ArrowLeft, ArrowRight, ArrowUpRight, Camera, Clock, Gem, Layers,
  Mail, MapPin, Menu, MessageCircle, ShieldCheck, X
} from "lucide-react";
import type { Photo } from "../../api.ts";
import { photoUrl } from "../../photo.ts";
import { useEndlessScroll } from "../../useEndlessScroll.ts";
import "./Theme03.css";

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

export default function Theme03(props: Props) {
  const {
    slug, name, city, bio, photos, years, heroTitle, heroText,
    heroImageId, logoId, aboutPhotoId, styles, awards,
    contactPhone, contactEmail, address, instagram, hours, onBook
  } = props;

  const root = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const cursor = useRef<HTMLDivElement>(null);
  const lenisRef = useRef<Lenis | null>(null);
  const [filter, setFilter] = useState("All");
  const [menuOpen, setMenuOpen] = useState(false);
  const [active, setActive] = useState("home");

  const sections = [
    { id: "home", label: "Home" },
    ...(photos.length ? [{ id: "work", label: "My Work" }] : []),
    { id: "about", label: "About" },
    { id: "contact", label: "Contact" }
  ];

  const availableStyles = useMemo(
    () => ["All", ...Array.from(new Set(styles.filter(Boolean)))],
    [styles]
  );
  const matching = filter === "All"
    ? photos
    : photos.filter((photo) => photo.style?.toLowerCase() === filter.toLowerCase());
  const work = matching.slice(0, 12);
  /* The strip only repeats its photos, and only moves on its own, when there are enough
     to fill the screen. With fewer, the same picture would show twice side by side. */
  const endless = work.length >= 8;
  const loop = endless ? [...work, ...work] : work;
  useEndlessScroll(track, endless ? work.length : 0);
  const heroPhoto = heroImageId ?? photos[0]?.id ?? null;
  const aboutPhoto = aboutPhotoId ?? photos[1]?.id ?? photos[0]?.id ?? null;
  const shownAwards = awards.filter((award) => award.title.trim());
  const digits = contactPhone.replace(/\D/g, "");
  const title = heroTitle.trim() || name;
  const [firstWord, ...restWords] = title.split(" ");

  function go(id: string) {
    const target = document.getElementById(`sec-${id}`);
    if (!target) return;
    setMenuOpen(false);
    setActive(id);
    if (lenisRef.current) {
      lenisRef.current.scrollTo(target, { offset: 0, duration: 1.25 });
    } else {
      gsap.to(window, {
        duration: 1.1,
        scrollTo: { y: target, offsetY: 0 },
        ease: "power3.inOut"
      });
    }
  }

  function slide(direction: number) {
    track.current?.scrollBy({ left: direction * 360, behavior: "smooth" });
  }

  useEffect(() => {
    const el = root.current;
    if (!el) return;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let lenis: Lenis | null = null;
    let rafCallback: ((time: number) => void) | null = null;

    if (!reduceMotion) {
      lenis = new Lenis({
        duration: 1.15,
        smoothWheel: true,
        touchMultiplier: 1.35,
        wheelMultiplier: 0.9
      });
      lenisRef.current = lenis;
      lenis.on("scroll", ScrollTrigger.update);
      rafCallback = (time: number) => lenis?.raf(time * 1000);
      gsap.ticker.add(rafCallback);
      gsap.ticker.lagSmoothing(0);
    }

    const cursorEl = cursor.current;
    const finePointer = window.matchMedia("(pointer: fine)").matches && !reduceMotion;
    const moveX = cursorEl ? gsap.quickTo(cursorEl, "x", { duration: 0.35, ease: "power3" }) : null;
    const moveY = cursorEl ? gsap.quickTo(cursorEl, "y", { duration: 0.35, ease: "power3" }) : null;
    const onMouseMove = (event: MouseEvent) => {
      moveX?.(event.clientX);
      moveY?.(event.clientY);
    };
    if (finePointer) window.addEventListener("mousemove", onMouseMove);

    const cleanupFunctions: Array<() => void> = [];

    const ctx = gsap.context(() => {
      if (reduceMotion) return;

      const intro = gsap.timeline({ defaults: { ease: "power3.out" } });
      intro
        .from(".aw3-nav", { y: -28, opacity: 0, duration: 0.8 })
        .from(".aw3-eyebrow", { y: 18, opacity: 0, duration: 0.65 }, "-=0.35")
        .from(".aw3-title-line", { yPercent: 110, opacity: 0, duration: 1.05, stagger: 0.13 }, "-=0.35")
        .from(".aw3-lead", { y: 24, opacity: 0, duration: 0.7 }, "-=0.55")
        .from(".aw3-actions > *", { y: 18, opacity: 0, duration: 0.65, stagger: 0.1 }, "-=0.4");

      gsap.fromTo(".aw3-hero-img",
        { clipPath: "inset(100% 0 0 0)", scale: 1.08 },
        { clipPath: "inset(0% 0 0 0)", scale: 1, duration: 1.7, ease: "power4.inOut", delay: 0.15 }
      );
      gsap.from(".aw3-ring", {
        scale: 0.72, opacity: 0, duration: 1.5, ease: "power3.out", delay: 0.2
      });
      gsap.to(".aw3-hero-img", {
        yPercent: 9,
        ease: "none",
        scrollTrigger: { trigger: ".aw3-hero", start: "top top", end: "bottom top", scrub: true }
      });
      gsap.to(".aw3-ring", {
        rotate: 18,
        ease: "none",
        scrollTrigger: { trigger: ".aw3-hero", start: "top top", end: "bottom top", scrub: true }
      });

      gsap.utils.toArray<HTMLElement>(".aw3-reveal").forEach((node) => {
        gsap.from(node, {
          y: 42, opacity: 0, duration: 0.9, ease: "power3.out",
          scrollTrigger: { trigger: node, start: "top 86%", once: true }
        });
      });

      gsap.utils.toArray<HTMLElement>(".aw3-tile").forEach((tile, index) => {
        gsap.fromTo(tile,
          { clipPath: "inset(100% 0 0 0)", y: 24 },
          {
            clipPath: "inset(0% 0 0 0)", y: 0, duration: 1.05,
            delay: index * 0.07, ease: "power4.out",
            scrollTrigger: { trigger: ".aw3-track", start: "top 88%", once: true }
          }
        );
      });

      gsap.from(".aw3-about-art img", {
        y: 70, scale: 1.08, opacity: 0, duration: 1.2, ease: "power3.out",
        scrollTrigger: { trigger: ".aw3-about", start: "top 70%", once: true }
      });
      gsap.to(".aw3-about-art img", {
        yPercent: -7, ease: "none",
        scrollTrigger: { trigger: ".aw3-about", start: "top bottom", end: "bottom top", scrub: true }
      });

      gsap.utils.toArray<HTMLElement>(".aw3-count").forEach((node) => {
        const target = Number(node.dataset.to ?? 0);
        const counter = { value: 0 };
        gsap.to(counter, {
          value: target, duration: 1.6, ease: "power2.out",
          scrollTrigger: { trigger: node, start: "top 88%", once: true },
          onUpdate: () => { node.textContent = String(Math.round(counter.value)); }
        });
      });

      sections.forEach((section) => {
        ScrollTrigger.create({
          trigger: `#sec-${section.id}`,
          start: "top 55%",
          end: "bottom 55%",
          onToggle: (self) => { if (self.isActive) setActive(section.id); }
        });
      });

      ScrollTrigger.create({
        start: 40,
        onToggle: (self) => {
          el.querySelector(".aw3-nav")?.classList.toggle("is-scrolled", self.isActive);
        }
      });

      if (finePointer) {
        gsap.utils.toArray<HTMLElement>(".aw3-magnetic").forEach((button) => {
          const onMove = (event: MouseEvent) => {
            const rect = button.getBoundingClientRect();
            const x = event.clientX - rect.left - rect.width / 2;
            const y = event.clientY - rect.top - rect.height / 2;
            gsap.to(button, { x: x * 0.12, y: y * 0.16, duration: 0.35, ease: "power3.out" });
          };
          const onLeave = () => gsap.to(button, { x: 0, y: 0, duration: 0.55, ease: "elastic.out(1, 0.4)" });
          button.addEventListener("mousemove", onMove);
          button.addEventListener("mouseleave", onLeave);
          cleanupFunctions.push(() => {
            button.removeEventListener("mousemove", onMove);
            button.removeEventListener("mouseleave", onLeave);
          });
        });
      }
    }, el);

    const refresh = () => ScrollTrigger.refresh();
    window.addEventListener("load", refresh);
    const refreshTimer = window.setTimeout(refresh, 300);

    return () => {
      window.removeEventListener("load", refresh);
      window.clearTimeout(refreshTimer);
      if (finePointer) window.removeEventListener("mousemove", onMouseMove);
      cleanupFunctions.forEach((cleanup) => cleanup());
      ctx.revert();
      if (rafCallback) gsap.ticker.remove(rafCallback);
      gsap.ticker.lagSmoothing(500, 33);
      lenis?.destroy();
      lenisRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="aw3" ref={root}>
      <div className="aw3-grain" aria-hidden="true" />
      <div className="aw3-cursor" ref={cursor} aria-hidden="true">VIEW</div>

      <header className="aw3-nav">
        <button type="button" className="aw3-brand" onClick={() => go("home")} aria-label={`${name} home`}>
          {logoId ? (
            <img src={photoUrl(slug, logoId, "large")} alt={name} />
          ) : (
            <>
              <span>{name}<sup>®</sup></span>
              <small>Tattoo atelier</small>
            </>
          )}
        </button>

        <nav className="aw3-links" aria-label="Main navigation">
          {sections.map((item) => (
            <button
              key={item.id}
              type="button"
              className={active === item.id ? "is-active" : ""}
              onClick={() => go(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <button type="button" className="aw3-cta aw3-magnetic" onClick={onBook}>
          Book session <ArrowUpRight size={15} />
        </button>

        <button
          type="button"
          className="aw3-menu"
          aria-label={menuOpen ? "Close menu" : "Open menu"}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((value) => !value)}
        >
          {menuOpen ? <X size={25} /> : <Menu size={25} />}
        </button>
      </header>

      <div className={`aw3-overlay ${menuOpen ? "is-open" : ""}`} aria-hidden={!menuOpen}>
        <nav aria-label="Mobile navigation">
          {sections.map((item, index) => (
            <button
              key={item.id}
              type="button"
              onClick={() => go(item.id)}
              style={{ transitionDelay: `${index * 0.08}s` }}
            >
              {item.label}
            </button>
          ))}
          <button type="button" className="aw3-overlay-book" onClick={() => { setMenuOpen(false); onBook(); }}>
            Book session <ArrowUpRight size={16} />
          </button>
        </nav>
      </div>

      <main>
        <section className="aw3-hero" id="sec-home">
          <div className="aw3-social">
            {instagram.trim() && (
              <a href={`https://www.instagram.com/${encodeURIComponent(instagram.replace(/^@/, ""))}`} target="_blank" rel="noreferrer" aria-label="Instagram">
                <Camera size={18} />
              </a>
            )}
            {digits && (
              <a href={`https://wa.me/${digits}`} target="_blank" rel="noreferrer" aria-label="WhatsApp">
                <MessageCircle size={18} />
              </a>
            )}
            {contactEmail.trim() && (
              <a href={`mailto:${contactEmail}`} aria-label="Email"><Mail size={18} /></a>
            )}
          </div>

          <div className="aw3-hero-copy">
            <p className="aw3-eyebrow">
              Tattoo atelier <i /> {city || "India"} <i /> {years > 0 ? `Est. ${new Date().getFullYear() - years}` : "Custom ink"}
            </p>
            <h1 className="aw3-title">
              <span className="aw3-title-line aw3-l1">{firstWord}</span>
              {restWords.length > 0 && <span className="aw3-title-line aw3-l2">{restWords.join(" ")}</span>}
            </h1>
            <p className="aw3-lead">{heroText.trim() || "Bespoke tattoos for modern souls."}</p>
            <div className="aw3-actions">
              <button type="button" className="aw3-btn aw3-magnetic" onClick={onBook}>
                Book session <ArrowUpRight size={16} />
              </button>
              {photos.length > 0 && (
                <button type="button" className="aw3-btn aw3-btn-line aw3-magnetic" onClick={() => go("work")}>
                  View my work
                </button>
              )}
            </div>
          </div>

          <div className="aw3-hero-art">
            <span className="aw3-ring" aria-hidden="true" />
            <span className="aw3-ring aw3-ring-inner" aria-hidden="true" />
            <svg className="aw3-stroke" viewBox="0 0 500 330" preserveAspectRatio="none" aria-hidden="true">
              <path d="M0 235 C90 140 150 295 255 205 C340 130 390 190 500 90 L500 330 L0 330Z" />
              <path d="M15 270 C120 190 180 310 290 235 C370 180 420 205 500 150" />
            </svg>
            {heroPhoto && (
              <img className="aw3-hero-img" src={photoUrl(slug, heroPhoto, "large")} alt={`${name} tattoo artist`} />
            )}
            <div className="aw3-hero-side-note">ART<br />CULTURE<br />INK</div>
          </div>

          <div className="aw3-dots" aria-label="Section progress">
            {sections.map((item, index) => (
              <button
                key={item.id}
                type="button"
                className={active === item.id ? "is-active" : ""}
                aria-label={`Go to ${item.label}`}
                onClick={() => go(item.id)}
              >
                <span>{String(index + 1).padStart(2, "0")}</span>
              </button>
            ))}
          </div>
          <div className="aw3-scroll-note">Scroll to explore <span /></div>
        </section>

        {photos.length > 0 && (
          <section className="aw3-work aw3-section" id="sec-work">
            <div className="aw3-work-head aw3-reveal">
              <div className="aw3-work-title">
                <p className="aw3-kicker">02 / My work</p>
                <h2><span>Selected</span><em>Works</em></h2>
              </div>
              <div className="aw3-tabs" role="group" aria-label="Filter portfolio by tattoo style">
                {availableStyles.map((item) => (
                  <button
                    key={item}
                    type="button"
                    aria-pressed={filter === item}
                    onClick={() => setFilter(item)}
                  >
                    {item}
                  </button>
                ))}
              </div>
              <div className="aw3-arrows">
                <button type="button" aria-label="Previous works" onClick={() => slide(-1)}><ArrowLeft size={18} /></button>
                <button type="button" className="is-teal" aria-label="Next works" onClick={() => slide(1)}><ArrowRight size={18} /></button>
              </div>
            </div>

            <div className="aw3-track-wrap">
              <div className="aw3-track" ref={track}>
                {loop.length ? loop.map((photo, index) => (
                  <figure key={`${photo.id}-${index}`} aria-hidden={index >= work.length ? true : undefined} className="aw3-tile">
                    <img src={photoUrl(slug, photo.id, "small")} alt={photo.title || `${photo.style || "Tattoo"} artwork`} loading="lazy" />
                    <figcaption><span>{photo.style || "Tattoo artwork"}</span><ArrowUpRight size={17} /></figcaption>
                  </figure>
                )) : (
                  <p className="aw3-empty">No portfolio images in this category yet.</p>
                )}
              </div>
            </div>
            <p className="aw3-gallery-note">A collection of stories, drawn in ink.</p>
          </section>
        )}

        <section className="aw3-about aw3-section" id="sec-about">
          <div className="aw3-about-art">
            <span className="aw3-disc" aria-hidden="true" />
            {aboutPhoto && (
              <img src={photoUrl(slug, aboutPhoto, "large")} alt={`${name} studio and tattoo work`} loading="lazy" />
            )}
            <span className="aw3-about-mark">EST.<br />INK<br />STUDIO</span>
          </div>

          <div className="aw3-about-copy">
            <p className="aw3-kicker aw3-reveal">03 / About</p>
            <h2 className="aw3-reveal"><span>The</span><em>Studio</em></h2>
            <div className="aw3-about-columns">
              <div>
                <p className="aw3-bio">
                  {bio || "A creative space for tattoo lovers. We blend traditional craft with modern design to create timeless ink."}
                </p>
                <div className="aw3-stats">
                  <div className="aw3-stat">
                    <strong><span className="aw3-count" data-to={photos.length}>{photos.length}</span>+</strong>
                    <small>Works</small>
                  </div>
                  <div className="aw3-stat">
                    <strong><span className="aw3-count" data-to={styles.length}>{styles.length}</span>+</strong>
                    <small>Styles</small>
                  </div>
                  <div className="aw3-stat">
                    <strong><span className="aw3-count" data-to={years}>{years}</span>+</strong>
                    <small>Years</small>
                  </div>
                </div>
              </div>
              <ul className="aw3-features">
                <li><Gem size={22} />Experienced artists</li>
                <li><ShieldCheck size={22} />Hygienic &amp; safe</li>
                <li><Layers size={22} />Custom designs</li>
              </ul>
            </div>
            {shownAwards.length > 0 && (
              <ul className="aw3-awards">
                {shownAwards.map((award, index) => (
                  <li key={`${award.title}-${index}`}><strong>{award.title}</strong><span>{award.year}</span></li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section className="aw3-contact aw3-section" id="sec-contact">
          <div className="aw3-contact-heading">
            <p className="aw3-kicker aw3-reveal">04 / Contact</p>
            <h2 className="aw3-reveal"><span>Get in</span><em>Touch</em></h2>
            <p className="aw3-contact-intro">Have a design in mind or want to book a session? Let's make something personal.</p>
            <div className="aw3-contact-stamp">MAKE<br />YOUR<br />MARK</div>
          </div>

          <form className="aw3-form" onSubmit={(event) => { event.preventDefault(); onBook(); }}>
            <div className="aw3-row">
              <label className="aw3-field">
                <span>Your name</span>
                <input type="text" name="name" placeholder="Name" autoComplete="name" required />
              </label>
              <label className="aw3-field">
                <span>Phone number</span>
                <input type="tel" name="phone" placeholder="+91" autoComplete="tel" />
              </label>
            </div>
            <label className="aw3-field">
              <span>Email address</span>
              <input type="email" name="email" placeholder="you@example.com" autoComplete="email" required />
            </label>
            <label className="aw3-field">
              <span>Your message</span>
              <textarea name="message" rows={4} placeholder="Tell us about the tattoo you have in mind..." required />
            </label>
            <button type="submit" className="aw3-send aw3-magnetic">Send message <ArrowUpRight size={17} /></button>
          </form>

          <ul className="aw3-details">
            {digits && <li><MessageCircle size={20} /><a href={`https://wa.me/${digits}`} target="_blank" rel="noreferrer">{contactPhone}</a></li>}
            {contactEmail.trim() && <li><Mail size={20} /><a href={`mailto:${contactEmail}`}>{contactEmail}</a></li>}
            {(address.trim() || city) && <li><MapPin size={20} /><span>{address.trim() || city}</span></li>}
            {hours.trim() && <li><Clock size={20} /><span>{hours}</span></li>}
            {instagram.trim() && (
              <li><Camera size={20} /><a href={`https://www.instagram.com/${encodeURIComponent(instagram.replace(/^@/, ""))}`} target="_blank" rel="noreferrer">@{instagram.replace(/^@/, "")}</a></li>
            )}
          </ul>
          <footer className="aw3-footer">
            <span>© {new Date().getFullYear()} {name}</span>
            <span>Crafted with passion. Made to last.</span>
            <button type="button" onClick={() => go("home")}>Back to top ↑</button>
          </footer>
        </section>
      </main>
    </div>
  );
}
