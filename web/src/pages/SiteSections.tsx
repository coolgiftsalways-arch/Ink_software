import type { ReactNode } from "react";
import { ArrowUpRight, Camera } from "lucide-react";

import type { Photo } from "../api.ts";
import { photoUrl } from "../photo.ts";
import type { Look, Part } from "../themes/look.ts";
import { Stars } from "../ui.tsx";
import type { Artist } from "./Booking.tsx";

/* The parts of an artist's website below the top of the home page. A part is
   only there if the artist has something to show in it, and nothing in it is
   made up. */
// The number of photos that fills whole rows
const COUNT: Partial<Record<Look["photos"], number>> = { dense: 5, slant: 4, scrolls: 4, arches: 4, strip: 8 };

export const STEPS = [
  ["Tell me your idea", "Fill in the short form, or let the chat ask you the questions."],
  ["Get a price and a date", "I read your request and reply to you on WhatsApp."],
  ["See it on you first", "Add a photo of the spot, and we look at the design on your own skin."],
  ["Come in for your tattoo", "You already know the design, the price and the day."],
] as const;

export function SiteSections({ artist, look, only, years, map, onForm, onPage, onStyle, onPhoto }: {
  artist: Artist;
  look: Look;
  only?: Part[]; // Leave it out for the whole home page
  years: number;
  map: string;
  onForm: () => void;
  onPage: (name: string) => void;
  onStyle: (style: string) => void;
  onPhoto: (photo: Photo) => void;
}) {
  const { name, city, photos, styles, reviews, slug, bio, hours, address, questions, instagram, startingPricePaise, heroText, awards, contactPhone, contactEmail } = artist;
  const price = startingPricePaise ? `₹${(startingPricePaise / 100).toLocaleString("en-IN")}` : "";
  const some = photos.slice(0, COUNT[look.photos] ?? 6);
  const portrait = artist.slots.profile ?? photos[1]?.id ?? photos[0]?.id;
  const last = photos[2] ?? photos[0];
  const count = (style: string) => photos.filter((photo) => photo.style === style).length;

  const numbers = [
    years > 0 && [`${years}+`, years === 1 ? "year of tattooing" : "years of tattooing"],
    photos.length > 0 && [String(photos.length), photos.length === 1 ? "tattoo to look at" : "tattoos to look at"],
    reviews.stars && [reviews.stars.toFixed(1), `out of 5, from ${reviews.total} ${reviews.total === 1 ? "review" : "reviews"}`],
    price && [price, "is where prices start"],
  ].filter((item): item is string[] => Array.isArray(item));

  const parts: Record<Part, ReactNode> = {
    numbers: numbers.length > 1 && (
      <dl className="web-numbers">
        {numbers.map(([value, label]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
    ),

    work: some.length > 0 && (
      <>
        <header className="web-head">
          <h2>My work</h2>
          <button type="button" className="web-more" onClick={() => onPage("work")}>
            See all {photos.length > 1 && photos.length} <ArrowUpRight size={18} aria-hidden="true" />
          </button>
        </header>
        <ul className="web-photos" data-photos={look.photos} data-count={some.length}>
          {some.map((photo) => (
            <li key={photo.id}>
              <button type="button" onClick={() => onPhoto(photo)}>
                <span className="web-photo"><img src={photoUrl(slug, photo.id, "large")} alt={photo.title || `Tattoo by ${name}`} loading="lazy" /></span>
                {(photo.title || photo.style) && <span className="web-caption">{photo.title || photo.style}</span>}
              </button>
            </li>
          ))}
        </ul>
      </>
    ),

    about: (
      <div className={`web-about ${portrait ? "" : "web-about--text"}`}>
        {portrait && <span className="web-portrait"><img src={photoUrl(slug, portrait, "large")} alt="" loading="lazy" /></span>}
        <div>
          <h2>About me</h2>
          {heroText && <p className="web-lead">{heroText}</p>}
          <p className="web-bio">{bio || `I’m ${name}, a tattoo artist in ${city}. Send me your idea and we’ll talk about it.`}</p>
          {awards.length > 0 && (
            <ul className="web-awards">
              {awards.map(({ title, year }) => <li key={title + year}><strong>{title}</strong> {year}</li>)}
            </ul>
          )}
          <button type="button" className="web-more" onClick={() => onPage("about")}>
            More about me <ArrowUpRight size={18} aria-hidden="true" />
          </button>
        </div>
      </div>
    ),

    styles: styles.length > 0 && (
      <>
        <header className="web-head"><h2>What I tattoo</h2></header>
        <ul className="web-styles" data-styles={look.styles}>
          {styles.map((style, index) => {
            const photo = photos.find((item) => item.style === style) ?? photos[index % (photos.length || 1)];
            const total = count(style);
            return (
              <li key={style}>
                <button type="button" onClick={() => (total > 0 ? onStyle(style) : onForm())}>
                  {photo && <img src={photoUrl(slug, photo.id)} alt="" loading="lazy" />}
                  <strong>{style}</strong>
                  <small>{total > 0 ? `${total} ${total === 1 ? "photo" : "photos"}` : "Ask me about it"}</small>
                  <ArrowUpRight size={22} aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      </>
    ),

    steps: (
      <>
        <header className="web-head"><h2>How it works</h2></header>
        <ol className="web-steps">
          {STEPS.map(([title, text]) => <li key={title}><strong>{title}</strong><p>{text}</p></li>)}
        </ol>
      </>
    ),

    reviews: reviews.newest.length > 0 && (
      <>
        <header className="web-head">
          <h2>What clients say</h2>
          {reviews.total > 3 && (
            <button type="button" className="web-more" onClick={() => onPage("reviews")}>
              All {reviews.total} reviews <ArrowUpRight size={18} aria-hidden="true" />
            </button>
          )}
        </header>
        <ul className="web-reviews">
          {reviews.newest.slice(0, 3).map((review) => (
            <li key={review.id}>
              <Stars value={review.stars} />
              {review.text && <p>{review.text}</p>}
              <strong>{review.name}</strong>
            </li>
          ))}
        </ul>
      </>
    ),

    questions: questions.length > 0 && (
      <div className="web-questions">
        <h2>Good questions</h2>
        <div>
          {questions.map(({ question, answer }) => (
            <details key={question}><summary>{question}</summary><p>{answer}</p></details>
          ))}
        </div>
      </div>
    ),

    visit: (address || hours || instagram || contactPhone || contactEmail) && (
      <>
        <header className="web-head"><h2>Visit me</h2></header>
        <dl className="web-visit">
          {address && <div><dt>Studio</dt><dd>{address}, {city}<a href={map} target="_blank" rel="noopener noreferrer">Open in Maps <ArrowUpRight size={16} aria-hidden="true" /></a></dd></div>}
          {hours && <div><dt>Open</dt><dd>{hours}</dd></div>}
          {contactPhone && <div><dt>Call</dt><dd><a href={`tel:${contactPhone.replace(/[^+0-9]/g, "")}`}>{contactPhone}</a></dd></div>}
          {contactEmail && <div><dt>Email</dt><dd><a href={`mailto:${contactEmail}`}>{contactEmail}</a></dd></div>}
          {instagram && <div><dt>Instagram</dt><dd><a href={`https://www.instagram.com/${instagram}/`} target="_blank" rel="noopener noreferrer"><Camera size={16} aria-hidden="true" /> @{instagram}</a></dd></div>}
        </dl>
      </>
    ),

    ask: (
      <div className="web-ask">
        {last && <img src={photoUrl(slug, last.id, "large")} alt="" loading="lazy" />}
        <div>
          <h2>Have a tattoo in mind?</h2>
          <p>Send me your idea. It takes about two minutes, and you don’t need an account.</p>
          <button type="button" className="web-button" onClick={onForm}>Request a tattoo <ArrowUpRight size={20} aria-hidden="true" /></button>
        </div>
      </div>
    ),
  };

  return (
    <div className="web">
      {look.order.filter((part) => (!only || only.includes(part)) && parts[part]).map((part) => (
        <section key={part} className="web-part" data-part={part}>{parts[part]}</section>
      ))}
    </div>
  );
}
