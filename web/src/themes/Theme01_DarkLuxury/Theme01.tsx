import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { ArrowLeft, ArrowRight, ArrowUpRight, Brush, Camera, ChevronDown, Clock, Infinity as InfinityIcon, Mail, Menu, MapPin, Phone, Play, Trophy, X } from "lucide-react";

import "./Theme01.css";
import type { Photo } from "../../api.ts";
import { photoUrl } from "../../photo.ts";
import { isTouch, smoothWheel } from "../motion.ts";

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
  onPhoto: (photo: Photo) => void;
}

/* Dark Luxury. The layout is fixed: only the text and the pictures
   come from the artist. Sections: Home, My work, About, Awards, Contact.
   Menu links scroll smoothly within the page; GSAP drives the intro, the
   scroll parallax and the reveals. */
export default function DarkLuxury(props: Props) {
  const { slug, name, city, bio, photos, reviews, years, heroTitle, heroText, heroImageId, logoId, aboutPhotoId, styles, awards, contactPhone, contactEmail, address, instagram, hours, onBook, onPhoto, onPage } = props;
  const root = useRef<HTMLDivElement>(null);
  const row = useRef<HTMLUListElement>(null);
  const wheel = useRef<ReturnType<typeof smoothWheel>>(undefined);
  const [active, setActive] = useState("home");
  const [menuOpen, setMenuOpen] = useState(false);
  const work = photos.slice(0, 8);
  const aboutPhoto = aboutPhotoId ?? photos[1]?.id ?? photos[0]?.id ?? null;
  const shownAwards = awards.filter((award) => award.title.trim() !== "");
  /* The work strip repeats itself so it can loop without a visible jump. */
  const loop = work.length > 1 ? [...work, ...work] : work;
  const sections = [
    { id: "home", no: "01", label: "Home" },
    ...(work.length > 0 ? [{ id: "work", no: "02", label: "My work" }] : []),
    { id: "about", no: "03", label: "About" },
    ...(shownAwards.length > 0 ? [{ id: "awards", no: "04", label: "Awards" }] : []),
    { id: "contact", no: "05", label: "Contact" },
  ];

  /* Smooth scroll to a section of this page; booking opens the form. */
  function go(id: string) {
    setMenuOpen(false);
    if (id === "booking") {
      onBook();
      return;
    }
    const target = document.getElementById(`sec-${id}`);
    if (!target) return;
    if (wheel.current) wheel.current.to(target);
    else target.scrollIntoView(); // Somebody who wants less motion
  }

  useEffect(() => {
    const el = root.current;
    if (!el) return undefined;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (!reduce) wheel.current = smoothWheel();

    const ctx = gsap.context(() => {
      /* Counters start at zero; they count up when their section arrives. */
      gsap.utils.toArray<HTMLElement>(".dl-count").forEach((node) => {
        node.textContent = "0";
      });
      if (reduce) {
        gsap.utils.toArray<HTMLElement>(".dl-count").forEach((node) => {
          node.textContent = node.dataset.to ?? "0";
        });
        return;
      }

      /* Intro: the title rises line by line, then the picture and halo arrive. */
      const intro = gsap.timeline({ defaults: { ease: "power4.out" } });
      intro
        .from(".dl-coords", { y: 20, opacity: 0, duration: 0.8 })
        .from(".dl-h1 .dl-line", { yPercent: 110, opacity: 0, duration: 1.1, stagger: 0.14 }, "-=0.4")
        .from(".dl-tags, .dl-desc, .dl-actions", { y: 30, opacity: 0, duration: 0.9, stagger: 0.12 }, "-=0.6")
        .fromTo(".dl-hero-img", { scale: 1.12, opacity: 0, ...(!isTouch() && { filter: "blur(12px)" }) }, { scale: 1, opacity: 1, ...(!isTouch() && { filter: "blur(0px)" }), duration: 2 }, 0) // Blur is slow on phones
        .from(".dl-halo", { scale: 0.6, rotate: -90, opacity: 0, duration: 1.8 }, 0.2)
        .from(".dl-index button, .dl-scroll", { opacity: 0, x: 20, stagger: 0.08, duration: 0.6 }, 0.8);

      /* Scroll: the picture drifts, the halo turns and the copy fades as you leave the hero. */
      const heroScroll = { trigger: ".dl-hero", start: "top top", end: "bottom top", scrub: true };
      gsap.to(".dl-hero-img", { yPercent: 8, ease: "none", scrollTrigger: heroScroll });
      gsap.to(".dl-halo", { rotate: 70, ease: "none", scrollTrigger: heroScroll });
      gsap.to(".dl-hero-copy", { yPercent: -12, opacity: 0.35, ease: "none", scrollTrigger: heroScroll });

      /* Reveals for each section, once. */
      gsap.utils.toArray<HTMLElement>(".dl-block").forEach((block) => {
        gsap.from(block.querySelectorAll(".dl-label, .dl-h2, .dl-bio, .dl-sub, .dl-details li, .dl-award, .dl-awards-head"), {
          y: 40,
          opacity: 0,
          duration: 0.9,
          stagger: 0.08,
          ease: "power3.out",
          scrollTrigger: { trigger: block, start: "top 80%", once: true },
        });
      });

      /* Work: cards slide in from the right, one after another. */
      gsap.from(".dl-work-row li", {
        x: 90,
        opacity: 0,
        duration: 1,
        stagger: 0.1,
        ease: "power3.out",
        scrollTrigger: { trigger: ".dl-work-row", start: "top 85%", once: true },
      });

      /* About: the portrait opens from the left, then drifts while you scroll. */
      gsap.from(".dl-about-photo", {
        clipPath: "inset(0 100% 0 0)",
        duration: 1.4,
        ease: "power4.inOut",
        scrollTrigger: { trigger: ".dl-about", start: "top 75%", once: true },
      });
      gsap.to(".dl-about-photo img", {
        yPercent: 10,
        ease: "none",
        scrollTrigger: { trigger: ".dl-about", start: "top bottom", end: "bottom top", scrub: true },
      });

      /* Counters count up. */
      gsap.utils.toArray<HTMLElement>(".dl-count").forEach((node) => {
        const counter = { value: 0 };
        gsap.to(counter, {
          value: Number(node.dataset.to ?? 0),
          duration: 1.6,
          ease: "power2.out",
          snap: { value: 1 },
          onUpdate: () => {
            node.textContent = String(Math.round(counter.value));
          },
          scrollTrigger: { trigger: node, start: "top 90%", once: true },
        });
      });

      /* Awards: laurels come in one after another. */
      gsap.from(".dl-award", {
        y: 30,
        opacity: 0,
        scale: 0.92,
        duration: 0.9,
        stagger: 0.15,
        ease: "back.out(1.4)",
        scrollTrigger: { trigger: ".dl-award-row", start: "top 85%", once: true },
      });

      /* Contact: the picture drifts while you scroll. */
      gsap.to(".dl-contact-img", {
        yPercent: 8,
        ease: "none",
        scrollTrigger: { trigger: ".dl-contact", start: "top bottom", end: "bottom top", scrub: true },
      });

      /* Menu: the bar darkens once you leave the top of the page. */
      ScrollTrigger.create({
        start: 40,
        onToggle: (self) => el.querySelector(".dl-nav")?.classList.toggle("is-scrolled", self.isActive),
      });
    }, el);

    const refresh = () => ScrollTrigger.refresh();
    window.addEventListener("load", refresh);
    return () => {
      window.removeEventListener("load", refresh);
      ctx.revert();
      wheel.current?.stop();
      wheel.current = undefined;
    };
  }, []);

  /* The work strip moves on its own, only while it is on the screen. It waits
     while a finger or the mouse is on it, and until a swipe has come to rest. */
  useEffect(() => {
    const list = row.current;
    if (!list || work.length < 2 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return undefined;
    let isHeld = false;
    let isVisible = false;
    let frame = 0;
    let last = 0;
    let half = 0;
    let moved = 0; // Safari rounds scrollLeft, so the exact place is kept here
    let waiting: ReturnType<typeof setTimeout>;
    const step = (now: number) => {
      moved += Math.min(now - last, 50) * 0.06; // The same speed on every screen
      last = now;
      if (moved >= half) moved -= half;
      list.scrollLeft = moved;
      frame = requestAnimationFrame(step);
    };
    const update = () => {
      cancelAnimationFrame(frame);
      if (isHeld || !isVisible) return;
      half = list.scrollWidth / 2;
      moved = list.scrollLeft;
      last = performance.now();
      frame = requestAnimationFrame(step);
    };
    const pause = () => {
      clearTimeout(waiting);
      isHeld = true;
      update();
    };
    const resume = () => {
      clearTimeout(waiting);
      waiting = setTimeout(() => {
        isHeld = false;
        update();
      }, 1800);
    };
    const observer = new IntersectionObserver(([entry]) => {
      isVisible = entry!.isIntersecting;
      update();
    });
    observer.observe(list);
    const stop = ["touchstart", "pointerenter", "focusin"];
    const go = ["touchend", "touchcancel", "pointerleave", "focusout"];
    for (const name of stop) list.addEventListener(name, pause, { passive: true });
    for (const name of go) list.addEventListener(name, resume);
    return () => {
      clearTimeout(waiting);
      cancelAnimationFrame(frame);
      observer.disconnect();
      for (const name of stop) list.removeEventListener(name, pause);
      for (const name of go) list.removeEventListener(name, resume);
    };
  }, [work.length]);

  /* The side index and the top menu show the section in view in red. */
  useEffect(() => {
    const el = root.current;
    if (!el || typeof IntersectionObserver === "undefined") return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setActive(entry.target.id.replace("sec-", ""));
        }
      },
      { rootMargin: "-45% 0px -45% 0px" },
    );
    el.querySelectorAll<HTMLElement>("[id^='sec-']").forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, [work.length, shownAwards.length]);

  function slide(direction: number) {
    row.current?.scrollBy({ left: direction * 280, behavior: "smooth" });
  }

  return (
    <div className="dl" ref={root}>
      <header className="dl-nav">
        <button type="button" className="dl-brand" onClick={() => go("home")}>
          {logoId ? <img src={photoUrl(slug, logoId, "large")} alt={name} /> : <span>{name}</span>}
        </button>
        <nav className={`dl-links${menuOpen ? " is-open" : ""}`} aria-label="Sections">
          {sections.map((item) => (
            <button key={item.id} type="button" className={active === item.id ? "is-active" : ""} onClick={() => go(item.id)}>
              {item.label}
            </button>
          ))}
          <button type="button" className="dl-menu-book" onClick={onBook}>Book a session</button>
        </nav>
        <button type="button" className="dl-burger" aria-label="Menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)}>
          {menuOpen ? <X size={22} aria-hidden="true" /> : <Menu size={22} aria-hidden="true" />}
        </button>
        <button type="button" className="dl-cta" onClick={onBook}>
          Book a session <ArrowUpRight size={15} aria-hidden="true" />
        </button>
      </header>

      <section className="dl-hero" id="sec-home">
        <div className="dl-hero-copy">
          {city && <p className="dl-coords">{city}</p>}
          <h1 className="dl-h1">
            <span className="dl-line">{heroTitle.trim() || "Tattoos that speak"}</span>
            <span className="dl-line dl-line-2">{heroTitle.trim() ? name : "Your story"}</span>
          </h1>
          {styles.length > 0 && <p className="dl-tags">{styles.join(" / ")}</p>}
          {heroText.trim() && <p className="dl-desc">{heroText}</p>}
          <div className="dl-actions">
            <button type="button" className="dl-btn" onClick={onBook}>
              Book a session <ArrowUpRight size={16} aria-hidden="true" />
            </button>
            {work.length > 0 && (
              <button type="button" className="dl-watch" onClick={() => go("work")}>
                <span><Play size={14} aria-hidden="true" /></span> See my work
              </button>
            )}
          </div>
        </div>
        <div className="dl-hero-art">
          <div className="dl-halo" aria-hidden="true" />
          <img className="dl-hero-img" src={heroImageId ? photoUrl(slug, heroImageId, "large") : "/looks/art/statue.webp"} alt="" />
        </div>
        <nav className="dl-index" aria-label="Sections">
          {sections.map((item) => (
            <button key={item.id} type="button" className={active === item.id ? "is-active" : ""} onClick={() => go(item.id)} aria-label={item.label}>
              {item.no}
            </button>
          ))}
        </nav>
        <p className="dl-scroll"><ChevronDown size={16} aria-hidden="true" /> Scroll<br />to explore</p>
      </section>

      {work.length > 0 && (
        <section className="dl-block dl-work" id="sec-work">
          <div className="dl-work-head">
            <p className="dl-label">02 / Portfolio</p>
            <h2 className="dl-h2">My work</h2>
            <p className="dl-sub">A curated collection of tattoos from my studio.</p>
            <button type="button" className="dl-outline" onClick={() => onPage("work")}>
              View full gallery <ArrowUpRight size={15} aria-hidden="true" />
            </button>
          </div>
          <div className="dl-work-row">
            <ul ref={row}>
              {loop.map((photo, index) => (
                <li key={`${photo.id}-${index}`} aria-hidden={index >= work.length ? true : undefined}><button type="button" tabIndex={index >= work.length ? -1 : undefined} onClick={() => onPhoto(photo)}><img src={photoUrl(slug, photo.id)} alt={photo.title || "Tattoo"} loading="lazy" /></button></li>
              ))}
            </ul>
            <div className="dl-arrows">
              <button type="button" aria-label="Previous" onClick={() => slide(-1)}><ArrowLeft size={18} aria-hidden="true" /></button>
              <button type="button" aria-label="Next" onClick={() => slide(1)}><ArrowRight size={18} aria-hidden="true" /></button>
            </div>
          </div>
        </section>
      )}

      <section className="dl-block dl-about" id="sec-about">
        {aboutPhoto && (
          <div className="dl-about-photo">
            <img loading="lazy" src={photoUrl(slug, aboutPhoto, "large")} alt={name} />
          </div>
        )}
        <div className="dl-about-copy">
          <p className="dl-label">03 / About me</p>
          <h2 className="dl-h2">About <span>the artist</span></h2>
          <p className="dl-bio">{bio}</p>
          <ul className="dl-stats">
            {years > 0 && (
              <li><Brush size={22} aria-hidden="true" /><strong><span className="dl-count" data-to={years}>{years}</span>+</strong><small>Years experience</small></li>
            )}
            {photos.length > 0 && (
              <li><InfinityIcon size={22} aria-hidden="true" /><strong><span className="dl-count" data-to={photos.length}>{photos.length}</span></strong><small>{photos.length === 1 ? "Photo" : "Photos"} in my work</small></li>
            )}
            {reviews > 0 && (
              <li><Trophy size={22} aria-hidden="true" /><strong><span className="dl-count" data-to={reviews}>{reviews}</span></strong><small>Reviews</small></li>
            )}
          </ul>
        </div>
      </section>

      {shownAwards.length > 0 && (
        <section className="dl-block dl-awards" id="sec-awards">
          <div className="dl-awards-head">
            <p className="dl-label">04 / Recognition</p>
            <h2 className="dl-h2">Awards &amp; <span>achievements</span></h2>
          </div>
          <ul className="dl-award-row">
            {shownAwards.map((award, index) => (
              <li key={`${award.title}-${index}`} className="dl-award">
                <span className="dl-laurel" aria-hidden="true">❦</span>
                <strong>{award.title}</strong>
                {award.year && <small>{award.year}</small>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="dl-block dl-contact" id="sec-contact">
        <div className="dl-contact-copy">
          <p className="dl-label">05 / Contact</p>
          <h2 className="dl-h2">Let's create <span>your next tattoo</span></h2>
          <p className="dl-sub">Have an idea, a concept, or want to book a session? Get in touch and let's make it real.</p>
          <ul className="dl-details">
            {contactPhone.trim() && <li><Phone size={18} aria-hidden="true" /><a href={`tel:${contactPhone.replace(/[^+0-9]/g, "")}`}>{contactPhone}</a></li>}
            {contactEmail.trim() && <li><Mail size={18} aria-hidden="true" /><a href={`mailto:${contactEmail}`}>{contactEmail}</a></li>}
            {(address.trim() || city) && <li><MapPin size={18} aria-hidden="true" />{address.trim() || city}</li>}
            {hours.trim() && <li><Clock size={18} aria-hidden="true" />{hours}</li>}
            {instagram.trim() && (
              <li><Camera size={18} aria-hidden="true" /><a href={`https://www.instagram.com/${encodeURIComponent(instagram)}`} target="_blank" rel="noreferrer">@{instagram}</a></li>
            )}
          </ul>
          <button type="button" className="dl-btn" onClick={onBook}>
            Book a session <ArrowUpRight size={16} aria-hidden="true" />
          </button>
        </div>
      </section>
    </div>
  );
}
