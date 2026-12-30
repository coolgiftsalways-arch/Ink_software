import { useRef, useState } from "react";
import gsap from "gsap";
import { ArrowRight, ArrowUpRight, Clock, Mail, MapPin, Menu, PenTool, Phone, Star, X } from "lucide-react";

import { photoUrl } from "../../photo.ts";
import { callLink, fitting, OpenPhoto, type HomeProps } from "../home.tsx";
import { useMotion } from "../motion.ts";
import "./Theme08.css";

/* 08 Ink Journal, by Ahmad: light marble. A centred serif title with a red script word,
   a row of five work photos, an about panel and a red contact strip.
   Only the artist's text and photos are shown. */
export default function InkJournal(props: HomeProps) {
  const { slug, name, city, bio, photos, years, heroTitle, heroText, heroImageId, logoId, aboutPhotoId, styles, contactPhone, contactEmail, address, hours, onBook, onPage, onPhoto } = props;
  const [menuOpen, setMenuOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const work = photos.slice(0, 5);
  const title = heroTitle.trim() || "Tattoo";
  const eyebrow = styles.length ? styles.slice(0, 3).join(" · ") : "Tattoo artist";
  const heroPhoto = heroImageId ?? photos[0]?.id;
  const aboutPhoto = aboutPhotoId ?? photos[1]?.id ?? photos[0]?.id;

  const scrollTo = useMotion(root, () => {
    gsap.from(".t8-eyebrow, .t8-title, .t8-script, .t8-lede, .t8-hero-cta", {
      y: 40, opacity: 0, duration: 0.9, stagger: 0.12, ease: "power3.out",
    });
    gsap.from(".t8-hero-art img", { opacity: 0, scale: 1.06, duration: 1.4, ease: "power2.out" });
    gsap.utils.toArray<HTMLElement>(".t8-heading, .t8-about, .t8-contact").forEach((el) => {
      gsap.from(el, {
        y: 40, opacity: 0, duration: 0.9, ease: "power3.out",
        scrollTrigger: { trigger: el, start: "top 85%", once: true },
      });
    });
    gsap.utils.toArray<HTMLElement>(".t8-grid figure").forEach((el, index) => {
      gsap.from(el, {
        y: 60, opacity: 0, duration: 0.8, delay: (index % 5) * 0.08, ease: "power3.out",
        scrollTrigger: { trigger: el, start: "top 90%", once: true },
      });
    });
  }, slug);

  const go = (id: string) => {
    setMenuOpen(false);
    const target = document.getElementById(id);
    if (target) scrollTo(target);
  };

  return (
    <div className="t8" ref={root}>
      <header className="t8-nav">
        <button type="button" className="t8-brand" onClick={() => go("t8-home")}>
          {logoId ? <img src={photoUrl(slug, logoId, "small")} alt="" /> : null}
          <span>
            <strong>{name}</strong>
            <small>Tattoo studio</small>
          </span>
        </button>
        <nav className={`t8-links${menuOpen ? " is-open" : ""}`} aria-label="Sections">
          <button type="button" onClick={() => go("t8-home")}>Home</button>
          {photos.length > 0 && <button type="button" onClick={() => go("t8-work")}>My work</button>}
          <button type="button" onClick={() => go("t8-about")}>About</button>
          <button type="button" onClick={() => go("t8-contact")}>Contact</button>
        </nav>
        <button type="button" className="t8-burger" aria-label={menuOpen ? "Close menu" : "Open menu"} aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)}>
          {menuOpen ? <X size={22} aria-hidden="true" /> : <Menu size={22} aria-hidden="true" />}
        </button>
      </header>

      <section className="t8-hero" id="t8-home">
        <div className="t8-hero-copy">
          <p className="t8-eyebrow">{eyebrow}</p>
          <h1>
            <span className="t8-title" style={fitting(title)}>{title}</span>{" "}
            <span className="t8-script" style={fitting(name)}>{name}</span>
          </h1>
          {heroText.trim() && <p className="t8-lede">{heroText}</p>}
          <div className="t8-hero-cta">
            <button type="button" className="t8-btn" onClick={onBook}>
              Book your session <ArrowRight size={18} aria-hidden="true" />
            </button>
          </div>
        </div>
        {heroPhoto && (
          <div className="t8-hero-art">
            <img src={photoUrl(slug, heroPhoto, "large")} alt={name} fetchPriority="high" />
          </div>
        )}
      </section>

      {work.length > 0 && (
        <section className="t8-work" id="t8-work">
          <h2 className="t8-heading"><span>My work</span></h2>
          <div className="t8-grid">
            {work.map((photo) => (
              <figure key={photo.id}>
                <img src={photoUrl(slug, photo.id)} alt={photo.title || "Tattoo"} loading="lazy" /><OpenPhoto photo={photo} onPhoto={onPhoto} />
              </figure>
            ))}
          </div>
          <div className="t8-center">
            <button type="button" className="t8-outline" onClick={() => onPage("work")}>
              View all work <ArrowRight size={16} aria-hidden="true" />
            </button>
          </div>
        </section>
      )}

      <section className="t8-about" id="t8-about">
        {aboutPhoto && (
          <div className="t8-about-photo">
            <img src={photoUrl(slug, aboutPhoto, "large")} alt="" loading="lazy" />
          </div>
        )}
        <div className="t8-about-copy">
          <h2 className="t8-heading t8-left"><span>About me</span></h2>
          <p>{bio}</p>
          <ul className="t8-points">
            {years > 0 && <li><Star size={30} aria-hidden="true" /><span>{years} {years === 1 ? "year" : "years"} of tattooing</span></li>}
            {styles.slice(0, 3).map((style) => <li key={style}><PenTool size={30} aria-hidden="true" /><span>{style}</span></li>)}
          </ul>
        </div>
      </section>

      <section className="t8-contact" id="t8-contact">
        <h2 className="t8-contact-title">Contact</h2>
        <ul className="t8-contact-list">
          {contactPhone.trim() && <li><Phone size={16} aria-hidden="true" /> <a href={callLink(contactPhone)}>{contactPhone}</a></li>}
          {contactEmail.trim() && <li><Mail size={16} aria-hidden="true" /> <a href={`mailto:${contactEmail}`}>{contactEmail}</a></li>}
          {(address.trim() || city) && <li><MapPin size={16} aria-hidden="true" /> {address.trim() || city}</li>}
          {hours.trim() && <li><Clock size={16} aria-hidden="true" /> {hours}</li>}
        </ul>
        <button type="button" className="t8-btn" onClick={onBook}>
          Get in touch <ArrowUpRight size={18} aria-hidden="true" />
        </button>
      </section>
    </div>
  );
}
