import { useState } from "react";
import { Link } from "react-router";

import { INCLUDED, PRICES, TRIAL_DAYS } from "../../../server/prices.ts";
import { Icon } from "./Site.tsx";
import skin from "./tour/skin.webp";
import compass from "./tour/skin-compass.webp";
import mandala from "./tour/skin-mandala.webp";
import rose from "./tour/skin-rose.webp";
import calendar from "./tour/calendar.webp";
import calendarPhone from "./tour/calendar-phone.webp";
import page from "./tour/page.webp";
import pagePhone from "./tour/page-phone.webp";
import requests from "./tour/requests.webp";
import requestsPhone from "./tour/requests-phone.webp";
import room from "./tour/room.webp";
import roomPhone from "./tour/room-phone.webp";

const DESIGNS = [
  { name: "Mandala", photo: mandala },
  { name: "Rose", photo: rose },
  { name: "Compass", photo: compass },
];

/* Drag the line: the skin on one side, the tattoo on the other. */
function OnSkin() {
  const [design, setDesign] = useState(DESIGNS[0]!);
  const [at, setAt] = useState(38);
  return (
    <section className="tour tour--dark" aria-labelledby="tour-skin">
      <div className="tour-in tour-split">
        <div>
          <h2 id="tour-skin">See it before the needle</h2>
          <p>
            Your client sends a photo of the spot. You place the design on it, and both of you
            see it bend with the body and sit in the skin. Then you agree, and book.
          </p>
          <div className="tour-pick" role="group" aria-label="Design">
            {DESIGNS.map((item) => (
              <button key={item.name} type="button" aria-pressed={item === design} onClick={() => setDesign(item)}>{item.name}</button>
            ))}
          </div>
          <small>Made in our Design Room. It shows an idea, the real tattoo can look a little different.</small>
        </div>
        <div className="tour-skin" style={{ "--at": `${at}%` } as React.CSSProperties}>
          <img src={design.photo} alt={`${design.name} tattoo shown on the palm of a hand`} loading="lazy" width="925" height="1036" />
          <img className="is-before" src={skin} alt="" loading="lazy" width="925" height="1036" />
          <input type="range" min="0" max="100" value={at} aria-label="How much of the tattoo you see" aria-valuetext={`${100 - at}% with the tattoo`} onChange={(event) => setAt(Number(event.target.value))} />
          <span className="tour-line" aria-hidden="true"><b /></span>
        </div>
      </div>
    </section>
  );
}

const SCREENS = [
  { name: "Requests", text: "Every request comes with the idea, size, spot, budget and date. No more searching through your DMs.", big: requests, small: requestsPhone },
  { name: "Design Room", text: "Chat with your client and show the design on their own photo. They need no login.", big: room, small: roomPhone },
  { name: "Calendar", text: "Every booking in one place, with a reminder before the day and aftercare when it’s done.", big: calendar, small: calendarPhone },
  { name: "Your page", text: "Your work, styles and prices behind one link for your Instagram bio.", big: page, small: pagePhone },
];

function Screens() {
  const [screen, setScreen] = useState(SCREENS[0]!);
  return (
    <section className="tour" aria-labelledby="tour-inside">
      <div className="tour-in">
        <h2 id="tour-inside">Look inside</h2>
        <div className="tour-pick" role="group" aria-label="Screen">
          {SCREENS.map((item) => (
            <button key={item.name} type="button" aria-pressed={item === screen} onClick={() => setScreen(item)}>{item.name}</button>
          ))}
        </div>
        <p className="tour-about" aria-live="polite">{screen.text}</p>
        <figure className="tour-screen">
          <picture key={screen.name}>
            <source media="(max-width: 639px)" srcSet={screen.small} width="780" height="1500" />
            <img src={screen.big} alt={`${screen.name} in Ink Convention`} loading="lazy" width="1600" height="1000" />
          </picture>
          <figcaption>Real screens, filled with example names.</figcaption>
        </figure>
      </div>
    </section>
  );
}

const STEPS = [
  ["Make your page", "Add your photos, styles and prices. It takes a few minutes."],
  ["Share one link", "Put it in your Instagram bio. Clients send a request without a login."],
  ["Agree and book", "Show the design on their skin, send your price and pick the date."],
] as const;

const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN")}`;

/* The homepage below the first screen: what an artist gets, and for how much. */
export default function Tour() {
  return (
    <>
      <OnSkin />

      <section className="tour" aria-labelledby="tour-steps">
        <div className="tour-in">
          <h2 id="tour-steps">How it works</h2>
          <ol className="tour-steps">
            {STEPS.map(([name, text]) => <li key={name}><h3>{name}</h3><p>{text}</p></li>)}
          </ol>
          <Link className="tour-link" to="/example">See an example page <Icon name="right" /></Link>
        </div>
      </section>

      <Screens />

      <section className="tour tour--price" aria-labelledby="tour-price">
        <div className="tour-in tour-split">
          <div>
            <h2 id="tour-price">One price, everything in it</h2>
            <p className="tour-cost"><strong><span>₹</span>{PRICES.month / 100}</strong> a month</p>
            <p>or {rupees(PRICES.year)} a year, which is two months free.</p>
            <div className="front-actions">
              <Link className="is-dark" to="/signup">Try {TRIAL_DAYS} days free <Icon name="right" /></Link>
            </div>
            <p className="tour-small">No card needed to start. We take nothing from what your clients pay you.</p>
          </div>
          <ul className="tour-list">
            {INCLUDED.map((item) => <li key={item}>{item}</li>)}
          </ul>
        </div>
      </section>

      <section className="tour tour--dark" aria-labelledby="tour-client">
        <div className="tour-in tour-client">
          <div>
            <h2 id="tour-client">Looking for a tattoo?</h2>
            <p>Search by city and style, ask the artist and see the design on your skin first. Free, and no login.</p>
          </div>
          <Link className="tour-button" to="/artists">Find an artist <Icon name="right" /></Link>
        </div>
      </section>
    </>
  );
}
