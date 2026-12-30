import { useEffect, useRef, useState } from "react";
import Lenis from "lenis";

import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { ScrollToPlugin } from "gsap/ScrollToPlugin";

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
  ShieldCheck,
  Menu,
  X,
} from "lucide-react";

import type { Photo } from "../../api.ts";
import { photoUrl } from "../../photo.ts";

import { useEndlessScroll } from "../../useEndlessScroll.ts";
import "./Theme02.css";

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

  awards: {
    title: string;
    year: string;
  }[];

  contactPhone: string;
  contactEmail: string;
  address: string;
  instagram: string;
  hours: string;

  onPage: (page: string) => void;
  onBook: () => void;
}

export default function Theme02(props: Props) {
  const {
    slug,
    name,
    city,
    bio,
    photos,
    years,
    heroTitle,
    heroText,
    heroImageId,
    logoId,
    aboutPhotoId,
    contactImageId,
    styles,
    awards,
    contactPhone,
    contactEmail,
    address,
    instagram,
    hours,
    onBook,
  } = props;

  const root = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const lenisRef = useRef<Lenis | null>(null);

  const [filter, setFilter] = useState("All");
  const [menuOpen, setMenuOpen] = useState(false);

  const sections = [
    { id: "home", label: "Home" },
    ...(photos.length > 0 ? [{ id: "work", label: "My Work" }] : []),
    { id: "about", label: "About" },
    { id: "contact", label: "Contact" },
  ];

  const matching =
    filter === "All"
      ? photos
      : photos.filter(
          (photo) =>
            photo.style.toLowerCase() === filter.toLowerCase()
        );

  const work = matching.length > 0 ? matching : photos;
  const loop = work.length > 1 ? [...work, ...work] : work;
  useEndlessScroll(track, work.length);

  const heroPhoto = heroImageId ?? photos[0]?.id ?? null;

  const aboutPhoto =
    aboutPhotoId ?? photos[1]?.id ?? photos[0]?.id ?? null;

  const shownAwards = awards.filter(
    (award) => award.title.trim() !== ""
  );

  const digits = contactPhone.replace(/[^0-9]/g, "");

  // Smooth section navigation
  function go(id: string) {
    const target = document.getElementById(`sec-${id}`);

    if (!target) return;

    setMenuOpen(false);

    if (lenisRef.current) {
      lenisRef.current.scrollTo(target, { offset: -75, duration: 1.2 });
      return;
    }

    gsap.to(window, {
      duration: 1,
      scrollTo: {
        y: target,
        offsetY: 75,
      },
      ease: "power3.inOut",
    });
  }

  // Gallery navigation
  function slide(direction: number) {
    track.current?.scrollBy({
      left: direction * 350,
      behavior: "smooth",
    });
  }

  // GSAP animations
  useEffect(() => {
    const el = root.current;

    if (!el) return;

    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    // Lenis gives the page a smooth, weighted scroll; GSAP keeps time with it.
    let tick: ((time: number) => void) | null = null;
    if (!reduceMotion) {
      const lenis = new Lenis({ duration: 1.15, smoothWheel: true, touchMultiplier: 1.4 });
      lenisRef.current = lenis;
      lenis.on("scroll", () => ScrollTrigger.update());
      tick = (time: number) => lenis.raf(time * 1000);
      gsap.ticker.add(tick);
      gsap.ticker.lagSmoothing(0);
    }

    const ctx = gsap.context(() => {
      if (reduceMotion) return;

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
          ".aw-kicker",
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

      // Scroll reveal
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
          el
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
    }, el);

    return () => {
      ctx.revert();
      if (tick) gsap.ticker.remove(tick);
      gsap.ticker.lagSmoothing(500, 33);
      lenisRef.current?.destroy();
      lenisRef.current = null;
    };
  }, []);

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

        <nav className={`aw-links ${menuOpen ? "active" : ""}`}>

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
          aria-label="Toggle navigation"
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
            Tattoo Studio &nbsp; / &nbsp;
            {city || "India"} &nbsp; / &nbsp;
            EST. {years > 0 ? new Date().getFullYear() - years : "2021"}
          </p>

          <h1>
            {heroTitle.trim() || name}
          </h1>

          <p className="aw-lead">
            {heroText.trim() ||
              "Bespoke Tattoos for Modern Souls."}
          </p>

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
              href={`https://www.instagram.com/${encodeURIComponent(
                instagram.replace(/^@/, "")
              )}`}
              target="_blank"
              rel="noreferrer"
              aria-label="Instagram"
            >
              <Camera size={19} />
            </a>
          )}

          {digits && (
            <a
              href={`https://wa.me/${digits}`}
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
          onClick={() => go("work")}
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

          {styles.length > 0 && (

            <div className="aw-tabs">

              {["All", ...styles].map((item) => (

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
                key={`${photo.id}-${index}`} aria-hidden={index >= work.length ? true : undefined}
                className="aw-tile"
              >

                <img
                  src={photoUrl(slug, photo.id)}
                  alt={photo.title || "Tattoo artwork"}
                  loading="lazy"
                />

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
            {bio ||
              "We are a creative tattoo studio blending art, culture, and storytelling through ink. Our artists bring unique styles, clean techniques, and a passion for timeless designs."}
          </p>

          {years > 0 && (
            <p className="aw-years">
              {years}+ years of tattooing
            </p>
          )}

          <ul className="aw-features">

            <li>
              <Gem size={25} />
              Experienced Artists
            </li>

            <li>
              <ShieldCheck size={25} />
              Hygienic & Safe
            </li>

            <li>
              <Layers size={25} />
              Custom Designs
            </li>

          </ul>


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

                <a href={`tel:${digits}`}>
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


        <footer className="aw-footer">

          <span>© {new Date().getFullYear()} {name}</span>

          <span>MADE WITH PASSION & INK.</span>

          <button
            type="button"
            onClick={() => go("home")}
          >
            BACK TO TOP ↑
          </button>

        </footer>

      </section>

    </div>
  );
}