import { useEffect, useRef, useState, type FormEvent } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useParams } from "react-router";
import { CalendarHeart, CircleCheck, Clock, IndianRupee, MapPin, X } from "lucide-react";

import { api, ApiError, rupees, type Photo, type PortfolioDetails } from "../api.ts";
import { photoUrl } from "../photo.ts";
import { Button, Field, Loading, Notice, useReveal } from "../ui.tsx";
import { Lightbox } from "./Lightbox.tsx";

const SIZES = ["Under 5 cm", "5 to 10 cm", "10 to 20 cm", "Larger than 20 cm", "Not sure yet"];
const BUDGETS = [
  "Under ₹3,000",
  "₹3,000 to ₹5,000",
  "₹5,000 to ₹10,000",
  "₹10,000 to ₹20,000",
  "Above ₹20,000",
  "Not sure yet",
];

const STEPS = [
  ["Send your idea", "Fill in this form. It takes about a minute."],
  ["Get a price", "I look at your idea and send you a price on WhatsApp."],
  ["Choose a date", "We agree on a day and time for your tattoo."],
];

gsap.registerPlugin(ScrollTrigger);

/* Some photos get more room, so the last row of the gallery is always full.
   Four columns on a computer, or fewer for a few photos. */
function tile(index: number, count: number) {
  if (count === 6 || count < 5) return "";
  const left = count % 4;
  if (left === 1 && index === 0) return "big";
  if ((left === 2 || left === 3) && index === 0) return "wide";
  if (left === 2 && index === 5) return "wide";
  return "";
}
const columns = (count: number) => (count === 6 ? 3 : Math.min(count, 4));

const today = () => new Date().toLocaleDateString("en-CA");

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

interface Artist extends PortfolioDetails {
  name: string;
  city: string;
  slug: string;
  address: string;
  photos: Photo[];
  profilePhotoId: string | null;
}

/* The artist's own website: their work, who they are, and the request form.
   Clients open it from the link in the artist's bio. */
