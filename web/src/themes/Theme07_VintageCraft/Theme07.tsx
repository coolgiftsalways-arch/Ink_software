import { useRef, useState, type CSSProperties } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { ArrowLeft, ArrowRight, ArrowUpRight, Award, Camera, Clock, Diamond, IndianRupee, Layers, Mail, MapPin, Menu, MessageCircle, PenTool, Phone, Star, X } from "lucide-react";

import { rupees } from "../../api.ts";
import { photoUrl } from "../../photo.ts";
import { useEndlessScroll } from "../../useEndlessScroll.ts";
import { callLink, endless, fitting, instagramLink, OpenPhoto, photoStyles, toTop, whatsappLink, type HomeProps } from "../home.tsx";
import { useMotion } from "../motion.ts";
import "./Theme07.css";

const TILT = [-3, 2.5, -1.5, 3];

/* 07 Vintage Craft, by Ahmad: warm paper, gold accents, a torn-paper stats strip,
   printed-style photographs and a brush-edged studio picture.
   Only the artist's text and photos are shown; the design words are fixed. */
export default function VintageCraft(props: HomeProps) {
  const { slug, name, city, bio, photos, years, heroTitle, heroText, heroImageId, logoId, aboutPhotoId, contactImageId, styles, awards, contactPhone, contactEmail, address, instagram, hours, startingPricePaise, onBook, onPage, onPhoto } = props;
  const root = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [filter, setFilter] = useState("All");

  const sections = [
    { id: "home", label: "Home" },
    ...(photos.length > 0 ? [{ id: "work", label: "My Work" }] : []),
    { id: "about", label: "About" },
    { id: "contact", label: "Contact" },
  ];
  const work = (filter === "All" ? photos : photos.filter((photo) => photo.style === filter)).slice(0, 8);
  const { loop, count } = endless(work);
  const move = useEndlessScroll(track, count);

  const heroPhoto = heroImageId ?? photos[0]?.id ?? null;
  const aboutPhoto = aboutPhotoId ?? photos[1]?.id ?? photos[0]?.id ?? null;
  const shownAwards = awards.filter((award) => award.title.trim() !== "");
  const whatsapp = whatsappLink(contactPhone);
  const title = heroTitle.trim() || name;
  const titleWords = title.split(" ");

  function go(id: string) {
    const target = document.getElementById(`sec-${id}`);
    if (!target) return;
    setMenuOpen(false);
    scrollTo(target);
  }

  function slide(direction: number) {
    move(direction * 300);
  }

  const scrollTo = useMotion(root, (page) => {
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
      onToggle: (self) => page.querySelector(".aw7-nav")?.classList.toggle("is-scrolled", self.isActive),
    });
  }, slug);

  return (
    <div className="aw7" ref={root}>
      <header className="aw7-nav">
        <button type="button" className="aw7-brand" onClick={() => go("home")}>
          {logoId ? <img src={photoUrl(slug, logoId, "large")} alt={name} /> : (
            <>
              <Star size={26} aria-hidden="true" />
              <span>
                <strong>{name}</strong>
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

        <button type="button" className="aw7-menu" aria-label={menuOpen ? "Close menu" : "Open menu"} aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>
          {menuOpen ? <X size={24} /> : <Menu size={24} />}
        </button>
      </header>

      <div className={`aw7-overlay ${menuOpen ? "is-open" : ""}`} inert={!menuOpen}>
        <nav>
          {sections.map((item) => (
            <button key={item.id} type="button" onClick={() => go(item.id)}>{item.label}</button>
          ))}
          <button type="button" className="aw7-overlay-book" onClick={() => { setMenuOpen(false); onBook(); }}>Book session</button>
        </nav>
      </div>

      <section className="aw7-hero" id="sec-home">
        <div className="aw7-hero-copy">
          <p className="aw7-eyebrow">Tattoo atelier{city ? ` • ${city}` : ""}</p>
          <h1 className="aw7-title" style={fitting(title)}>
            <span className="aw7-l1">{titleWords[0]}</span>{" "}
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
          {instagram.trim() && <a href={instagramLink(instagram)} target="_blank" rel="noreferrer" aria-label="Instagram"><Camera size={18} /></a>}
          {whatsapp && <a href={whatsapp} target="_blank" rel="noreferrer" aria-label="WhatsApp"><MessageCircle size={18} /></a>}
          {contactEmail.trim() && <a href={`mailto:${contactEmail}`} aria-label="Email"><Mail size={18} /></a>}
        </div>
      </section>

      <section className="aw7-stats" aria-label="Studio at a glance">
        {years > 0 && <div className="aw7-stat"><Star size={30} aria-hidden="true" /><div><strong><span className="aw7-count" data-to={years}>{years}</span></strong><small>{years === 1 ? "Year" : "Years"}</small></div></div>}
        {styles.length > 0 && <div className="aw7-stat"><Layers size={30} aria-hidden="true" /><div><strong><span className="aw7-count" data-to={styles.length}>{styles.length}</span></strong><small>{styles.length === 1 ? "Style" : "Styles"}</small></div></div>}
        {photos.length > 0 && <div className="aw7-stat"><Diamond size={30} aria-hidden="true" /><div><strong><span className="aw7-count" data-to={photos.length}>{photos.length}</span></strong><small>{photos.length === 1 ? "Work shown" : "Works shown"}</small></div></div>}
        {startingPricePaise && <div className="aw7-stat"><IndianRupee size={30} aria-hidden="true" /><div><strong>{rupees(startingPricePaise)}</strong><small>Starting price</small></div></div>}
      </section>

      {photos.length > 0 && (
        <section className="aw7-work" id="sec-work">
          <div className="aw7-work-head aw7-reveal">
            <p className="aw7-kicker">My work</p>
            <p className="aw7-bio">A curated collection of my work.</p>
            {photoStyles(photos).length > 1 && (
              <div className="aw7-filters" role="group" aria-label="Filter by style">
                {["All", ...photoStyles(photos)].map((item) => (
                  <button key={item} type="button" aria-pressed={filter === item} onClick={() => setFilter(item)}>{item}</button>
                ))}
              </div>
            )}
            <button type="button" className="aw7-link" onClick={() => onPage("work")}>Explore all <ArrowRight size={16} aria-hidden="true" /></button>
          </div>
          <div className="aw7-gallery">
            <div className="aw7-track" ref={track}>
              {loop.map((photo, index) => (
                <figure key={index} className="aw7-tile" aria-hidden={(count > 0 && index >= count) || undefined} style={{ "--tilt": `${TILT[index % TILT.length]}deg` } as CSSProperties}>
                  <img src={photoUrl(slug, photo.id)} alt={photo.title || "Tattoo artwork"} loading="lazy" /><OpenPhoto photo={photo} isCopy={count > 0 && index >= count} onPhoto={onPhoto} />
                </figure>
              ))}
            </div>
            {work.length > 1 && (
              <div className="aw7-arrows">
                <button type="button" aria-label="Previous" onClick={() => slide(-1)}><ArrowLeft size={18} /></button>
                <button type="button" aria-label="Next" onClick={() => slide(1)}><ArrowRight size={18} /></button>
              </div>
            )}
          </div>
        </section>
      )}

      <section className="aw7-about" id="sec-about">
        <div className="aw7-about-art">
          {aboutPhoto && <img src={photoUrl(slug, aboutPhoto, "large")} alt="" loading="lazy" />}
        </div>
        <div className="aw7-about-copy aw7-reveal">
          <p className="aw7-kicker">About the studio</p>
          <h2>The Studio <span>Story</span><span className="aw7-dot">.</span></h2>
          <p className="aw7-bio">{bio}</p>
          <button type="button" className="aw7-btn" onClick={() => onPage("about")}>Learn more <ArrowRight size={16} aria-hidden="true" /></button>
        </div>
        <ul className="aw7-features aw7-reveal">
          {styles.slice(0, 3).map((style) => <li key={style}><PenTool size={28} aria-hidden="true" /><div><strong>{style}</strong><small>{photos.some((photo) => photo.style === style) ? "See it in my work" : "Ask me about it"}</small></div></li>)}
          {shownAwards.map((award, index) => (
            <li key={`${award.title}-${index}`}><Award size={28} aria-hidden="true" /><div><strong>{award.title}</strong>{award.year && <small>{award.year}</small>}</div></li>
          ))}
        </ul>
      </section>

      <section className="aw7-contact" id="sec-contact">
        <h2 className="aw7-reveal">Book Your<br />Session<span className="aw7-dot">.</span></h2>
        <ul className="aw7-details aw7-reveal">
          {(address.trim() || city) && <li><MapPin size={22} aria-hidden="true" />{address.trim() || city}</li>}
          {contactPhone.trim() && <li><Phone size={22} aria-hidden="true" /><a href={callLink(contactPhone)}>{contactPhone}</a></li>}
          {contactEmail.trim() && <li><Mail size={22} aria-hidden="true" /><a href={`mailto:${contactEmail}`}>{contactEmail}</a></li>}
          {hours.trim() && <li><Clock size={22} aria-hidden="true" />{hours}</li>}
        </ul>
        <div className="aw7-contact-cta aw7-reveal">
          <button type="button" className="aw7-btn aw7-btn-gold" onClick={onBook}>Book session <ArrowUpRight size={18} aria-hidden="true" /></button>
        </div>
        {contactImageId && <img className="aw7-contact-art" src={photoUrl(slug, contactImageId, "large")} alt="" loading="lazy" />}
      </section>
    </div>
  );
}

/* Below the request form. */
export function VintageCraftEnd(props: HomeProps) {
  const { name, photos, contactPhone, onPage, onBook } = props;
  const whatsapp = whatsappLink(contactPhone);
  return (
    <div className="aw7 home-end">
      <footer className="aw7-footer">
        <div className="aw7-footer-brand">
          <strong>{name}</strong>
          <small>Tattoo atelier</small>
        </div>
        <nav aria-label="Footer">
          <button type="button" onClick={toTop}>Home</button>
          {photos.length > 0 && <button type="button" onClick={() => onPage("work")}>My work</button>}
          <button type="button" onClick={() => onPage("about")}>About</button>
          <button type="button" onClick={onBook}>Book session</button>
        </nav>
        {whatsapp && (
          <div className="aw7-footer-social">
            <a href={whatsapp} target="_blank" rel="noreferrer">WhatsApp <MessageCircle size={16} aria-hidden="true" /></a>
          </div>
        )}
        <p className="aw7-copy">© {new Date().getFullYear()} {name}. All rights reserved.</p>
      </footer>
    </div>
  );
}
