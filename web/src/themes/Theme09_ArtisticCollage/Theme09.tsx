import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import { ArrowRight, ArrowUpRight, Menu, Mail, MapPin, Phone, PenTool, ShieldCheck, Star, X } from "lucide-react";

gsap.registerPlugin(ScrollTrigger);

import "./Theme09.css";
import type { Photo } from "../../api.ts";
import { photoUrl } from "../../photo.ts";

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

/* Theme 09, cream and gold with a dark studio panel. A centred serif title with a red script word, a row of
   five work photos, a bordered about panel with three feature points and a red
   contact strip. Only the artist's text and photos are shown. */
export default function Theme09(props: Props) {
  const { slug, name, city, bio, photos, heroTitle, heroText, heroImageId, logoId, aboutPhotoId, styles, contactPhone, contactEmail, address, onBook } = props;
  const [menuOpen, setMenuOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const lenisRef = useRef<Lenis | null>(null);
  const work = photos.slice(0, 5);
  const title = heroTitle.trim() || "Tattoo";
  const eyebrow = styles.length ? styles.slice(0, 3).join(" · ") : "Professional";

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const lenis = new Lenis({ duration: 1.1, smoothWheel: true });
    lenisRef.current = lenis;
    lenis.on("scroll", ScrollTrigger.update);
    const tick = (time: number) => lenis.raf(time * 1000);
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);

    const ctx = gsap.context(() => {
      if (reduce) return;
      gsap.from(".t9-eyebrow, .t9-title, .t9-script, .t9-lede, .t9-hero-cta .t9-btn", {
        y: 40, opacity: 0, duration: 0.9, stagger: 0.12, ease: "power3.out",
      });
      gsap.from(".t9-hero-art img", { opacity: 0, scale: 1.06, duration: 1.4, ease: "power2.out" });
      gsap.utils.toArray<HTMLElement>(".t9-heading, .t9-about, .t9-contact").forEach((el) => {
        gsap.from(el, {
          y: 40, opacity: 0, duration: 0.9, ease: "power3.out",
          scrollTrigger: { trigger: el, start: "top 85%" },
        });
      });
      gsap.utils.toArray<HTMLElement>(".t9-grid figure").forEach((el, index) => {
        gsap.from(el, {
          y: 60, opacity: 0, duration: 0.8, delay: (index % 5) * 0.08, ease: "power3.out",
          scrollTrigger: { trigger: el, start: "top 90%" },
        });
      });
    }, root);

    return () => {
      ctx.revert();
      gsap.ticker.remove(tick);
      lenis.destroy();
      lenisRef.current = null;
    };
  }, []);

  const go = (id: string) => {
    setMenuOpen(false);
    const target = document.getElementById(id);
    if (!target) return;
    if (lenisRef.current) lenisRef.current.scrollTo(target, { offset: -20 });
    else target.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="t9" ref={root}>
      <header className="t9-nav">
        <button type="button" className="t9-brand" onClick={() => go("t9-home")}>
          {logoId ? <img src={photoUrl(slug, logoId, "small")} alt="" /> : null}
          <span>
            <strong>{name}</strong>
            <small>Tattoo collective</small>
          </span>
        </button>
        <nav className={`t9-links${menuOpen ? " is-open" : ""}`} aria-label="Sections">
          <button type="button" onClick={() => go("t9-home")}>Home</button>
          {photos.length > 0 && <button type="button" onClick={() => go("t9-work")}>My work</button>}
          <button type="button" onClick={() => go("t9-about")}>About</button>
          <button type="button" onClick={() => go("t9-contact")}>Contact</button>
        </nav>
        <button type="button" className="t9-burger" aria-label="Menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)}>
          {menuOpen ? <X size={22} aria-hidden="true" /> : <Menu size={22} aria-hidden="true" />}
        </button>
      </header>

      <section className="t9-hero" id="t9-home">
        <div className="t9-hero-copy">
          <p className="t9-eyebrow">{eyebrow}</p>
          <h1 className="t9-title">{title}</h1>
          <p className="t9-script">{name}</p>
          <p className="t9-lede">{heroText || bio}</p>
          <div className="t9-hero-cta">
            <button type="button" className="t9-btn" onClick={onBook}>
              Book your session <ArrowRight size={18} aria-hidden="true" />
            </button>
          </div>
        </div>
        {heroImageId && (
          <div className="t9-hero-art">
            <img src={photoUrl(slug, heroImageId, "large")} alt={`${name} tattoo artist`} />
          </div>
        )}
      </section>

      {work.length > 0 && (
        <section className="t9-work" id="t9-work">
          <h2 className="t9-heading"><span>My work</span></h2>
          <div className="t9-grid">
            {work.map((photo) => (
              <figure key={photo.id}>
                <img src={photoUrl(slug, photo.id, "small")} alt={photo.style || "Tattoo"} loading="lazy" />
              </figure>
            ))}
          </div>
          <div className="t9-center">
            <button type="button" className="t9-outline" onClick={() => go("t9-work")}>
              View all work <ArrowRight size={16} aria-hidden="true" />
            </button>
          </div>
        </section>
      )}

      <section className="t9-about" id="t9-about">
        {aboutPhotoId && (
          <div className="t9-about-photo">
            <img src={photoUrl(slug, aboutPhotoId, "large")} alt={name} />
          </div>
        )}
        <div className="t9-about-copy">
          <h2 className="t9-heading t9-left"><span>About us</span></h2>
          <p>{bio}</p>
          <ul className="t9-points">
            <li><PenTool size={30} aria-hidden="true" /><span>Custom designs</span></li>
            <li><ShieldCheck size={30} aria-hidden="true" /><span>Safe and hygienic</span></li>
            <li><Star size={30} aria-hidden="true" /><span>Experienced artist</span></li>
          </ul>
        </div>
      </section>

      <section className="t9-contact" id="t9-contact">
        <h2 className="t9-contact-title">Contact</h2>
        <ul className="t9-contact-list">
          {contactPhone && <li><Phone size={16} aria-hidden="true" /> {contactPhone}</li>}
          {contactEmail && <li><Mail size={16} aria-hidden="true" /> {contactEmail}</li>}
          {city && <li><MapPin size={16} aria-hidden="true" /> {address || city}</li>}
        </ul>
        <button type="button" className="t9-btn" onClick={onBook}>
          Get in touch <ArrowUpRight size={18} aria-hidden="true" />
        </button>
      </section>
    </div>
  );
}