export default function Booking() {
  const { slug } = useParams();
  const [artist, setArtist] = useState<Artist>();
  const [missing, setMissing] = useState("");
  const [style, setStyle] = useState("");
  const [open, setOpen] = useState<number>();
  const [like, setLike] = useState<Photo>();
  const [buttonNeeded, setButtonNeeded] = useState(false);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const scope = useReveal<HTMLDivElement>(Boolean(artist));
  const hero = useRef<HTMLElement>(null);
  const request = useRef<HTMLElement>(null);
  const path = `/book/${encodeURIComponent(slug ?? "")}`;

  useEffect(() => {
    api<Artist>(path)
      .then((data) => {
        setArtist(data);
        document.title = `${data.name}, tattoo artist in ${data.city}`;
      })
      .catch((loadError: ApiError) => setMissing(loadError.message));
  }, [path]);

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

  // Sections slide up a little as they come into view. They are never hidden,
  // so nothing is missing if this doesn't run.
  useEffect(() => {
    if (!artist) return undefined;
    const media = gsap.matchMedia(scope);
    media.add("(prefers-reduced-motion: no-preference)", () => {
      for (const item of gsap.utils.toArray<HTMLElement>("[data-slide]")) {
        gsap.from(item, {
          y: 48,
          duration: 0.8,
          ease: "power3.out",
          scrollTrigger: { trigger: item, start: "top 95%", once: true },
        });
      }
    });
    return () => media.revert();
  }, [artist, scope]);

  function goToForm() {
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    request.current?.scrollIntoView({ behavior: calm ? "auto" : "smooth" });
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      await api(path, {
        method: "POST",
        body: { ...Object.fromEntries(form), adult: form.has("adult") },
      });
      setSent(true);
      request.current?.scrollIntoView();
    } catch (sendError) {
      setError((sendError as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (missing) {
    return <div className="message"><h1>{missing}</h1><p>Ask the artist for a new link.</p></div>;
  }
  if (!artist) return <Loading />;

  const { name, city, address, photos, bio, startedYear, startingPricePaise, hours } = artist;
  const usedStyles = [...new Set(photos.map((photo) => photo.style).filter(Boolean))];
  const shown = style ? photos.filter((photo) => photo.style === style) : photos;
  const covers = photos.slice(0, photos.length < 5 ? 1 : 3);
  const years = startedYear ? new Date().getFullYear() - startedYear : 0;
  const map = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${name}, ${address}, ${city}`)}`;
  const facts = [
    { Icon: IndianRupee, label: "Prices", value: startingPricePaise && `From ${rupees(startingPricePaise)}` },
    {
      Icon: CalendarHeart,
      label: "Experience",
      value: startedYear && (years > 0 ? `${years} ${years === 1 ? "year" : "years"}, since ${startedYear}` : `Since ${startedYear}`),
    },
    { Icon: Clock, label: "Open", value: hours },
    {
      Icon: MapPin,
      label: "Studio",
      value: address && <a href={map} target="_blank" rel="noopener noreferrer">{address}, {city}</a>,
    },
  ].filter((fact) => fact.value);

  return (
    <div className="artist" ref={scope}>
      <header className={`hero ${photos.length ? "" : "hero--plain"}`} ref={hero}>
        <div>
          {artist.profilePhotoId && (
            <img className="face" src={photoUrl(artist.slug, artist.profilePhotoId)} alt={name} data-reveal />
          )}
          <h1 data-reveal>{name}</h1>
          <p className="place" data-reveal>
            <MapPin size={17} aria-hidden="true" /> Tattoo artist in {city}
          </p>
          {artist.styles.length > 0 && (
            <ul className="styles" data-reveal>
              {artist.styles.map((item) => <li key={item}>{item}</li>)}
            </ul>
          )}
          <div className="actions" data-reveal>
            <Button kind="coral" onClick={goToForm}>Request a tattoo</Button>
            {artist.instagram && (
              <a className="button button--ghost" href={`https://www.instagram.com/${artist.instagram}/`} target="_blank" rel="noopener noreferrer">
                Instagram
              </a>
            )}
          </div>
        </div>
        {covers.length > 0 && (
          <div className={`collage collage--${covers.length}`} data-reveal>
            {covers.map((photo, index) => (
              <button
                key={photo.id}
                type="button"
                aria-label={`Open ${photo.title || "this photo"}`}
                onClick={() => {
                  setStyle("");
                  setOpen(index);
                }}
              >
                <img src={photoUrl(artist.slug, photo.id, "large")} alt="" />
              </button>
            ))}
          </div>
        )}
        {facts.length > 0 && (
          <dl className="facts" data-reveal>
            {facts.map(({ Icon, label, value }) => (
              <div key={label}>
                <dt><Icon size={18} aria-hidden="true" /> {label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        )}
      </header>

      {/* A single photo is already at the top. */}
      {photos.length > 1 && (
        <section className="work" data-slide>
          <h2>My work</h2>
          {usedStyles.length > 1 && (
            <div className="filters" role="group" aria-label="Style">
              {["", ...usedStyles].map((item) => (
                <button key={item} type="button" aria-pressed={style === item} onClick={() => setStyle(item)}>
                  {item || "All"}
                </button>
              ))}
            </div>
          )}
          <ul className={`gallery gallery--${columns(shown.length)}`}>
            {shown.map((photo, index) => (
              <li key={photo.id} className={tile(index, shown.length)}>
                <button type="button" onClick={() => setOpen(index)}>
                  <img src={photoUrl(artist.slug, photo.id, tile(index, shown.length) || shown.length < 3 ? "large" : "small")} alt={photo.title || `Tattoo by ${name}`} loading="lazy" />
                  {photo.title && <span>{photo.title}</span>}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {bio && (
        <section className="about" data-slide>
          <h2>About me</h2>
          <p>{bio}</p>
        </section>
      )}

      <main className="request" ref={request}>
        {sent ? (
          <div className="card book-sent" role="status">
            <CircleCheck size={46} aria-hidden="true" />
            <h2>Request sent</h2>
            <p>{name} will reply to you on WhatsApp with a price and a date.</p>
          </div>
        ) : (
          <div className="request-grid">
            <div>
              <h2>Tell me about <em>your tattoo</em></h2>
              <ol className="steps">
                {STEPS.map(([title, text]) => (
                  <li key={title}><strong>{title}</strong>{text}</li>
                ))}
              </ol>
            </div>
            <div className="card" data-slide>
          <form className="form" onSubmit={send}>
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
            <Field label="Preferred date (optional)" name="preferredDate" type="date" min={today()} />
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
              Your details are shared only with {artist.name}, so they can reply to you.
            </small>
          </form>
            </div>
          </div>
        )}
      </main>

      <footer className="artist-end">
        <strong>{name}</strong>
        <p>Tattoo artist in {city}</p>
      </footer>

      {buttonNeeded && !sent && (
        <div className="sticky-cta">
          <strong>{name}</strong>
          <Button kind="coral" onClick={goToForm}>Request a tattoo</Button>
        </div>
      )}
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
