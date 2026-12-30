import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { ArrowUpRight, Camera, Clock, IndianRupee, MapPin, Sparkles, X } from "lucide-react";

import "../Style/Bookings.css"
import "../Style/looks.css"
import { DEFAULT_THEME, THEMES, themeStyle } from "../themes.ts";

import { clientPhone } from "../../../server/phone.ts";
import { indiaDay } from "../../../server/time.ts";
import { api, ApiError, dateOf, rupees, type ArtistSlots, type Review, type Photo, type PortfolioDetails } from "../api.ts";
import { NOT_SURE, type Plan } from "../assistant.ts";
import { BUDGETS, SIZES } from "../options.ts";
import { photoUrl } from "../photo.ts";
import { savedRoom, savedRooms, saveRoom } from "../room/saved.ts";
import { isDrawn, useStart } from "../start.ts";
import { Button, DrawnCheck, Field, Glide, Loading, Notice, Stars, useReveal } from "../ui.tsx";
import { Chat, type ChatHandle } from "./Chat.tsx";
import { Lightbox } from "./Lightbox.tsx";
import DarkHome from "../themes/Theme01_DarkLuxury/Theme01.tsx";
import Theme02 from "../themes/Theme02_AwwadsWing/Theme02.tsx";
import Theme03 from "../themes/Theme03_MinimalEditorial/Theme03.tsx";
import Theme04 from "../themes/Theme04_NeoBrutalist/Theme04.tsx";
import Theme05 from "../themes/Theme05_ModernStudio/Theme05.tsx";
import Theme06 from "../themes/Theme06_Monochrome/Theme06.tsx";
import Theme07 from "../themes/Theme07_VintageCraft/Theme07.tsx";
import Theme08 from "../themes/Theme08_InkJournal/Theme08.tsx";
import Theme09 from "../themes/Theme09_ArtisticCollage/Theme09.tsx";
import { TATTOO_THEMES, findTattooTheme } from "../../../server/tattooThemes.ts";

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

export interface Artist extends PortfolioDetails {
  theme: string;
  heroSize?: string;
  heroPosition?: string;
  name: string;
  city: string;
  slug: string;
  ai: boolean; // The assistant uses real AI
  address: string;
  photos: Photo[];
  profilePhotoId: string | null;
  slots?: ArtistSlots;
  styleImages?: Record<string, string>;
  reviews: { total: number; stars: number | null; newest: Review[] };
}

/* The artist's own website: their work, who they are, and the request form.
   Clients open it from the link in the artist's bio. */
