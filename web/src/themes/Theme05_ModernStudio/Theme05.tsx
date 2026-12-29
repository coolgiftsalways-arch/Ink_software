import { useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import { ArrowUpRight, Menu, X } from "lucide-react";

import "./Theme05.css";
import type { Photo } from "../../api.ts";
import type { Artist } from "../../pages/Booking.tsx";
import { STEPS } from "../../pages/SiteSections.tsx";
import { photoUrl } from "../../photo.ts";
import { Stars } from "../../ui.tsx";
import { useMotion } from "../motion.ts";

const MOST_WORK = 10;

/* The first sentence of the bio, if there is no text for the top. */
function split(bio: string, heroText: string) {
  if (heroText) return [heroText, bio] as const;
  const first = /^.{20,220}?[.!?](?=\s|$)/s.exec(bio)?.[0];
  return first ? [first, bio.slice(first.length).trim()] as const : ["", bio] as const;
}

/* 05 Modern Studio. A dark blue studio with one lamp on. The photo comes out of
   the shadow and fills the screen, the work slides past sideways, and the steps
   stack like cards. All words and photos are the artist's. */
export default function ModernStudio({ artist, years, map, onPage, onBook, onStyle, onPhoto }: {
  artist: Artist;
  years: number;
  map: string;
  onPage: (page: string) => void;
  onBook: () => void;
  onStyle: (style: string) => void;
  onPhoto: (photo: Photo) => void;
}) {
  const { slug, name, city, photos, styles, reviews, questions, awards, slots, heroTitle, address, hours, instagram, contactPhone, contactEmail, startingPricePaise } = artist;
  const root = useRef<HTMLDivElement>(null);
  const [isOpen, setOpen] = useState(false);
  const [lit, setLit] = useState(0); // The style whose photo is shown
  const work = photos.slice(0, MOST_WORK);
  const top = slots.hero ?? photos[0]?.id;
  const portrait = slots.profile ?? photos[1]?.id;
  const last = slots.contact ?? photos[2]?.id ?? photos[0]?.id;
  const [words, bio] = split(artist.bio.trim(), artist.heroText.trim());
  const photoOf = (style: string, index: number) => photos.find((photo) => photo.style === style) ?? photos[index % (photos.length || 1)];
  const count = (style: string) => photos.filter((photo) => photo.style === style).length;

  const numbers = [
    years > 0 && { value: years, end: "+", label: years === 1 ? "year of tattooing" : "years of tattooing" },
    photos.length > 0 && { value: photos.length, label: photos.length === 1 ? "tattoo to look at" : "tattoos to look at" },
    reviews.stars && { value: reviews.stars, digits: 1, label: `out of 5, from ${reviews.total} ${reviews.total === 1 ? "review" : "reviews"}` },
    startingPricePaise && { value: startingPricePaise / 100, start: "₹", label: "is where prices start" },
  ].filter((item) => !!item) as { value: number; start?: string; end?: string; digits?: number; label: string }[];
  const written = (value: number, digits = 0) => value.toLocaleString("en-IN", { minimumFractionDigits: digits, maximumFractionDigits: digits });

  const menu = [
    work.length > 0 && ["work", "My work"],
    styles.length > 0 && ["services", "Styles"],
    ["about", "About"],
    reviews.newest.length > 0 && ["reviews", "Reviews"],
    ["contact", "Contact"],
  ].filter((item): item is string[] => Array.isArray(item));

  const scrollTo = useMotion(root, (page) => {
    const all = (selector: string) => gsap.utils.toArray<HTMLElement>(selector, page);
    const one = (selector: string) => page.querySelector<HTMLElement>(selector);
    const wide = window.matchMedia("(min-width: 901px)").matches;
    const undo: (() => void)[] = [];

    /* The menu leaves when you scroll down and comes back when you scroll up. */
    ScrollTrigger.create({
      start: 0,
      end: "max",
      onUpdate: ({ direction, scroll }) => one(".ms-nav")!.classList.toggle("is-away", direction > 0 && scroll() > innerHeight / 2),
    });
    ScrollTrigger.create({ start: 40, end: "max", toggleClass: { targets: ".ms-nav", className: "is-down" } });

    /* The top: the lamp opens up, the photo fills the screen, the words light up. */
    if (one(".ms-top--photo")) {
      const light = gsap.timeline({ defaults: { ease: "none" }, scrollTrigger: { trigger: ".ms-top", start: "top top", end: "bottom bottom", scrub: true } });
      light
        .to(".ms-hello", { yPercent: -35, autoAlpha: 0, duration: 0.3 }, 0)
        .fromTo(".ms-photo", { scale: 1 }, { scale: wide ? 1.75 : 1.2, duration: 0.55 }, 0)
        .to(".ms-photo i", { opacity: 0, duration: 0.45 }, 0.05)
        .to(".ms-dim", { opacity: 0.68, duration: 0.3 }, 0.25);
      if (one(".ms-say p")) {
        const { words: each } = new SplitText(".ms-say p", { type: "words" });
        light.fromTo(each, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.08, stagger: 0.32 / each.length }, 0.4);
      }
      light.to({}, { duration: 0.12 });
      if (wide) {
        // The photo leans a little towards the mouse.
        const [x, y] = ["x", "y"].map((side) => gsap.quickTo(".ms-photo img", side, { duration: 1.2, ease: "power3" }));
        const lean = (event: PointerEvent) => {
          x!((0.5 - event.clientX / innerWidth) * 26);
          y!((0.5 - event.clientY / innerHeight) * 18);
        };
        page.addEventListener("pointermove", lean);
        undo.push(() => page.removeEventListener("pointermove", lean));
      }
    }

    /* Headings rise out of a line, once the font is there. */
    for (const heading of all(".ms-rise")) {
      SplitText.create(heading, {
        type: "lines",
        mask: "lines",
        autoSplit: true,
        onSplit: ({ lines }) => gsap.from(lines, { yPercent: 105, duration: 1, stagger: 0.1, ease: "power4.out", scrollTrigger: { trigger: heading, start: "top 88%", once: true } }),
      });
    }
    for (const group of all(".ms-in")) {
      gsap.from(group.children, { y: 34, opacity: 0, duration: 0.9, stagger: 0.09, ease: "power3.out", scrollTrigger: { trigger: group, start: "top 86%", once: true } });
    }

    /* The work slides past sideways while you scroll down. */
    const area = one(".ms-work");
    const row = one(".ms-row");
    if (area && row) {
      const far = () => Math.max(0, row.scrollWidth - innerWidth);
      const setHeight = () => {
        area.classList.toggle("is-long", far() > 60);
        area.style.height = far() > 60 ? `${far() + innerHeight}px` : "";
      };
      setHeight();
      ScrollTrigger.addEventListener("refreshInit", setHeight);
      undo.push(() => {
        ScrollTrigger.removeEventListener("refreshInit", setHeight);
        area.classList.remove("is-long");
        area.style.height = "";
      });
      if (far() > 60) {
        const slide = gsap.to(row, {
          x: () => -far(),
          ease: "none",
          scrollTrigger: {
            trigger: area,
            start: "top top",
            end: "bottom bottom",
            scrub: true,
            invalidateOnRefresh: true,
            onUpdate: ({ progress }) => {
              gsap.set(".ms-line i", { scaleX: progress });
              const now = one(".ms-now");
              if (now) now.textContent = String(Math.min(work.length, 1 + Math.floor(progress * work.length))).padStart(2, "0");
            },
          },
        });
        for (const photo of all(".ms-row img")) {
          gsap.fromTo(photo, { xPercent: -7 }, { xPercent: 7, ease: "none", scrollTrigger: { trigger: photo.parentElement, containerAnimation: slide, start: "left right", end: "right left", scrub: true } });
        }
        // With the Tab key, the page scrolls to the photo that has the focus.
        const follow = (event: FocusEvent) => {
          const item = (event.target as HTMLElement).closest("li");
          if (!item || !(event.target as HTMLElement).matches(":focus-visible")) return;
          const middle = item.offsetLeft + item.offsetWidth / 2 - innerWidth / 2;
          scrollTo(area.getBoundingClientRect().top + scrollY + gsap.utils.clamp(0, far(), middle));
        };
        row.addEventListener("focusin", follow);
        undo.push(() => row.removeEventListener("focusin", follow));
      }
    }

    /* Each step slides over the one before, which steps back. */
    const steps = all(".ms-step");
    steps.forEach((step, index) => {
      const next = steps[index + 1];
      if (next) gsap.to(step.firstElementChild, { scale: 0.93, opacity: 0.35, ease: "none", scrollTrigger: { trigger: next, start: "top 85%", end: "top 25%", scrub: true } });
    });

    /* Portrait and the last photo open like a door. */
    for (const frame of all(".ms-open")) {
      gsap.fromTo(frame, { clipPath: "inset(12% 18% 12% 18% round 28px)" }, { clipPath: "inset(0% 0% 0% 0% round 18px)", ease: "none", scrollTrigger: { trigger: frame, start: "top 92%", end: "top 30%", scrub: true } });
      gsap.fromTo(frame.querySelector("img"), { yPercent: -7, scale: 1.16 }, { yPercent: 7, scale: 1.16, ease: "none", scrollTrigger: { trigger: frame, start: "top bottom", end: "bottom top", scrub: true } });
    }

    /* Numbers count up. */
    for (const item of all("[data-count]")) {
      const [value, digits] = [Number(item.dataset.count), Number(item.dataset.digits)];
      const at = { value: 0 };
      gsap.to(at, {
        value,
        duration: 1.5,
        ease: "power2.out",
        onUpdate: () => { item.textContent = written(at.value, digits); },
        scrollTrigger: { trigger: item, start: "top 92%", once: true },
      });
      undo.push(() => { item.textContent = written(value, digits); });
    }

    return () => undo.forEach((step) => step());
  }, artist);

  function go(id: string) {
    setOpen(false);
    const section = document.getElementById(`sec-${id}`);
    if (section) scrollTo(section);
  }
  const book = () => {
    setOpen(false);
    const form = document.getElementById("booking");
    if (form) scrollTo(form);
    else onBook();
  };

  return (
    <div className="ms" ref={root}>
      <header className={`ms-nav ${isOpen ? "is-open" : ""}`}>
        <button type="button" className="ms-brand" onClick={() => { setOpen(false); scrollTo(0); }}>
          {slots.logo ? <img src={photoUrl(slug, slots.logo, "large")} alt={name} /> : name}
        </button>
        <nav aria-label="Sections">
          {menu.map(([id, label]) => <button key={id} type="button" onClick={() => go(id!)}>{label}</button>)}
          <button type="button" className="ms-button" onClick={book}>Book a session</button>
        </nav>
        <button type="button" className="ms-button ms-nav-book" onClick={book}>Book a session</button>
        <button type="button" className="ms-burger" aria-label="Menu" aria-expanded={isOpen} onClick={() => setOpen(!isOpen)}>
          {isOpen ? <X size={24} aria-hidden="true" /> : <Menu size={24} aria-hidden="true" />}
        </button>
      </header>

      <section className={`ms-top ${top ? "ms-top--photo" : ""}`} id="sec-home">
        <div className="ms-stage">
          {top && <div className="ms-photo"><img src={photoUrl(slug, top, "large")} alt="" fetchPriority="high" /><i /></div>}
          <div className="ms-dim" />
          <div className="ms-hello">
            <h1>
              <span><b>{heroTitle.trim() || name}</b></span>
              <span><small>{heroTitle.trim() ? name : `Tattoo artist in ${city}`}</small></span>
            </h1>
            {styles.length > 0 && <p>{styles.slice(0, 4).join(", ")}</p>}
            <div>
              <button type="button" className="ms-button" onClick={book}>Book a session</button>
              {work.length > 0 && <button type="button" className="ms-link" onClick={() => go("work")}>See my work</button>}
            </div>
          </div>
          {words && <div className="ms-say"><p>{words}</p></div>}
        </div>
      </section>

      {work.length > 0 && (
        <section className="ms-work" id="sec-work">
          <div className="ms-pin">
            <header>
              <h2>My work</h2>
              <p className="ms-count" aria-hidden="true"><span className="ms-now">01</span><span className="ms-line"><i /></span>{String(work.length).padStart(2, "0")}</p>
              <button type="button" className="ms-link" onClick={() => onPage("work")}>See all {photos.length > 1 && photos.length} <ArrowUpRight size={17} aria-hidden="true" /></button>
            </header>
            <ul className="ms-row">
              {work.map((photo) => (
                <li key={photo.id}>
                  <button type="button" onClick={() => onPhoto(photo)}>
                    <span><img src={photoUrl(slug, photo.id, "large")} alt={photo.title || `Tattoo by ${name}`} loading="lazy" /></span>
                    {(photo.title || photo.style) && <em>{photo.title || photo.style}</em>}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {styles.length > 0 && (
        <section className="ms-part ms-styles" id="sec-services">
          <div>
            <h2 className="ms-rise">What I tattoo</h2>
            <ul className="ms-in">
              {styles.map((style, index) => (
                <li key={style} className={lit === index ? "is-lit" : ""}>
                  <button type="button" onPointerEnter={() => setLit(index)} onFocus={() => setLit(index)} onClick={() => (count(style) ? onStyle(style) : book())}>
                    <strong>{style}</strong>
                    <small>{count(style) ? `${count(style)} ${count(style) === 1 ? "photo" : "photos"}` : "Ask me about it"}</small>
                    <ArrowUpRight size={20} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
          {photos.length > 0 && (
            <div className="ms-lamp" aria-hidden="true">
              {styles.map((style, index) => <img key={style} className={lit === index ? "is-lit" : ""} src={photoUrl(slug, photoOf(style, index)!.id, "large")} alt="" loading="lazy" />)}
            </div>
          )}
        </section>
      )}

      <section className="ms-part ms-about" id="sec-about">
        {portrait && <div className="ms-open"><img src={photoUrl(slug, portrait, "large")} alt="" loading="lazy" /></div>}
        <div>
          <h2 className="ms-rise">About me</h2>
          <div className="ms-in">
            <p>{bio || `I’m ${name}, a tattoo artist in ${city}. Send me your idea and we’ll talk about it.`}</p>
            {awards.length > 0 && <ul className="ms-awards">{awards.map(({ title, year }) => <li key={title + year}>{title} <small>{year}</small></li>)}</ul>}
            <button type="button" className="ms-link" onClick={() => onPage("about")}>More about me <ArrowUpRight size={17} aria-hidden="true" /></button>
          </div>
        </div>
        {numbers.length > 1 && (
          <dl className="ms-numbers ms-in">
            {numbers.map(({ value, start, end, digits = 0, label }) => (
              <div key={label}><dt>{label}</dt><dd>{start}<span data-count={value} data-digits={digits}>{written(value, digits)}</span>{end}</dd></div>
            ))}
          </dl>
        )}
      </section>

      <section className="ms-part ms-steps">
        <h2 className="ms-rise">From idea to tattoo</h2>
        <ol>
          {STEPS.map(([title, text], index) => (
            <li key={title} className="ms-step" style={{ ["--at" as string]: index }}><div><strong>{title}</strong><p>{text}</p></div></li>
          ))}
        </ol>
      </section>

      {reviews.newest.length > 0 && (
        <section className="ms-part ms-reviews" id="sec-reviews">
          <header>
            <h2 className="ms-rise">What clients say</h2>
            {reviews.total > 3 && <button type="button" className="ms-link" onClick={() => onPage("reviews")}>All {reviews.total} reviews <ArrowUpRight size={17} aria-hidden="true" /></button>}
          </header>
          <ul className="ms-in">
            {reviews.newest.slice(0, 3).map((review) => (
              <li key={review.id}><Stars value={review.stars} />{review.text && <p>{review.text}</p>}<strong>{review.name}</strong></li>
            ))}
          </ul>
        </section>
      )}

      {questions.length > 0 && (
        <section className="ms-part ms-questions">
          <h2 className="ms-rise">Good questions</h2>
          <div className="ms-in">
            {questions.map(({ question, answer }) => <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}
          </div>
        </section>
      )}

      <section className="ms-part ms-contact" id="sec-contact">
        {last && <div className="ms-open"><img src={photoUrl(slug, last, "large")} alt="" loading="lazy" /></div>}
        <div>
          <h2 className="ms-rise">Have a tattoo in mind?</h2>
          <div className="ms-in">
            <p>Send me your idea. It takes about two minutes, and you don’t need an account.</p>
            <button type="button" className="ms-button" onClick={book}>Request a tattoo</button>
            <dl>
              <div><dt>Studio</dt><dd>{address ? <a href={map} target="_blank" rel="noopener noreferrer">{address}, {city}</a> : city}</dd></div>
              {hours && <div><dt>Open</dt><dd>{hours}</dd></div>}
              {contactPhone && <div><dt>Call</dt><dd><a href={`tel:${contactPhone.replace(/[^+0-9]/g, "")}`}>{contactPhone}</a></dd></div>}
              {contactEmail && <div><dt>Email</dt><dd><a href={`mailto:${contactEmail}`}>{contactEmail}</a></dd></div>}
              {instagram && <div><dt>Instagram</dt><dd><a href={`https://www.instagram.com/${encodeURIComponent(instagram)}/`} target="_blank" rel="noopener noreferrer">@{instagram}</a></dd></div>}
            </dl>
          </div>
        </div>
      </section>
    </div>
  );
}
