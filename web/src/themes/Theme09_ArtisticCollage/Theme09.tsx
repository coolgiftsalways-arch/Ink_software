import { useRef, useState } from "react";
import gsap from "gsap";
import { ArrowRight, ArrowUpRight, Clock, Mail, MapPin, Menu, PenTool, Phone, Star, X } from "lucide-react";

import { photoUrl } from "../../photo.ts";
import { callLink, fitting, OpenPhoto, type HomeProps } from "../home.tsx";
import { useMotion } from "../motion.ts";
import "./Theme09.css";

/* 09 Artistic Collage, by Ahmad: black and red. A silver serif title with a red script word,
   a row of five framed work photos, a dark about panel and a slanted contact button.
   Only the artist's text and photos are shown. */
export default function ArtisticCollage(props: HomeProps) {
  const { slug, name, city, bio, photos, years, heroTitle, heroText, heroImageId, logoId, aboutPhotoId, styles, contactPhone, contactEmail, address, hours, onBook, onPage, onPhoto } = props;
  const [menuOpen, setMenuOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const work = photos.slice(0, 5);
  const title = heroTitle.trim() || "Tattoo";
  const eyebrow = styles.length ? styles.slice(0, 3).join(" · ") : "Tattoo artist";
  const heroPhoto = heroImageId ?? photos[0]?.id;
  const aboutPhoto = aboutPhotoId ?? photos[1]?.id ?? photos[0]?.id;

  const scrollTo = useMotion(root, () => {
    gsap.from(".t9-eyebrow, .t9-title, .t9-script, .t9-lede, .t9-hero-cta", {
      y: 40, opacity: 0, duration: 0.9, stagger: 0.12, ease: "power3.out",
    });
    gsap.from(".t9-hero-art img", { opacity: 0, scale: 1.06, duration: 1.4, ease: "power2.out" });
    gsap.utils.toArray<HTMLElement>(".t9-heading, .t9-about, .t9-contact").forEach((el) => {
      gsap.from(el, {
        y: 40, opacity: 0, duration: 0.9, ease: "power3.out",
        scrollTrigger: { trigger: el, start: "top 85%", once: true },
      });
    });
    gsap.utils.toArray<HTMLElement>(".t9-grid figure").forEach((el, index) => {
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
    <div className="t9" ref={root}>
      <header className="t9-nav">
        <button type="button" className="t9-brand" onClick={() => go("t9-home")}>
          {logoId ? <img src={photoUrl(slug, logoId, "small")} alt="" /> : null}
          <span>
            <strong>{name}</strong>
            <small>Tattoo studio</small>
          </span>
        </button>
        <nav className={`t9-links${menuOpen ? " is-open" : ""}`} aria-label="Sections">
          <button type="button" onClick={() => go("t9-home")}>Home</button>
          {photos.length > 0 && <button type="button" onClick={() => go("t9-work")}>My work</button>}
          <button type="button" onClick={() => go("t9-about")}>About</button>
          <button type="button" onClick={() => go("t9-contact")}>Contact</button>
        </nav>
        <button type="button" className="t9-burger" aria-label={menuOpen ? "Close menu" : "Open menu"} aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)}>
          {menuOpen ? <X size={22} aria-hidden="true" /> : <Menu size={22} aria-hidden="true" />}
        </button>
      </header>

      <section className="t9-hero" id="t9-home">
        <div className="t9-hero-copy">
          <p className="t9-eyebrow">{eyebrow}</p>
          <h1>
            <span className="t9-title" style={fitting(title)}>{title}</span>{" "}
            <span className="t9-script" style={fitting(name)}>{name}</span>
          </h1>
          {heroText.trim() && <p className="t9-lede">{heroText}</p>}
          <div className="t9-hero-cta">
            <button type="button" className="t9-btn" onClick={onBook}>
              Book your session <ArrowRight size={18} aria-hidden="true" />
            </button>
          </div>
        </div>
        {heroPhoto && (
          <div className="t9-hero-art">
            <img src={photoUrl(slug, heroPhoto, "large")} alt={name} fetchPriority="high" />
          </div>
        )}
      </section>

      {work.length > 0 && (
        <section className="t9-work" id="t9-work">
          <h2 className="t9-heading"><span>My work</span></h2>
          <div className="t9-grid">
            {work.map((photo) => (
              <figure key={photo.id}>
                <img src={photoUrl(slug, photo.id)} alt={photo.title || "Tattoo"} loading="lazy" /><OpenPhoto photo={photo} onPhoto={onPhoto} />
              </figure>
            ))}
          </div>
          <div className="t9-center">
            <button type="button" className="t9-outline" onClick={() => onPage("work")}>
              View all work <ArrowRight size={16} aria-hidden="true" />
            </button>
          </div>
        </section>
      )}

      <section className="t9-about" id="t9-about">
        {aboutPhoto && (
          <div className="t9-about-photo">
            <img src={photoUrl(slug, aboutPhoto, "large")} alt="" loading="lazy" />
          </div>
        )}
        <div className="t9-about-copy">
          <h2 className="t9-heading t9-left"><span>About me</span></h2>
          <p>{bio}</p>
          <ul className="t9-points">
            {years > 0 && <li><Star size={30} aria-hidden="true" /><span>{years} {years === 1 ? "year" : "years"} of tattooing</span></li>}
            {styles.slice(0, 3).map((style) => <li key={style}><PenTool size={30} aria-hidden="true" /><span>{style}</span></li>)}
          </ul>
        </div>
      </section>

      <section className="t9-contact" id="t9-contact">
        <h2 className="t9-contact-title">Contact</h2>
        <ul className="t9-contact-list">
          {contactPhone.trim() && <li><Phone size={16} aria-hidden="true" /> <a href={callLink(contactPhone)}>{contactPhone}</a></li>}
          {contactEmail.trim() && <li><Mail size={16} aria-hidden="true" /> <a href={`mailto:${contactEmail}`}>{contactEmail}</a></li>}
          {(address.trim() || city) && <li><MapPin size={16} aria-hidden="true" /> {address.trim() || city}</li>}
          {hours.trim() && <li><Clock size={16} aria-hidden="true" /> {hours}</li>}
        </ul>
        <button type="button" className="t9-btn" onClick={onBook}>
          Get in touch <ArrowUpRight size={18} aria-hidden="true" />
        </button>
      </section>
    </div>
  );
}
