import { useEffect, useRef, useState } from "react";

import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Camera,
  Clock,
  Gem,
  Layers,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  PenTool,
  Menu,
  X,
} from "lucide-react";

import { rupees } from "../../api.ts";
import { photoUrl } from "../../photo.ts";

import { callLink, endless, instagramLink, OpenPhoto, photoStyles, toTop, whatsappLink, type HomeProps } from "../home.tsx";
import { useMotion } from "../motion.ts";
import { useEndlessScroll } from "../../useEndlessScroll.ts";
import "./Theme02.css";

/* The parts marked aw-reveal rise as they come into view. */
function reveal() {
  gsap.utils
    .toArray<HTMLElement>(".aw-reveal")
    .forEach((element) => {
      gsap.from(element, {
        y: 65,
        opacity: 0,
        duration: 1,
        ease: "power3.out",
        scrollTrigger: {
          trigger: element,
          start: "top 85%",
          once: true,
        },
      });
    });
}

/* 02 Awwads Wing, by Ahmad. Cream, black and red, one long page: Home, My work, the
   request form (pages/Booking.tsx), then About and Contact (AwwadsWingMore). Only the
   text and the pictures come from the artist. */
export default function AwwadsWing(props: HomeProps) {
  const { slug, name, city, photos, years, heroTitle, heroText, heroImageId, logoId, contactPhone, contactEmail, instagram, startingPricePaise, onBook, onPhoto } = props;
  const root = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const [filter, setFilter] = useState("All");
  const [menuOpen, setMenuOpen] = useState(false);

  const sections = [
    { id: "home", label: "Home" },
    ...(photos.length > 0 ? [{ id: "work", label: "My Work" }] : []),
    { id: "about", label: "About" },
    { id: "contact", label: "Contact" },
  ];
  const usedStyles = photoStyles(photos);
  const work = filter === "All" ? photos : photos.filter((photo) => photo.style === filter);
  const { loop, count } = endless(work);
  const move = useEndlessScroll(track, count);
  const heroPhoto = heroImageId ?? photos[0]?.id ?? null;
  const whatsapp = whatsappLink(contactPhone);

  function go(id: string) {
    const target = document.getElementById(`sec-${id}`);
    if (!target) return;
    setMenuOpen(false);
    scrollTo(Math.max(0, target.getBoundingClientRect().top + window.scrollY - 75)); // Below the menu
  }

  // Gallery navigation
  function slide(direction: number) {
    move(direction * 350);
  }

  const scrollTo = useMotion(root, (page) => {
    const intro = gsap.timeline({
      defaults: {
        ease: "power3.out",
      },
    });

    intro
      .from(".aw-nav", {
        y: -40,
        opacity: 0,
        duration: 0.8,
      })
      .from(
        ".aw-hero .aw-kicker",
        {
          y: 20,
          opacity: 0,
          duration: 0.7,
        },
        "-=0.3"
      )
      .from(
        ".aw-hero h1",
        {
          y: 100,
          opacity: 0,
          duration: 1.1,
        },
        "-=0.4"
      )
      .from(
        ".aw-lead",
        {
          y: 30,
          opacity: 0,
          duration: 0.8,
        },
        "-=0.5"
      )
      .from(
        ".aw-actions",
        {
          y: 30,
          opacity: 0,
          duration: 0.8,
        },
        "-=0.4"
      );

    gsap.fromTo(
      ".aw-hero-img",
      {
        clipPath: "inset(100% 0% 0% 0%)",
        scale: 1.12,
      },
      {
        clipPath: "inset(0% 0% 0% 0%)",
        scale: 1,
        duration: 1.6,
        ease: "power4.inOut",
      }
    );

    gsap.from(".aw-disc", {
      scale: 0.5,
      opacity: 0,
      duration: 1.5,
      ease: "power3.out",
    });

    reveal();

    // Gallery animation
    gsap.from(".aw-tile", {
      y: 60,
      opacity: 0,
      stagger: 0.12,
      duration: 1,
      ease: "power3.out",
      scrollTrigger: {
        trigger: ".aw-track",
        start: "top 85%",
        once: true,
      },
    });

    // Navbar background on scroll
    ScrollTrigger.create({
      start: 40,
      onToggle: (self) => {
        page
          .querySelector(".aw-nav")
          ?.classList.toggle("is-scrolled", self.isActive);
      },
    });

    // Parallax hero
    gsap.to(".aw-hero-img", {
      yPercent: 12,
      ease: "none",
      scrollTrigger: {
        trigger: ".aw-hero",
        start: "top top",
        end: "bottom top",
        scrub: true,
      },
    });
  }, slug);

  return (
    <div className="aw" ref={root}>

      {/* NAVIGATION */}

      <header className="aw-nav">

        <button
          className="aw-brand"
          type="button"
          onClick={() => go("home")}
        >
          {logoId ? (
            <img
              src={photoUrl(slug, logoId, "large")}
              alt={name}
            />
          ) : (
            name
          )}
        </button>

        <nav className={`aw-links ${menuOpen ? "active" : ""}`} aria-label="Sections">

          {sections.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => go(item.id)}
            >
              {item.label}
            </button>
          ))}

        </nav>

        <button
          className="aw-cta"
          type="button"
          onClick={onBook}
        >
          Book Session
          <ArrowUpRight size={16} />
        </button>

        <button
          className="aw-menu"
          type="button"
          onClick={() => setMenuOpen(!menuOpen)}
          aria-label={menuOpen ? "Close menu" : "Open menu"}
          aria-expanded={menuOpen}
        >
          {menuOpen ? <X /> : <Menu />}
        </button>

      </header>


      {/* HERO */}

      <section className="aw-hero" id="sec-home">

        <div className="aw-rail">

          {sections.map((item, index) => (
            <button
              key={item.id}
              type="button"
              onClick={() => go(item.id)}
            >
              {String(index + 1).padStart(2, "0")}
            </button>
          ))}

        </div>


        <div className="aw-hero-copy">

          <p className="aw-kicker">
            {["Tattoo Studio", city, years > 0 && `Since ${new Date().getFullYear() - years}`].filter(Boolean).join("  /  ")}
          </p>

          <h1>
            {heroTitle.trim() || name}
          </h1>

          <p className="aw-lead">
            {heroText.trim() ||
              "Bespoke Tattoos for Modern Souls."}
          </p>

          {startingPricePaise && <p className="home-price">Tattoos from <strong>{rupees(startingPricePaise)}</strong></p>}

          <div className="aw-red-line" />

          <div className="aw-actions">

            <button
              className="aw-btn"
              type="button"
              onClick={onBook}
            >
              Book Session
              <ArrowUpRight size={17} />
            </button>

            {photos.length > 0 && (
              <button
                className="aw-btn aw-btn-line"
                type="button"
                onClick={() => go("work")}
              >
                View My Work
              </button>
            )}

          </div>

        </div>


        <div className="aw-hero-art">

          <span className="aw-disc" />

          {heroPhoto && (
            <img
              className="aw-hero-img"
              src={photoUrl(slug, heroPhoto, "large")}
              alt={name}
            />
          )}

          <span className="aw-hero-text">
            TATTOO • ART • CULTURE
          </span>

        </div>


        <div className="aw-social">

          {instagram.trim() && (
            <a
              href={instagramLink(instagram)}
              target="_blank"
              rel="noreferrer"
              aria-label="Instagram"
            >
              <Camera size={19} />
            </a>
          )}

          {whatsapp && (
            <a
              href={whatsapp}
              target="_blank"
              rel="noreferrer"
              aria-label="WhatsApp"
            >
              <MessageCircle size={19} />
            </a>
          )}

          {contactEmail.trim() && (
            <a
              href={`mailto:${contactEmail}`}
              aria-label="Email"
            >
              <Mail size={19} />
            </a>
          )}

        </div>


        <button
          className="aw-scroll"
          type="button"
          onClick={() => go(photos.length > 0 ? "work" : "about")}
        >
          SCROLL ↓
        </button>

      </section>


      {/* MY WORK */}

      {photos.length > 0 && (

        <section
          className="aw-block aw-work"
          id="sec-work"
        >

          <svg
            className="aw-brush"
            viewBox="0 0 1440 80"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <path d="M0,46 C220,10 420,70 720,36 C1000,6 1200,64 1440,28 L1440,80 L0,80 Z" />
          </svg>


          <div className="aw-work-head aw-reveal">

            <div>

              <p className="aw-kicker">
                02 / My Work
              </p>

              <h2>
                MY <span>WORK</span>
              </h2>

            </div>

            <p className="aw-bio">
              A curated selection of tattoos —
              from minimal to bold, classic to contemporary.
            </p>

          </div>


          {/* FILTERS */}

          {usedStyles.length > 1 && (

            <div className="aw-tabs">

              {["All", ...usedStyles].map((item) => (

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

          )}


          {/* GALLERY */}

          <div className="aw-track" ref={track}>

            {loop.map((photo, index) => (

              <figure
                key={index} aria-hidden={(count > 0 && index >= count) || undefined}
                className="aw-tile"
              >

                <img
                  src={photoUrl(slug, photo.id)}
                  alt={photo.title || "Tattoo artwork"}
                  loading="lazy"
                />

                <OpenPhoto photo={photo} isCopy={count > 0 && index >= count} onPhoto={onPhoto} />

                <figcaption>
                  {photo.title || "Tattoo Artwork"}
                </figcaption>

              </figure>

            ))}

          </div>


          <div className="aw-arrows">

            <button
              type="button"
              aria-label="Previous"
              onClick={() => slide(-1)}
            >
              <ArrowLeft />
            </button>

            <button
              type="button"
              className="is-red"
              aria-label="Next"
              onClick={() => slide(1)}
            >
              <ArrowRight />
            </button>

          </div>

        </section>

      )}

    </div>
  );
}

/* Below the request form. */
export function AwwadsWingMore(props: HomeProps) {
  const { slug, name, city, bio, photos, years, aboutPhotoId, contactImageId, styles, awards, contactPhone, contactEmail, address, hours, onBook } = props;
  const root = useRef<HTMLDivElement>(null);
  const aboutPhoto = aboutPhotoId ?? photos[1]?.id ?? photos[0]?.id ?? null;
  const shownAwards = awards.filter((award) => award.title.trim() !== "");

  useEffect(() => {
    const media = gsap.matchMedia(root);
    media.add("(prefers-reduced-motion: no-preference)", reveal);
    return () => media.revert();
  }, [slug]);

  return (
    <div className="aw" ref={root}>

      {/* ABOUT */}

      <section
        className="aw-block aw-about"
        id="sec-about"
      >

        <div className="aw-about-copy aw-reveal">

          <p className="aw-kicker">
            03 / About
          </p>

          <h2>
            ABOUT
            <br />
            <span>THE STUDIO</span>
          </h2>

          <p className="aw-bio">
            {bio}
          </p>

          {years > 0 && (
            <p className="aw-years">
              {years}+ years of tattooing
            </p>
          )}

          {styles.length > 0 && (

            <ul className="aw-features">

              {styles.slice(0, 3).map((style, index) => {
                const Icon = [Gem, PenTool, Layers][index]!;
                return (
                  <li key={style}>
                    <Icon size={25} />
                    {style}
                  </li>
                );
              })}

            </ul>

          )}


          {shownAwards.length > 0 && (

            <ul className="aw-awards">

              {shownAwards.map((award, index) => (

                <li key={`${award.title}-${index}`}>

                  <strong>{award.title}</strong>

                  <span>{award.year}</span>

                </li>

              ))}

            </ul>

          )}

        </div>


        <div className="aw-about-art aw-reveal">

          {aboutPhoto && (

            <img
              src={photoUrl(slug, aboutPhoto, "large")}
              alt={`${name} tattoo studio`}
              loading="lazy"
            />

          )}

          <span className="aw-about-stamp">
            ART / CULTURE / INK
          </span>

        </div>

      </section>


      {/* CONTACT */}

      <section
        className="aw-block aw-contact"
        id="sec-contact"
      >

        <div className="aw-contact-copy aw-reveal">

          <p className="aw-kicker">
            04 / Contact
          </p>

          <h2>
            GET IN
            <br />
            <span>TOUCH</span>
          </h2>

          <p className="aw-bio">
            Have a design in mind or want to book a session?
            Let's create something meaningful.
          </p>


          <ul className="aw-details">

            {contactPhone.trim() && (

              <li>
                <Phone size={19} />

                <a href={callLink(contactPhone)}>
                  {contactPhone}
                </a>
              </li>

            )}

            {contactEmail.trim() && (

              <li>
                <Mail size={19} />

                <a href={`mailto:${contactEmail}`}>
                  {contactEmail}
                </a>
              </li>

            )}

            {(address.trim() || city) && (

              <li>
                <MapPin size={19} />

                {address.trim() || city}
              </li>

            )}

            {hours.trim() && (

              <li>
                <Clock size={19} />

                {hours}
              </li>

            )}

          </ul>


          <button
            type="button"
            className="aw-btn aw-contact-btn"
            onClick={onBook}
          >
            Book Your Session
            <ArrowUpRight size={17} />
          </button>

        </div>


        <div className="aw-contact-art">

          {contactImageId ? (

            <img
              className="aw-contact-img"
              src={photoUrl(slug, contactImageId, "large")}
              alt="Tattoo studio"
              loading="lazy"
            />

          ) : aboutPhoto && (

            <img
              className="aw-contact-img"
              src={photoUrl(slug, aboutPhoto, "large")}
              alt="Tattoo artwork"
              loading="lazy"
            />

          )}

        </div>
      </section>

    </div>
  );
}

export function AwwadsWingEnd({ name }: HomeProps) {
  return (
    <div className="aw home-end">
      <footer className="aw-footer">
        <span>© {new Date().getFullYear()} {name}</span>
        <span>Made with passion &amp; ink.</span>
        <button type="button" onClick={toTop}>Back to top ↑</button>
      </footer>
    </div>
  );
}