export default function Booking({ example }: { example?: Artist }) {
  const { slug, page } = useParams();
  // ?look=<id> previews another look for this visit only. Nothing is saved.
  const [search] = useSearchParams();
  const previewLook = search.get("look");
  const navigate = useNavigate();
  const path = `/book/${encodeURIComponent(slug ?? "")}`;
  const drawn = useStart<Artist>(path); // The server already looked it up
  const [artist, setArtist] = useState(example ?? drawn);
  const known = ["home", "work", "about", "services", "reviews", "pre-care", "contact", "booking"];
  const current = known.includes(page ?? "") ? (page as string) : "home";
  const show = (name: string | string[]) => (Array.isArray(name) ? name : [name]).includes(current);
  const [missing, setMissing] = useState("");
  const [style, setStyle] = useState("");
  const [styleId, setStyleId] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [open, setOpen] = useState<number>();
  const [like, setLike] = useState<Photo>();
  const [buttonNeeded, setButtonNeeded] = useState(false);
  const [sent, setSent] = useState(false);
  const [room, setRoom] = useState(""); // The end of the private link
  const [rooms, setRooms] = useState(0); // Known after the page is there: only this browser knows them
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const scope = useReveal<HTMLDivElement>(Boolean(artist));
  const hero = useRef<HTMLElement>(null);
  const work = useRef<HTMLElement>(null);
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

  // The button at the bottom of a phone is only there between the top, which
  // has the same button, and the form.
  useEffect(() => {
    if (!artist || !hero.current || !request.current) return undefined;
    const visible = new Set<Element>();
    const observer = new IntersectionObserver((entries) => {
      for (const { isIntersecting, target } of entries) {
        if (isIntersecting) visible.add(target);
        else visible.delete(target);
      }
      setButtonNeeded(visible.size === 0);
    });
    observer.observe(hero.current);
    observer.observe(request.current);
    return () => observer.disconnect();
  }, [artist]);

  // Awwads Wing: a link from another page lands on its section.
  useEffect(() => {
    if (!artist) return;
    const id = window.location.hash.slice(1);
    if (id) document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [artist, current]);

  // Awwads Wing: the hero text fades in, and sections, features and photos
  // rise as you scroll. Off for people who ask their device for less motion.
  useEffect(() => {
    const root = scope.current;
    if (!artist || !root) return undefined;
    const media = gsap.matchMedia();
    media.add("(prefers-reduced-motion: no-preference)", () => {
      gsap.from(root.querySelectorAll(".hero-eyebrow, .hero-name, .hero-meta, .hero-actions"), {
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
  }, [artist, current, artist?.theme, scope]);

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

  // Motion for the page: an intro, parallax on the banner, gallery reveals, a
  // gold progress bar and a button that follows the pointer. Off for people who
  // ask their device for less motion.
  useEffect(() => {
    if (!artist) return undefined;
    const bar = document.createElement("div");
    bar.className = "gold-progress";
    document.body.appendChild(bar);
    const cta = document.querySelector<HTMLElement>(".artist .profile-top .button--coral");
    const move = (event: PointerEvent) => {
      if (!cta) return;
      const box = cta.getBoundingClientRect();
      gsap.to(cta, {
        x: (event.clientX - (box.left + box.width / 2)) * 0.25,
        y: (event.clientY - (box.top + box.height / 2)) * 0.35,
        duration: 0.4,
        ease: "power3.out",
      });
    };
    const leave = () => {
      if (cta) gsap.to(cta, { x: 0, y: 0, duration: 0.8, ease: "elastic.out(1, 0.4)" });
    };
    const heroMove = (event: PointerEvent) => {
      const img = document.querySelector<HTMLElement>(".artist .hero-img");
      if (!img) return;
      const x = event.clientX / window.innerWidth - 0.5;
      const y = event.clientY / window.innerHeight - 0.5;
      gsap.to(img, { x: -x * 36, y: -y * 24, duration: 1.2, ease: "power3.out" });
    };
    const heroEl = hero.current;
    const media = gsap.matchMedia();
    media.add("(prefers-reduced-motion: no-preference)", () => {
      if (heroEl) {
        heroEl.addEventListener("pointermove", heroMove);
      }
      gsap.timeline({ defaults: { ease: "expo.out" } })
        .from(".artist .banner img", { scale: 1.25, opacity: 0, duration: 1.6, stagger: 0.08 }, 0)
        .from(".artist .profile-top > .face", { scale: 0.4, rotate: -18, opacity: 0, duration: 1 }, 0.2)
        .from(".artist .profile-top h1", { y: 90, opacity: 0, duration: 1.1 }, 0.35)
        .from(".artist .headline, .artist .place", { y: 24, opacity: 0, stagger: 0.12, duration: 0.8 }, 0.6)
        .from(".artist .profile-top .actions > *", { y: 24, opacity: 0, scale: 0.92, duration: 0.8 }, 0.75);
      gsap.to(".artist .banner img", {
        yPercent: 18,
        ease: "none",
        scrollTrigger: { trigger: ".artist .profile-top", start: "top top", end: "bottom top", scrub: true },
      });
      gsap.from(".artist .gallery li", {
        y: 70,
        opacity: 0,
        duration: 0.9,
        stagger: 0.12,
        ease: "power3.out",
        scrollTrigger: { trigger: ".artist .gallery", start: "top 85%", once: true },
      });
      gsap.set(bar, { scaleX: 0 });
      gsap.to(bar, {
        scaleX: 1,
        ease: "none",
        scrollTrigger: { trigger: document.body, start: "top top", end: "bottom bottom", scrub: 0.3 },
      });
      cta?.addEventListener("pointermove", move);
      cta?.addEventListener("pointerleave", leave);
      gsap.to(".artist .marquee-track", { xPercent: -50, duration: 24, ease: "none", repeat: -1 });
      const nav = document.querySelector(".site-nav");
      ScrollTrigger.create({
        start: 60,
        onToggle: (self) => nav?.classList.toggle("is-scrolled", self.isActive),
      });
    });
    return () => {
      media.revert();
      heroEl?.removeEventListener("pointermove", heroMove);
      cta?.removeEventListener("pointermove", move);
      cta?.removeEventListener("pointerleave", leave);
      bar.remove();
    };
  }, [artist]);

  // Each page of the artist's site has its own address, such as /book/slug/work.
  function goPage(name: string) {
    const base = `/book/${encodeURIComponent(slug ?? "")}`;
    if (artist) {
      // The first look is one long page: its links scroll to a section.
      const id = name === "booking" ? "booking" : name === "home" ? "" : `sec-${name}`;
      if (current === "home") {
        const target = id ? document.getElementById(id) : null;
        if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
        else window.scrollTo({ top: 0, behavior: "smooth" });
      } else {
        navigate(id ? `${base}#${id}` : base);
      }
      return;
    }
    navigate(name === "home" ? base : `${base}/${name}`);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  const goToForm = () => goPage("booking");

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
        body: { ...Object.fromEntries(values), adult: values.has("adult") },
      });
      setRoom(room ?? "");
      if (room && artist) saveRoom(artist.slug, room);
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
  // Three or more photos make a banner. Fewer become a soft, blurred background.
  const banner = photos.length < 3 ? photos.slice(0, 1) : photos.slice(0, 5);
  const look = THEMES.find((theme) => theme.id === (previewLook ?? artist.theme)) ?? DEFAULT_THEME;
  const headline = artist.styles.length
    ? `${list.format(artist.styles.slice(0, 3))} tattoo artist`
    : "Tattoo artist";
  const darkHome = look.id === "dark-luxury";
  const customHome = darkHome || look.id === "awwads-wing" || look.id === "minimal-editorial" || look.id === "neo-brutalist" || look.id === "modern-studio" || look.id === "monochrome" || look.id === "vintage-craft" || look.id === "ink-journal" || look.id === "artistic-collage";
  const styleImages = artist.styleImages ?? {};
  const homeProps = {
    slug: artist.slug,
    name,
    city,
    bio: bio || `${name} is a tattoo artist in ${city}. Ask for a consultation to talk about your idea.`,
    photos,
    reviews: artist.reviews.total,
    years: startedYear ? new Date().getFullYear() - startedYear : 0,
    heroTitle: artist.heroTitle ?? "",
    heroText: artist.heroText ?? "",
    aboutPhotoId: artist.profilePhotoId,
    heroImageId: artist.slots?.hero ?? null,
    logoId: artist.slots?.logo ?? null,
    contactImageId: artist.slots?.contact ?? null,
    styles: artist.styles,
    awards: artist.awards ?? [],
    contactPhone: artist.contactPhone ?? "",
    contactEmail: artist.contactEmail ?? "",
    address: artist.address,
    instagram: artist.instagram,
    hours: artist.hours,
    onPage: goPage,
    onBook: goToForm,
  };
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
  ].filter((fact) => fact.value);
  const face = artist.profilePhotoId ? (
    <img className="face" src={photoUrl(artist.slug, artist.profilePhotoId)} alt="" />
  ) : (
    <span className="face" aria-hidden="true">{[...name][0]}</span>
  );

  /* The style picker and the booking request, shared by the default layout and Theme 07. */
  const stylePick = (
          <section className="tt-pick" id="sec-styles" hidden={!show("home")}>
            <p className="look1-label">Choose a style</p>
            <h2>Pick your tattoo style</h2>
            <div className="tt-grid">
              {TATTOO_THEMES.map((item) => {
                const picture = styleImages[item.id];
                return (
                  <button key={item.id} type="button" className={`tt-card${styleId === item.id ? " is-active" : ""}`} aria-pressed={styleId === item.id} onClick={() => setStyleId(item.id)}>
                    <span className="tt-img">
                      {picture && <img src={photoUrl(artist.slug, picture, "large")} alt="" loading="lazy" />}
                    </span>
                    <strong>{item.title}</strong>
                    <small>{item.description}</small>
                  </button>
                );
              })}
            </div>
            <div className="tt-actions">
              <span>{findTattooTheme(styleId) ? `Selected: ${findTattooTheme(styleId)!.title}` : "No style selected yet"}</span>
              <button type="button" className="look1-link" onClick={goToForm}>Book now</button>
            </div>
          </section>
  );
  const bookingBlock = (
          <section className="booking" id="booking" hidden={!show(["home", "booking", "contact"])}>
            <aside className="booking-intro">
              <p className="eyebrow">Booking</p>
              <h2>Book your tattoo</h2>
              <p>Share your idea, placement and details. I'll get back to you shortly.</p>
              {artist.slots?.contact && <img src={photoUrl(artist.slug, artist.slots.contact, "large")} alt="" />}
            </aside>
            <main className="card request" ref={request}>
            {sent ? (
              <div className="book-sent" role="status">
                <DrawnCheck size={58} />
                <h2>Request sent</h2>
                <p>{name} will reply to you on WhatsApp with a price and a date.</p>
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
                      <img src={photoUrl(artist.slug, like.id)} alt="" />
                      <p><strong>Something like this</strong>{like.title}</p>
                      <button type="button" className="round" aria-label="Remove this photo" onClick={() => setLike(undefined)}>
                        <X size={18} aria-hidden="true" />
                      </button>
                      <input type="hidden" name="photoId" value={like.id} />
                    </div>
                  )}
                  {findTattooTheme(styleId) && <p className="tt-chosen">Style: {findTattooTheme(styleId)!.title}</p>}
                  <input type="hidden" name="themeId" value={styleId} />
                  <Field label="Your tattoo idea">
                    {(props) => (
                      <textarea {...props} name="idea" rows={4} maxLength={1500} placeholder="e.g. Black and grey fern" required />
                    )}
                  </Field>
                  <Field label="Where on your body" name="placement" maxLength={60} placeholder="e.g. Inner forearm" required />
                  <div className="pair">
                    <Select label="Size" name="size" options={SIZES} />
                    <Select label="Budget" name="budget" options={BUDGETS} />
                  </div>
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
  );

  return (
    <div className="artist" data-look={look.id} data-nav={look.nav} data-gallery={look.gallery} data-page={current} data-hero-size={artist.heroSize ?? "medium"} data-hero-pos={artist.heroPosition ?? "center"} ref={scope} style={themeStyle(look)}>
      {!customHome && (
      <nav className="site-nav" aria-label="Page">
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
          <button type="button" className="is-active" onClick={() => goPage("home")}>Home</button>
          {photos.length > 0 && <button type="button" onClick={() => goPage("work")}>My work</button>}
          <button type="button" onClick={() => goPage("about")}>About</button>
          <button type="button" onClick={() => goPage("services")}>Services</button>
          {artist.reviews.total > 0 && <button type="button" onClick={() => goPage("reviews")}>Reviews</button>}
          <button type="button" onClick={goToForm}>Contact</button>
        </div>
        <button type="button" className="site-nav-cta" onClick={goToForm}>
          Request a Tattoo <ArrowUpRight size={18} aria-hidden="true" />
        </button>
      </nav>
      )}
      {customHome ? (
        <>
        {darkHome ? <DarkHome {...homeProps} /> : look.id === "minimal-editorial" ? <Theme03 {...homeProps} /> : look.id === "neo-brutalist" ? <Theme04 {...homeProps} /> : look.id === "modern-studio" ? <Theme05 {...homeProps} /> : look.id === "monochrome" ? <Theme06 {...homeProps} /> : look.id === "vintage-craft" ? <Theme07 {...homeProps} /> : look.id === "ink-journal" ? <Theme08 {...homeProps} /> : look.id === "artistic-collage" ? <Theme09 {...homeProps} /> : <Theme02 {...homeProps} />}
        </>
      ) : (
        <>
      <section className="hero" ref={hero} data-layout={look.layout} hidden={!show("home")}>
        {photos[0] && <img className="hero-img" src={photoUrl(artist.slug, photos[0].id, "large")} alt="" />}
        {artist.instagram && (
          <div className="hero-social">
            <a href={`https://www.instagram.com/${artist.instagram}/`} target="_blank" rel="noopener noreferrer" aria-label="Instagram">
              <Camera size={20} />
            </a>
          </div>
        )}
        <div className="hero-dots" aria-hidden="true">
          {["01", "02", "03", "04"].map((number, index) => (
            <span key={number} className={index === 0 ? "is-on" : ""}>{number}</span>
          ))}
        </div>
        <div className="hero-copy">
          {headline && <p className="hero-eyebrow">{headline}</p>}
          {artist.styles[0] && <p className="hero-script">{artist.styles[0]}</p>}
          <h1 className="hero-name">{name.includes(" ") ? (<>{name.split(" ")[0]}<span>{name.split(" ").slice(1).join(" ")}</span></>) : name}</h1>
          <div className="hero-actions">
            <Button kind="coral" onClick={goToForm}>Request a tattoo</Button>
            {photos.length > 0 && (
              <button type="button" className="button button--light" onClick={() => goPage("work")}>
                View my work
              </button>
            )}
          </div>
        </div>
        <p className="hero-meta">{city}</p>
      </section>
      {(
        <div className="look1-band" hidden={!show("home")}>
          <dl className="look1-stats">
            {years > 0 && <div><dt>{years}+</dt><dd>Years experience</dd></div>}
            <div><dt>{artist.reviews.total}</dt><dd>Happy clients</dd></div>
            <div><dt>{photos.length}</dt><dd>Custom tattoos</dd></div>
          </dl>
          <ul className="look1-facts">
            {facts.map(({ Icon, label, value }) => (
              <li key={label}><Icon size={18} aria-hidden="true" /><div><strong>{label}</strong><span>{value}</span></div></li>
            ))}
          </ul>
        </div>
      )}
      {artist.styles.length > 0 && (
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
      {(
          <div className="look1-home" hidden={!show("home")}>
            <ul className="look1-features">
              <li><strong>Custom tattoos</strong><span>Unique to you</span></li>
              <li><strong>Hygienic and safe</strong><span>Studio standards</span></li>
              <li><strong>Premium inks</strong><span>Long lasting</span></li>
              <li><strong>Experienced artist</strong><span>{years > 0 ? `${years}+ years` : "In the studio"}</span></li>
            </ul>
            <section className="look1-block look1-portfolio" id="sec-work">
              <p className="look1-label">My work</p>
              <h2>Featured <span>tattoos</span></h2>
              <p className="look1-sub">A curated collection of tattoos, from bold statements to minimal stories.</p>
              {artist.styles.length > 0 && (
                <div className="look1-filters" role="group" aria-label="Style">
                  <button type="button" aria-pressed="true" onClick={() => goPage("work")}>All</button>
                  {artist.styles.map((item) => (
                    <button key={item} type="button" onClick={() => { setStyle(item); goPage("work"); }}>{item}</button>
                  ))}
                </div>
              )}
              <ul className="look1-five">
                {photos.slice(0, 5).map((photo) => (
                  <li key={photo.id}><img src={photoUrl(artist.slug, photo.id)} alt="" /><span className="look1-cap">{photo.style}</span></li>
                ))}
              </ul>
              <button type="button" className="look1-link look1-center" onClick={() => goPage("work")}>View full gallery</button>
            </section>
            <section className="look1-block look1-about-teaser" id="sec-about">
              {photos[1] && <img src={photoUrl(artist.slug, photos[1].id, "large")} alt="" />}
              <div>
                <p className="look1-label">About</p>
                <h2>The artist <span>behind {name}</span></h2>
                <p className="look1-sub">{bio || `${name} is a tattoo artist in ${city}. Ask for a consultation to talk about your idea.`}</p>
                <dl className="look1-stats">
                  {years > 0 && <div><dt>{years}+</dt><dd>Years experience</dd></div>}
                  <div><dt>{artist.reviews.total}</dt><dd>Reviews</dd></div>
                  <div><dt>{photos.length}</dt><dd>Photos in my work</dd></div>
                </dl>
                <button type="button" className="look1-link" onClick={() => goPage("about")}>Read more</button>
              </div>
            </section>
            <section className="look1-block look1-contact-teaser" id="sec-contact">
              <p className="look1-label">Get in touch</p>
              <h2>Contact <span>us</span></h2>
              <p className="look1-sub">Have a design in mind? Let's talk and turn it into a tattoo.</p>
              <button type="button" className="look1-link" onClick={() => goPage("contact")}>Contact me</button>
            </section>
          </div>
        )}
        </>
      )}
        <div className={`profile ${facts.length ? "" : "profile--single"}`}>
        <div className="profile-main">
          <header className="card profile-top" hidden>
            <div className={`banner ${photos.length < 3 ? "banner--soft" : ""}`} aria-hidden="true">
              {banner.map((photo) => (
                <img key={photo.id} src={photoUrl(artist.slug, photo.id)} alt="" />
              ))}
            </div>
            {face}
            <div data-reveal>
              <h1>{name}</h1>
              <p className="headline">{headline}</p>
              <p className="place"><MapPin size={16} aria-hidden="true" /> {city}</p>
              {artist.reviews.stars && (
                <p className="rated"><Stars value={artist.reviews.stars} /> <a href="#reviews">{artist.reviews.stars} from {artist.reviews.total} {artist.reviews.total === 1 ? "review" : "reviews"}</a></p>
              )}
            </div>
            <div className="actions" data-reveal>
              <Button kind="coral" onClick={goToForm}>Request a tattoo</Button>
              {room && <Link className="button button--dark" to={`/room/${room}`}>My Design Room</Link>}
              {rooms > (room ? 1 : 0) && <Link className="button button--light" to="/my-chats">My chats</Link>}
              {artist.instagram && (
                <a className="button button--light" href={`https://www.instagram.com/${artist.instagram}/`} target="_blank" rel="noopener noreferrer">
                  Instagram
                </a>
              )}
            </div>
          </header>

          <section className="card about about-split" id="about" data-slide hidden={!show("about")}>
            {photos[0] && <img className="about-img" src={photoUrl(artist.slug, photos[0].id, "large")} alt="" />}
            <div>
              <p className="eyebrow">About</p>
              <h2>{look.id === "awwads-wing" ? <>The story of <span>{name}</span></> : name}</h2>
              <p className="about-bio">{bio || `${name} is a tattoo artist in ${city}. Ask for a consultation to talk about your idea.`}</p>
              <button type="button" className="know-more" onClick={goToForm}>Request a tattoo ↗</button>
            </div>
          </section>

          {photos.length > 0 && (
            <section className="card work" ref={work} data-slide hidden={!show("work")}>
              <h2>{look.id === "awwads-wing" ? <>My <span>work</span></> : "My work"}</h2>
              {look.id === "awwads-wing" && <p className="look1-sub">A curated collection of tattoos, from bold statements to minimal stories.</p>}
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
                  {look.id === "awwads-wing" ? "Load more" : `Show all ${shown.length} photos`}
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

          {(
            <section className="look1-about" hidden={!show("about")}>
              <dl className="look1-stats">
                {years > 0 && <div><dt>{years}+</dt><dd>Years experience</dd></div>}
                <div><dt>{artist.reviews.total}</dt><dd>Reviews</dd></div>
                <div><dt>{photos.length}</dt><dd>Photos in my work</dd></div>
              </dl>
              {artist.styles.length > 0 && (
                <div className="look1-specialties">
                  <p className="look1-label">My specialties</p>
        <ul>
          {artist.styles.map((item) => {
            const cover = photos.find((photo) => photo.style === item) ?? photos[0];
            return (
              <li key={item}>
                <button type="button" onClick={() => { setStyle(item); goPage("work"); }}>
                  {cover && <img src={photoUrl(artist.slug, cover.id)} alt="" />}
                  <span>{item}</span>
                </button>
              </li>
            );
          })}
        </ul>
                </div>
              )}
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

          {artist.styles.length > 0 && (
            <section className="card skills" data-slide hidden={!show("services")}>
              <h2>Styles</h2>
              <ul>
                {artist.styles.map((item) => {
                  const count = photos.filter((photo) => photo.style === item).length;
                  return (
                    <li key={item}>
                      {count === 0 ? (
                        <span>{item}</span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setStyle(item);
                            goPage("work");
                          }}
                        >
                          {item} <small>{count} {count === 1 ? "photo" : "photos"}</small>
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {stylePick}

          {bookingBlock}
        </div>

        {facts.length > 0 && (
          <aside className={`profile-side ${buttonNeeded && !sent ? "profile-side--low" : ""}`} hidden={!show("contact")}>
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

      <Chat ref={chat} artist={artist} canRequest={!sent} raised={buttonNeeded && !sent} readForm={readForm} onPlan={fillIn} onSend={sendFromChat} onGoToForm={goToForm} room={room} />

      {buttonNeeded && !sent && (
        <div className="sticky-cta">
          <strong>{name}</strong>
          <Button kind="coral" onClick={goToForm}>Request a tattoo</Button>
        </div>
      )}
      <footer className="site-footer">
        <span className="site-footer-name">{name}</span>
        <div className="site-footer-links">
          <button type="button" onClick={() => goPage("home")}>Home</button>
          {photos.length > 0 && <button type="button" onClick={() => goPage("work")}>My work</button>}
          <button type="button" onClick={() => goPage("about")}>About</button>
          <button type="button" onClick={goToForm}>Contact</button>
        </div>
        <span className="site-footer-meta">{city} · &copy; {new Date().getFullYear()}</span>
      </footer>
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
