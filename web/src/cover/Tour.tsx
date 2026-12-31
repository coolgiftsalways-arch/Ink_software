import { useState } from "react";
import { Link } from "react-router";

import { PRICES, trialDays } from "../../../server/prices.ts";
import { PlanCards } from "../PlanCards.tsx";
import { Icon } from "./Site.tsx";
import sleeve from "./tour/sleeve.webp";
import sketch from "./tour/sleeve-sketch.webp";
import calendar from "./tour/calendar.webp";
import calendarPhone from "./tour/calendar-phone.webp";
import page from "./tour/page.webp";
import pagePhone from "./tour/page-phone.webp";
import requests from "./tour/requests.webp";
import requestsPhone from "./tour/requests-phone.webp";
import room from "./tour/room.webp";
import roomPhone from "./tour/room-phone.webp";

/* Drag the line: the sketch on one side, the finished tattoo on the other. */
function OnSkin() {
  const [at, setAt] = useState(50);
  return (
    <section className="tour tour--dark" aria-labelledby="tour-skin">
      <div className="tour-in tour-split">
        <div>
          <h2 id="tour-skin">See it before the needle</h2>
          <p>
            Your client sends a photo of the spot. In the Design Room you place your design on it,
            and both of you see it bend with the body. Then you agree, and book.
          </p>
        </div>
        <figure className="tour-sleeve">
          <div className="tour-skin" style={{ "--at": `${at}%` } as React.CSSProperties}>
            <img src={sleeve} alt="Black and grey sleeve on an arm: a helmet, the Colosseum and a roaring lion" loading="lazy" width="672" height="992" />
            <img className="is-before" src={sketch} alt="" loading="lazy" width="672" height="992" />
            <input type="range" min="0" max="100" value={at} aria-label="From the sketch to the finished tattoo" aria-valuetext={`${100 - at}% finished tattoo`} onChange={(event) => setAt(Number(event.target.value))} />
            <span className="tour-line" aria-hidden="true"><b /></span>
          </div>
          <figcaption>Drag the line: from a sketch to the finished sleeve.</figcaption>
        </figure>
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

/* Only what is true today. */
const QUESTIONS = [
  ["Do I need a card to start?", "No. You sign up, make your page and use everything for the free days."],
  ["What happens after the free days?", "Nothing is charged by itself. You choose a plan if you want to go on. If you don’t, your clients and chats stay, and you can still read and answer them."],
  ["Do my clients need an app or a login?", "No. They open your link, send their idea, and chat with you in their browser."],
  ["Do you take a part of what clients pay me?", "No. Deposits go straight to your own UPI ID."],
  ["Can I keep using Instagram and WhatsApp?", "Yes. Put your link in your Instagram bio. Quotes and links open in your own WhatsApp, ready to send. Somebody who writes there can be added by hand."],
  ["Who sees the photos my clients send?", "Only you and that client. Each client has a private link, and you can switch it off."],
  ["Will the tattoo look exactly like the preview?", "It shows the size, the spot and the style on real skin. Ink heals differently on everybody, so it’s a picture to decide with and not a promise."],
] as const;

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

      <section className="tour tour--price" id="price" aria-labelledby="tour-price">
        <div className="tour-in">
          <h2 id="tour-price">Start free. Everything is in every plan</h2>
          <PlanCards
            action={(id) => (
              <Link className={`button button--${id === "year" ? "coral" : "light"}`} to="/signup">{id === "trial" ? "Start free" : `Try ${trialDays()} ${trialDays() === 1 ? "day" : "days"} free`}</Link>
            )}
            note={(id) =>
              id === "trial" ? "No card needed to start."
                : id === "month" ? `${rupees(PRICES.month)} a month after the free days. Stop anytime.`
                : `${rupees(PRICES.year)} for 12 months after the free days.`
            }
          />
          <p className="tour-small">We take nothing from what your clients pay you.</p>
        </div>
      </section>

      <section className="tour" aria-labelledby="tour-faq">
        <div className="tour-in">
          <h2 id="tour-faq">Questions artists ask</h2>
          <div className="tour-faq">
            {QUESTIONS.map(([question, answer]) => <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}
          </div>
          <p className="tour-small">Something else? <Link to="/contact">Ask us</Link></p>
        </div>
      </section>

      <section className="tour tour--dark" aria-labelledby="tour-client">
        <div className="tour-in tour-client">
          <div>
            <h2 id="tour-client">Looking for a tattoo?</h2>
            <p>Search by city, look at real work, ask the artist and see the design on your skin first. Free, and no login.</p>
          </div>
          <Link className="tour-button" to="/artists">Find an artist <Icon name="right" /></Link>
        </div>
      </section>
    </>
  );
}
