import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { Link, useParams } from "react-router";
import { Clock, IndianRupee, MapPin, Sparkles, X } from "lucide-react";

import { clientPhone } from "../../../server/phone.ts";
import { indiaDay } from "../../../server/time.ts";
import { api, ApiError, dateOf, rupees, type Review, type Photo, type PortfolioDetails } from "../api.ts";
import { NOT_SURE, type Plan } from "../assistant.ts";
import { BUDGETS, SIZES } from "../options.ts";
import { photoUrl } from "../photo.ts";
import { savedRoom, savedRooms, saveRoom } from "../room/saved.ts";
import { isDrawn, useStart } from "../start.ts";
import { Button, DrawnCheck, Field, Glide, Loading, Notice, Stars, useReveal } from "../ui.tsx";
import { Chat, type ChatHandle } from "./Chat.tsx";
import { Lightbox } from "./Lightbox.tsx";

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
  name: string;
  city: string;
  slug: string;
  ai: boolean; // The assistant uses real AI
  address: string;
  photos: Photo[];
  profilePhotoId: string | null;
  reviews: { total: number; stars: number | null; newest: Review[] };
}

/* The artist's own website: their work, who they are, and the request form.
   Clients open it from the link in the artist's bio. */
export default function Booking({ example }: { example?: Artist }) {
  const { slug } = useParams();
  const path = `/book/${encodeURIComponent(slug ?? "")}`;
  const drawn = useStart<Artist>(path); // The server already looked it up
  const [artist, setArtist] = useState(example ?? drawn);
  const [missing, setMissing] = useState("");
  const [style, setStyle] = useState("");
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

  function goTo(section: HTMLElement | null) {
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    section?.scrollIntoView({ behavior: calm ? "auto" : "smooth" });
  }
  const goToForm = () => goTo(request.current);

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
  ].filter((fact) => fact.value);
  const face = artist.profilePhotoId ? (
    <img className="face" src={photoUrl(artist.slug, artist.profilePhotoId)} alt="" />
  ) : (
    <span className="face" aria-hidden="true">{[...name][0]}</span>
  );

  return (
    <div className="artist" ref={scope}>
      <div className={`profile ${facts.length ? "" : "profile--single"}`}>
        <div className="profile-main">
          <header className="card profile-top" ref={hero}>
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

          {bio && (
            <section className="card about" data-slide>
              <h2>About</h2>
              <p>{bio}</p>
            </section>
          )}

          {photos.length > 0 && (
            <section className="card work" ref={work} data-slide>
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
            <section className="card" id="reviews" data-slide>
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
            <section className="card experience" data-slide>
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
            <section className="card skills" data-slide>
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
                            goTo(work.current);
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
        </div>

        {facts.length > 0 && (
          <aside className={`profile-side ${buttonNeeded && !sent ? "profile-side--low" : ""}`}>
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
