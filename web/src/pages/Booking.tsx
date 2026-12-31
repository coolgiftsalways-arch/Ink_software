import { useEffect, useMemo, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router";
import { ArrowUpRight, Camera, Clock, IndianRupee, Mail, MapPin, Phone, Sparkles, X } from "lucide-react";

import type { Part } from "../themes/look.ts";
import { lookOf, themeStyle, THEMES } from "../themes.ts";
import type { HomeProps, RequestStart } from "../themes/home.tsx";
import { homeOf, isLoaded, loadLook } from "../themes/homes.ts";

import { ARTIST_PAGES } from "../../../server/artist-pages.ts";
import { clientPhone } from "../../../server/phone.ts";
import { REQUEST_QUESTIONS } from "../../../server/request-answers.ts";
import type { Source } from "../../../server/sources.ts";
import { findTattooStyle } from "../../../server/tattoo-styles.ts";
import { indiaDay } from "../../../server/time.ts";
import { api, ApiError, dateOf, rupees, type ArtistExtras, type ArtistSlots, type Review, type Photo, type PortfolioDetails } from "../api.ts";
import { NOT_SURE, type Plan } from "../assistant.ts";
import { BUDGETS, SIZES } from "../options.ts";
import { photoUrl } from "../photo.ts";
import { savedRoom, savedRooms, saveRoom } from "../room/saved.ts";
import { isDrawn, useStart } from "../start.ts";
import { Button, DrawnCheck, Field, Glide, Loading, Notice, Stars, useReveal } from "../ui.tsx";
import { Chat, type ChatHandle } from "./Chat.tsx";
import { Lightbox } from "./Lightbox.tsx";
import { CoverName, LookCover } from "./LookCover.tsx";
import { References, type Reference } from "./References.tsx";
import { SiteSections } from "./SiteSections.tsx";
import { StylePick } from "./StylePick.tsx";

gsap.registerPlugin(ScrollTrigger);

const FIRST_PHOTOS = 6;

/* Three photos in a row on a computer. Some get double width, so the last row
   is always full. */
function tile(index: number, count: number) {
  if (count < 3) return "";
  const left = count % 3;
  return (left && index === 0) || (left === 1 && index === 3) ? "wide" : "";
}

const list = new Intl.ListFormat("en-GB", { type: "conjunction" });

function Select({ label, name, options }: { label: string; name: string; options: string[] }) {
  return (
    <Field label={label}>
      {(props) => (
        <select {...props} name={name} defaultValue="" required>
          <option value="" disabled>Choose</option>
          {options.map((option) => <option key={option}>{option}</option>)}
        </select>
      )}
    </Field>
  );
}

/* A second tap takes the answer away again. */
function Choice({ name, ask, options }: (typeof REQUEST_QUESTIONS)[number]) {
  const [chosen, setChosen] = useState("");
  return (
    <div className="field choice" role="group" aria-label={ask}>
      <span>{ask}</span>
      <div>
        {options.map((option) => (
          <button key={option} type="button" aria-pressed={option === chosen} onClick={() => setChosen(option === chosen ? "" : option)}>{option}</button>
        ))}
      </div>
      <input type="hidden" name={name} value={chosen} />
    </div>
  );
}

/* Where this visitor came from: the link says it, or else the app or website
   they were in. */
function cameFrom(search: URLSearchParams, state: unknown): Source {
  const from = search.get("from");
  if (from) return from as Source; // The server only takes the ones it knows
  if ((state as { from?: string } | null)?.from === "directory") return "directory";
  const clues = `${document.referrer.split("/")[2] ?? ""} ${navigator.userAgent}`;
  if (/instagram/i.test(clues)) return "instagram";
  if (/whatsapp|\bwa\.me/i.test(clues)) return "whatsapp";
  return /(^|\.)google\./i.test(clues.split(" ")[0]!) ? "google" : "booking_link";
}

const motion = () => (matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth");

export interface Artist extends PortfolioDetails, ArtistExtras {
  theme: string;
  name: string;
  city: string;
  slug: string;
  ai: boolean; // The assistant uses real AI
  address: string;
  photos: Photo[];
  profilePhotoId: string | null;
  slots: ArtistSlots;
  styleImages: Record<string, string>; // By the id of a tattoo style
  reviews: { total: number; stars: number | null; newest: Review[] };
}

/* The artist's own website: their work, who they are, and the request form.
   Clients open it from the link in the artist's bio. */
export default function Booking({ example }: { example?: Artist }) {
  const { slug, page } = useParams();
  // ?look=clean-white shows the page in another look. Nothing is saved.
  const [search] = useSearchParams();
  const tried = THEMES.find((look) => look.id === search.get("look"))?.id;
  const { state } = useLocation();
  const source = useRef<Source>(undefined);
  useEffect(() => {
    source.current ??= cameFrom(search, state);
  }, [search, state]);
  const navigate = useNavigate();
  const path = `/book/${encodeURIComponent(slug ?? "")}`;
  const drawn = useStart<Artist>(path); // The server already looked it up
  const [loaded, setArtist] = useState(example ?? drawn);
  const wearing = useMemo(() => (loaded && tried ? { ...loaded, theme: tried } : loaded), [loaded, tried]);
  const lookId = wearing && lookOf(wearing.theme).id;
  const [, setLook] = useState<string>(); // Draws the page once its look is there
  const artist = lookId && isLoaded(lookId) ? wearing : undefined;
  // The example has no address of its own, so it remembers which page is open.
  const [examplePage, setExamplePage] = useState("home");
  const wanted = example ? examplePage : (page ?? "home");
  const current = ARTIST_PAGES.includes(wanted) ? wanted : "home";
  const show = (...names: string[]) => names.includes(current);
  const [missing, setMissing] = useState("");
  const [style, setStyle] = useState("");
  const [picked, setPicked] = useState(""); // The tattoo style for the request
  const [showAll, setShowAll] = useState(false);
  const [open, setOpen] = useState<number>();
  const [like, setLike] = useState<Photo>();
  const [buttonNeeded, setButtonNeeded] = useState(false);
  const [atForm, setAtForm] = useState(false);
  const [references, setReferences] = useState<Reference[]>([]);
  const [unsent, setUnsent] = useState(0); // Photos that didn’t arrive
  const [sent, setSent] = useState(false);
  const [room, setRoom] = useState(""); // The end of the private link
  const [rooms, setRooms] = useState(0); // Known after the page is there: only this browser knows them
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const scope = useReveal<HTMLDivElement>(Boolean(artist));
  const hero = useRef<HTMLDivElement & HTMLElement>(null);
  const request = useRef<HTMLElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const chat = useRef<ChatHandle>(null);

  useEffect(() => {
    if (example) return;
    (drawn ? Promise.resolve(drawn) : api<Artist>(path))
      .then((data) => {
        setArtist(data);
        setRoom(savedRoom(data.slug));
        setRooms(savedRooms().length);
        document.title = `${data.name}, tattoo artist in ${data.city}`;
      })
      .catch((loadError: ApiError) => setMissing(loadError.message));
  }, [path, drawn, example]);

  useEffect(() => {
    if (!lookId || isLoaded(lookId)) return;
    loadLook(lookId).then(() => setLook(lookId)).catch(() => setMissing("This page didn’t open. Check your internet and open the link again."));
  }, [lookId]);

  // The button at the bottom of a phone is hidden at the top, which has the
  // same button, and at the form.
  useEffect(() => {
    if (!artist || !hero.current || !request.current) return undefined;
    const visible = new Set<Element>();
    const observer = new IntersectionObserver((entries) => {
      for (const { isIntersecting, target } of entries) {
        if (isIntersecting) visible.add(target);
        else visible.delete(target);
      }
      setButtonNeeded(visible.size === 0);
      setAtForm(visible.has(request.current!));
    });
    observer.observe(hero.current);
    observer.observe(request.current);
    return () => observer.disconnect();
  }, [artist, current]);

  // One long page: a link from another page lands on its section.
  useEffect(() => {
    if (!artist || !lookOf(artist.theme).isOnePage || current !== "home") return;
    const id = window.location.hash.slice(1);
    if (id) document.getElementById(id)?.scrollIntoView({ behavior: motion(), block: "start" });
  }, [artist, current]);

  // Awwads Wing: the hero text fades in, and sections, features and photos
  // rise as you scroll. Off for people who ask their device for less motion.
  useEffect(() => {
    const root = scope.current;
    if (!artist || !root || lookOf(artist.theme).id !== "awwads-wing" || current !== "home") return undefined;
    const media = gsap.matchMedia();
    media.add("(prefers-reduced-motion: no-preference)", () => {
      if (!isDrawn()) gsap.from(root.querySelectorAll(".hero-eyebrow, .hero-name, .hero-meta, .hero-actions"), {
        y: 40, opacity: 0, duration: 1, stagger: 0.15, ease: "expo.out", delay: 0.2,
      });
      gsap.from(".look1-features li", {
        y: 24, opacity: 0, duration: 0.7, stagger: 0.12, ease: "power3.out",
        scrollTrigger: { trigger: ".look1-features", start: "top 90%", once: true },
      });
      gsap.utils.toArray<HTMLElement>(".look1-block", root).forEach((block) => {
        gsap.from(block.querySelectorAll(".look1-label, h2, .look1-sub, .look1-link, .look1-stats div"), {
          y: 36, opacity: 0, duration: 0.8, stagger: 0.1, ease: "power3.out",
          scrollTrigger: { trigger: block, start: "top 85%", once: true },
        });
      });
      gsap.from(".look1-band > *", {
        y: 30, opacity: 0, duration: 0.8, stagger: 0.12, ease: "power3.out",
        scrollTrigger: { trigger: ".look1-band", start: "top 90%", once: true },
      });
      gsap.from(".look1-five li", {
        y: 50, opacity: 0, scale: 0.94, duration: 0.9, stagger: 0.08, ease: "power3.out",
        scrollTrigger: { trigger: ".look1-five", start: "top 88%", once: true },
      });
      gsap.from(".look1-about-teaser img", {
        x: -60, opacity: 0, duration: 1.1, ease: "power3.out",
        scrollTrigger: { trigger: ".look1-about-teaser", start: "top 85%", once: true },
      });
    });
    return () => media.revert();
  }, [artist, current, scope]);

  // Sections slide up a little as they come into view. They are never hidden,
  // so nothing is missing if this doesn't run.
  useEffect(() => {
    if (!artist) return undefined;
    const media = gsap.matchMedia(scope);
    media.add("(prefers-reduced-motion: no-preference)", () => {
      for (const item of gsap.utils.toArray<HTMLElement>("[data-slide]")) {
        if (isDrawn() && item.getBoundingClientRect().top < innerHeight) continue; // Already seen
        gsap.from(item, {
          y: 30,
          duration: 0.8,
          ease: "power3.out",
          scrollTrigger: { trigger: item, start: "top 95%", once: true },
        });
      }
    });
    return () => media.revert();
  }, [artist, scope]);

  // A bar that shows how far you are, and photos that move a little. Off for
  // people who ask their device for less motion.
  useEffect(() => {
    if (!artist) return undefined;
    const bar = document.createElement("div");
    bar.className = "gold-progress";
    bar.style.background = lookOf(artist.theme).accent;
    document.body.appendChild(bar);
    const media = gsap.matchMedia(scope);
    media.add("(prefers-reduced-motion: no-preference)", () => {
      const heroEl = hero.current;
      const heroMove = (event: PointerEvent) => {
        if (event.pointerType !== "mouse") return;
        gsap.to(".hero-img", {
          x: (0.5 - event.clientX / innerWidth) * 36,
          y: (0.5 - event.clientY / innerHeight) * 24,
          duration: 1.2,
          ease: "power3.out",
        });
      };
      if (heroEl?.querySelector(".hero-img")) heroEl.addEventListener("pointermove", heroMove);
      if (current === "work") {
        gsap.from(".gallery li", {
          y: 70,
          opacity: 0,
          duration: 0.9,
          stagger: 0.12,
          ease: "power3.out",
          scrollTrigger: { trigger: ".gallery", start: "top 85%", once: true },
        });
      }
      gsap.fromTo(bar, { scaleX: 0 }, {
        scaleX: 1,
        ease: "none",
        scrollTrigger: { trigger: document.body, start: "top top", end: "bottom bottom", scrub: 0.3 },
      });
      if (current === "home" && scope.current?.querySelector(".marquee")) {
        gsap.to(".marquee-track", { xPercent: -50, duration: 24, ease: "none", repeat: -1, scrollTrigger: { trigger: ".marquee", toggleActions: "play pause resume pause" } }); // Only while it is on the screen
      }
      return () => heroEl?.removeEventListener("pointermove", heroMove);
    });
    return () => {
      media.revert();
      bar.remove();
    };
  }, [artist, current, scope]);

  // Each page of the artist's site has its own address, such as /book/slug/work.
  function openPage(name: string, hash = "") {
    if (example) setExamplePage(name);
    else navigate(`${path}${name === "home" ? "" : `/${name}`}${tried ? `?look=${tried}` : ""}${hash}`);
    window.scrollTo({ top: 0 });
  }
  function goPage(name: string) {
    if (!lookOf(artist?.theme).isOnePage) return openPage(name);
    // These looks are one long page: its links scroll to a section.
    const id = name === "booking" ? name : `sec-${name}`;
    if (current === "home" && name === "home") return window.scrollTo({ top: 0, behavior: motion() });
    if (current === "home" && document.getElementById(id)) {
      return document.getElementById(id)!.scrollIntoView({ behavior: motion(), block: "start" });
    }
    openPage(name);
  }
  const goToForm = () => goPage("booking");

  /* From the short form some looks have. */
  function startRequest(start: RequestStart) {
    for (const key of ["name", "phone", "idea"] as const) {
      const input = field(key);
      if (input && start[key]) input.value = start[key];
    }
    goToForm();
  }

  const field = (name: string) =>
    form.current?.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | undefined;

  /* What the form already has, so the chat only asks the rest. */
  function readForm() {
    const known: Partial<Plan> = {};
    for (const key of ["idea", "placement", "size", "budget", "preferredDate", "name"] as const) {
      const value = field(key)?.value.trim();
      if (value) known[key] = value;
    }
    const phone = field("phone")?.value;
    if (clientPhone(phone)) known.phone = phone!;
    if ((field("adult") as HTMLInputElement | undefined)?.checked) known.adult = "yes";
    return known;
  }

  /* New answers from the chat. */
  function fillIn(plan: Partial<Plan>, changed: (keyof Plan)[]) {
    if (!form.current) return;
    for (const key of changed) {
      if (key === "adult") (field("adult") as HTMLInputElement).checked = true;
      else if (key === "style" || (key === "idea" && plan.idea === NOT_SURE)) {
        const start = plan.style && plan.style !== NOT_SURE ? `${plan.style} tattoo. ` : "";
        field("idea")!.value = `${start}I’m not sure about the design yet.`;
      } else field(key)!.value = plan[key] ?? "";
    }
  }

  /* Sends the form. Returns what went wrong, or "". */
  async function deliver(filled: HTMLFormElement) {
    if (example) {
      const nothing = "This is an example page, so nothing was sent. On your own page, this request goes to your dashboard.";
      setError(nothing);
      return nothing;
    }
    const values = new FormData(filled);
    setBusy(true);
    setError("");
    try {
      const { room } = await api<{ room?: string }>(path, {
        method: "POST",
        body: { ...Object.fromEntries(values), adult: values.has("adult"), source: source.current },
      });
      setRoom(room ?? "");
      if (room && artist) saveRoom(artist.slug, room);
      // The request is there already, so a photo that fails can't undo it.
      let failed = 0;
      for (const photo of room ? references : []) {
        await api(`/room/${room}/photos`, { method: "POST", body: { ...photo, kind: "other" } }).catch(() => { failed += 1; });
      }
      setUnsent(failed);
      setReferences([]);
      setSent(true);
      request.current?.scrollIntoView();
      return "";
    } catch (sendError) {
      const { message } = sendError as Error;
      setError(message);
      return message;
    } finally {
      setBusy(false);
    }
  }

  async function sendFromChat() {
    if (!form.current?.checkValidity()) return "Something in the form is missing. Tap “Check the form”.";
    return deliver(form.current);
  }

  if (missing) {
    return <div className="message"><h1>{missing}</h1><p>Ask the artist for a new link.</p></div>;
  }
  if (!artist) return <Loading />;

  const { name, city, address, photos, bio, startedYear, startingPricePaise, hours } = artist;
  const usedStyles = [...new Set(photos.map((photo) => photo.style).filter(Boolean))];
  const shown = style ? photos.filter((photo) => photo.style === style) : photos;
  const visible = showAll ? shown : shown.slice(0, FIRST_PHOTOS);
  const look = lookOf(artist.theme);
  const links = ([
    ["home", "Home"],
    photos.length > 0 && ["work", "My work"],
    ["about", "About"],
    artist.styles.length > 0 && ["services", "Services"],
    artist.reviews.total > 0 && ["reviews", "Reviews"],
    ["contact", "Contact"],
  ] as const).filter((link) => link !== false);
  const headline = artist.styles.length
    ? `${list.format(artist.styles.slice(0, 3))} tattoo artist`
    : "Tattoo artist";
  const years = startedYear ? new Date().getFullYear() - startedYear : 0;
  const map = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${name}, ${address}, ${city}`)}`;
  const facts = [
    { Icon: IndianRupee, label: "Prices", value: startingPricePaise && `From ${rupees(startingPricePaise)}` },
    { Icon: Clock, label: "Open", value: hours },
    {
      Icon: MapPin,
      label: "Studio",
      value: address && <a href={map} target="_blank" rel="noopener noreferrer">{address}, {city}</a>,
    },
    { Icon: Phone, label: "Call", value: artist.contactPhone && <a href={`tel:${artist.contactPhone.replace(/[^+0-9]/g, "")}`}>{artist.contactPhone}</a> },
    { Icon: Mail, label: "Email", value: artist.contactEmail && <a href={`mailto:${artist.contactEmail}`}>{artist.contactEmail}</a> },
  ].filter((fact) => fact.value);
  const face = artist.profilePhotoId ? (
    <img className="face" src={photoUrl(artist.slug, artist.profilePhotoId)} alt="" />
  ) : (
    <span className="face" aria-hidden="true">{[...name][0]}</span>
  );

  // Some parts of the home page are on the other pages too.
  const onePage = look.isOnePage === true;
  const home = homeOf(look.id);
  const onlyParts: Record<string, Part[] | undefined> = {
    home: onePage ? (home?.parts ?? ["styles", "steps", "reviews", "questions"]) : undefined,
    about: ["numbers", "steps", "ask"], services: ["styles", "steps", "questions", "ask"],
  };
  const sections = show("home", "about", "services") && (
    <SiteSections
      artist={artist}
      look={look}
      only={onlyParts[current]}
      years={years}
      map={map}
      onForm={goToForm}
      onPage={goPage}
      onStyle={(item) => { setStyle(item); openPage("work"); }}
      onPhoto={(photo) => { setStyle(""); setOpen(photos.indexOf(photo)); }}
    />
  );

  const heroPhoto = artist.slots.hero ?? photos[0]?.id;
  const facePhoto = artist.profilePhotoId ?? photos[0]?.id;
  const formPhoto = artist.slots.contact ?? photos[0]?.id;

  const homeProps: HomeProps = {
    slug: artist.slug,
    name,
    city,
    bio: bio || `${name} is a tattoo artist in ${city}. Ask for a consultation to talk about your idea.`,
    photos,
    reviews: artist.reviews.total,
    years,
    heroTitle: artist.heroTitle,
    heroText: artist.heroText,
    heroImageId: artist.slots.hero,
    logoId: artist.slots.logo,
    aboutPhotoId: artist.slots.profile,
    contactImageId: artist.slots.contact,
    styles: artist.styles,
    awards: artist.awards,
    contactPhone: artist.contactPhone,
    contactEmail: artist.contactEmail,
    address,
    instagram: artist.instagram,
    hours,
    onPage: openPage,
    onBook: goToForm,
    onPhoto: (photo: Photo) => { setStyle(""); setOpen(photos.indexOf(photo)); },
    startingPricePaise,
    onRequest: startRequest,
  };
  // This look has the request form right after the work, and the rest below it.
  const formFirst = home?.More !== undefined && onePage && show("home");

  return (
    <div className="artist" data-look={look.id} data-page={current} ref={scope} style={themeStyle(look)}>
      {onePage && home && show("home") && (
        <>
          <div className="home-top" ref={hero} aria-hidden="true" />
          <div className="home-own"><home.Home {...homeProps} /></div>
          {(room || rooms > 0) && (
            <p className="home-rooms">
              {room && <Link className="button button--light" to={`/room/${room}`}>My Design Room</Link>}
              {rooms > (room ? 1 : 0) && <Link className="button button--light" to="/my-chats">My chats</Link>}
            </p>
          )}
        </>
      )}
      {!(onePage && show("home")) && <nav className="site-nav" aria-label="Page">
        <a className="site-brand" href={`/book/${artist.slug}`} onClick={(event) => { event.preventDefault(); goPage("home"); }}>
          {artist.profilePhotoId ? (
            <img className="site-brand-mark site-brand-logo" src={photoUrl(artist.slug, artist.profilePhotoId)} alt="" />
          ) : (
          <svg className="site-brand-mark" viewBox="0 0 64 40" aria-hidden="true">
              <path d="M32 6 L22 34 M32 6 L42 34 M32 6 L32 30" stroke="#d9d2c5" strokeWidth="2" fill="none" />
              <path d="M4 18 Q14 6 26 12 Q18 16 16 22 Q10 22 4 18Z" fill="#c9c3b6" />
              <path d="M60 18 Q50 6 38 12 Q46 16 48 22 Q54 22 60 18Z" fill="#c9c3b6" />
            </svg>
          )}
          <span>
            <strong>{name}</strong>
            <small>Tattoo studio</small>
          </span>
        </a>
        <div className="site-nav-links">
          {links.map(([id, label]) => (
            <button key={id} type="button" className={current === id ? "is-active" : ""} aria-current={current === id ? "page" : undefined} onClick={() => goPage(id)}>
              {label}
            </button>
          ))}
        </div>
        <button type="button" className="site-nav-cta" onClick={goToForm}>
          Request a Tattoo <ArrowUpRight size={18} aria-hidden="true" />
        </button>
      </nav>}
      {!onePage && <section className="hero" ref={hero} data-layout={look.layout} hidden={!show("home")}>
        {look.layout === "cover"
          ? <LookCover look={look} photos={[...new Set([heroPhoto, ...photos.map((photo) => photo.id)])].slice(0, 3).flatMap((id) => (id ? photoUrl(artist.slug, id, "large") : []))} />
          : heroPhoto && <img className="hero-img" src={photoUrl(artist.slug, heroPhoto, "large")} alt="" />}
        {artist.instagram && (
          <div className="hero-social">
            <a href={`https://www.instagram.com/${artist.instagram}/`} target="_blank" rel="noopener noreferrer" aria-label="Instagram">
              <Camera size={20} />
            </a>
          </div>
        )}
        <div className="hero-copy">
          {headline && <p className="hero-eyebrow">{headline}</p>}
          {artist.styles[0] && <p className="hero-script">{artist.styles[0]}</p>}
          {look.layout === "cover" ? <CoverName name={name} /> : <h1 className="hero-name">{name}</h1>}
          {artist.reviews.stars && (
            <p className="rated">
              <Stars value={artist.reviews.stars} />
              <button type="button" onClick={() => openPage("reviews")}>
                {artist.reviews.stars} from {artist.reviews.total} {artist.reviews.total === 1 ? "review" : "reviews"}
              </button>
            </p>
          )}
          <div className="hero-actions">
            <Button kind="coral" onClick={goToForm}>Request a tattoo</Button>
            {photos.length > 0 && (
              <button type="button" className="button button--light" onClick={() => goPage("work")}>
                View my work
              </button>
            )}
            {room && <Link className="button button--light" to={`/room/${room}`}>My Design Room</Link>}
            {rooms > (room ? 1 : 0) && <Link className="button button--light" to="/my-chats">My chats</Link>}
          </div>
        </div>
        <p className="hero-meta">{city}</p>
      </section>}
      {!onePage && artist.styles.length > 0 && (
        <div className="marquee" aria-hidden="true" hidden={!show("home")}>
          <div className="marquee-track">
            {[0, 1].map((copy) => (
              <span key={copy}>
                {artist.styles.map((item) => <em key={item}>{item}</em>)}
              </span>
            ))}
          </div>
        </div>
      )}
      {onePage && show("home") && !formFirst && sections}
        <div className="profile" hidden={show("services") || (show("home") && !onePage)}>
        <div className="profile-main">
          <section className="card about about-split" id="about" data-slide hidden={!show("about")}>
            {facePhoto && <img loading="lazy" className="about-img" src={photoUrl(artist.slug, facePhoto, "large")} alt="" />}
            <div>
              <p className="eyebrow">About</p>
              <h2>{name}</h2>
              <p className="about-bio">{bio || `${name} is a tattoo artist in ${city}. Ask for a consultation to talk about your idea.`}</p>
              <button type="button" className="know-more" onClick={goToForm}>Request a tattoo ↗</button>
            </div>
          </section>

          {photos.length > 0 && (
            <section className="card work" data-slide hidden={!show("work")}>
              <h2>My work</h2>
              {usedStyles.length > 1 && (
                <div className="filters" role="group" aria-label="Style">
                  <Glide at={style} />
                  {["", ...usedStyles].map((item) => (
                    <button key={item} type="button" aria-pressed={style === item} onClick={() => setStyle(item)}>
                      {item || "All"}
                    </button>
                  ))}
                </div>
              )}
              <ul className={`gallery gallery--${Math.min(visible.length, 3)}`}>
                {visible.map((photo, index) => (
                  <li key={photo.id} className={tile(index, visible.length)}>
                    <button type="button" onClick={() => setOpen(index)}>
                      <img
                        src={photoUrl(artist.slug, photo.id, tile(index, visible.length) || visible.length < 3 ? "large" : "small")}
                        alt={photo.title || `Tattoo by ${name}`}
                        loading="lazy"
                      />
                      {photo.title && <span>{photo.title}</span>}
                    </button>
                  </li>
                ))}
              </ul>
              {visible.length < shown.length && (
                <button type="button" className="show-all" onClick={() => setShowAll(true)}>
                  Show all {shown.length} photos
                </button>
              )}
            </section>
          )}

          {artist.reviews.total > 0 && (
            <section className="card" id="reviews" data-slide hidden={!show("reviews")}>
              <h2>Reviews</h2>
              <p className="muted-note">Only from clients whose tattoo was done here.</p>
              <ul className="review-list">
                {artist.reviews.newest.map((review) => (
                  <li className="review" key={review.id}>
                    <header><strong>{review.name}</strong><Stars value={review.stars} /><time dateTime={review.createdAt}>{dateOf(review.createdAt)}</time></header>
                    {review.text && <p>{review.text}</p>}
                    {review.reply && <blockquote><strong>{name}</strong> {review.reply}</blockquote>}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {startedYear && (
          <section className="card experience" data-slide hidden={!show("about")}>
              <h2>Experience</h2>
              <div>
                {face}
                <p>
                  <strong>Tattoo artist</strong>
                  {name}
                  <small>
                    {startedYear} to now{years > 0 && `, ${years} ${years === 1 ? "year" : "years"}`}
                  </small>
                  <small>{city}</small>
                </p>
              </div>
            </section>
          )}

          {(show("booking", "contact") || (show("home") && onePage)) && !sent && (
            <StylePick artist={artist} chosen={picked} onChoose={setPicked} />
          )}

          <section className="booking" id="booking" hidden={!(show("booking", "contact") || (show("home") && onePage))}>
            <aside className="booking-intro">
              <p className="eyebrow">Booking</p>
              <h2>Book your tattoo</h2>
              <p>Share your idea, placement and details. I'll get back to you shortly.</p>
              {formPhoto && <img loading="lazy" src={photoUrl(artist.slug, formPhoto, "large")} alt="" />}
            </aside>
            <main className="card request" ref={request}>
            {sent ? (
              <div className="book-sent" role="status">
                <DrawnCheck size={58} />
                <h2>Request sent</h2>
                <p>{name} will reply to you on WhatsApp with a price and a date.</p>
                {unsent > 0 && (
                  <Notice>{unsent === 1 ? "One photo" : `${unsent} photos`} didn’t arrive. Please add {unsent === 1 ? "it" : "them"} again in your Design Room.</Notice>
                )}
                {room && (
                  <>
                    <p><strong>Want to see it on you first?</strong> Add a photo of the spot, and chat with {name} about the design.</p>
                    <Link className="button button--coral" to={`/room/${room}`}>Open your Design Room</Link>
                    <small>To come back later, open this page again in this browser.</small>
                  </>
                )}
              </div>
            ) : (
              <>
                <h2>Tell me about your tattoo</h2>
                <div className="fill">
                  <p><strong>Don’t like forms?</strong> Answer by voice or text, and the form fills itself in.</p>
                  <button type="button" onClick={() => chat.current?.fillForm()}>
                    <Sparkles size={19} aria-hidden="true" /> Fill with AI
                  </button>
                </div>
                <form className="form" ref={form} onSubmit={(event) => {
                  event.preventDefault();
                  void deliver(event.currentTarget);
                }}>
                  {like && (
                    <div className="like">
                      <img loading="lazy" src={photoUrl(artist.slug, like.id)} alt="" />
                      <p><strong>Something like this</strong>{like.title}</p>
                      <button type="button" className="round" aria-label="Remove this photo" onClick={() => setLike(undefined)}>
                        <X size={18} aria-hidden="true" />
                      </button>
                      <input type="hidden" name="photoId" value={like.id} />
                    </div>
                  )}
                  <input type="hidden" name="themeId" value={picked} />
                  {picked && <p className="style-picked">Style: <strong>{findTattooStyle(picked)?.title}</strong></p>}
                  <Field label="Your tattoo idea">
                    {(props) => (
                      <textarea {...props} name="idea" rows={4} maxLength={1500} placeholder="e.g. Black and grey fern" required />
                    )}
                  </Field>
                  <References photos={references} onChange={setReferences} />
                  <Field label="Where on your body" name="placement" maxLength={60} placeholder="e.g. Inner forearm" required />
                  <div className="pair">
                    <Select label="Size" name="size" options={SIZES} />
                    <Select label="Budget" name="budget" options={BUDGETS} />
                  </div>
                  <fieldset className="choices-more">
                    <legend>Helps with the price (optional)</legend>
                    {REQUEST_QUESTIONS.map((question) => <Choice key={question.name} {...question} />)}
                  </fieldset>
                  <Field label="Preferred date (optional)" name="preferredDate" type="date" min={indiaDay()} />
                  <div className="pair">
                    <Field label="Your name" name="name" autoComplete="name" maxLength={80} required />
                    <Field label="WhatsApp number" name="phone" type="tel" autoComplete="tel" placeholder="98765 43210" required />
                  </div>
                  {/* A trap for bots. People never see it. */}
                  <div className="trap" aria-hidden="true">
                    <label>Website <input name="website" tabIndex={-1} autoComplete="off" /></label>
                  </div>
                  <label className="check">
                    <input type="checkbox" name="adult" required /> I am 18 or older
                  </label>
                  <Notice>{error}</Notice>
                  <Button type="submit" kind="coral" busy={busy}>Send request</Button>
                  <small>
                    Your details are shared only with {artist.name}, so they can reply to you.{" "}
                    <a href="/privacy-policy" target="_blank" rel="noreferrer">Privacy Policy</a>
                  </small>
                </form>
              </>
            )}
            </main>
          </section>
        </div>

        {facts.length > 0 && (
          <aside className={`profile-side ${buttonNeeded && !sent ? "profile-side--low" : ""}`} hidden={!show("contact", "booking")}>
            <section className="card">
              <h2>Good to know</h2>
              <dl>
                {facts.map(({ Icon, label, value }) => (
                  <div key={label}>
                    <dt><Icon size={17} aria-hidden="true" /> {label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          </aside>
        )}
      </div>

      {formFirst && home?.More && <div className="home-own"><home.More {...homeProps} /></div>}
      {(formFirst || !(onePage && show("home"))) && sections}

      <Chat ref={chat} artist={artist} canRequest={!sent} isQuiet={atForm || sent} atForm={atForm && !sent} raised={buttonNeeded && !sent} readForm={readForm} onPlan={fillIn} onSend={sendFromChat} onGoToForm={goToForm} room={room} />

      {buttonNeeded && !sent && (
        <div className="sticky-cta">
          <strong>{name}</strong>
          <Button kind="coral" onClick={goToForm}>Request a tattoo</Button>
        </div>
      )}
      {onePage && show("home") && home?.End ? <div className="home-own"><home.End {...homeProps} /></div> : <footer className="site-footer">
        <span className="site-footer-name">{name}</span>
        <div className="site-footer-links">
          {links.map(([id, label]) => <button key={id} type="button" onClick={() => goPage(id)}>{label}</button>)}
        </div>
        <span className="site-footer-meta">{city} · &copy; {new Date().getFullYear()}</span>
      </footer>}
      {open !== undefined && shown[open] && (
        <Lightbox
          photos={shown}
          index={open}
          slug={artist.slug}
          onMove={setOpen}
          onClose={() => setOpen(undefined)}
          onChoose={(photo) => {
            setLike(photo);
            setOpen(undefined);
            // After the photo has closed and the page can scroll again.
            setTimeout(goToForm, 50);
          }}
        />
      )}
    </div>
  );
}
