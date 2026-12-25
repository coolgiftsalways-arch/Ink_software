import { Link } from "react-router";
import { ArrowRight } from "lucide-react";

import photo2 from "./photo-2.webp";
import photo4 from "./photo-4.webp";
import { SitePage } from "./Site.tsx";

const FOR_ARTISTS = [
  ["Your own page", "Your work, styles, prices and opening hours, on one link for Instagram."],
  ["Requests in one place", "Every request has the idea, size, budget and date you need."],
  ["The Design Room", "Chat with a client and show the design on a photo of their own skin."],
  ["Quotes and bookings", "Send a price, book a date and see every appointment in your calendar."],
] as const;

const PEOPLE = [
  ["Tattoo artists", "Show your work, answer clients and keep every booking together."],
  ["Studios", "Give your studio one page, one link and one calendar."],
  ["Tattoo lovers", "Ask an artist, see the design on your skin and agree before you book. No login needed."],
] as const;

export default function About() {
  return (
    <SitePage
      title="About"
      intro="Ink Convention brings tattoo artists and the people who love their work together."
    >
      <section className="page-split">
        <div>
          <h2>Great tattoo art deserves more than a like</h2>
          <p>
            Social media can give an artist visibility, but visibility is not the same as
            recognition. A tattoo can get thousands of views and still not bring one booking.
          </p>
          <p>
            Ink Convention was made to change that. Artists get a place where their work is seen
            properly and where a view can become a client.
          </p>
        </div>
        <img src={photo2} alt="People at a tattoo convention" loading="lazy" />
      </section>

      <section>
        <h2>What artists get</h2>
        <ul className="page-cards">
          {FOR_ARTISTS.map(([name, text]) => (
            <li key={name}><h3>{name}</h3><p>{text}</p></li>
          ))}
        </ul>
      </section>

      <section className="page-split page-split--turned">
        <div>
          <h2>Our mission</h2>
          <p>
            We want the quality of an artist’s work to matter, not only the size of their
            audience. So we build tools that help good artists get found, look professional and
            spend more time tattooing.
          </p>
        </div>
        <img src={photo4} alt="Visitors at a tattoo event" loading="lazy" />
      </section>

      <section>
        <h2>Who it is for</h2>
        <ul className="page-cards page-cards--three">
          {PEOPLE.map(([name, text]) => (
            <li key={name}><h3>{name}</h3><p>{text}</p></li>
          ))}
        </ul>
      </section>

      <div className="front-actions">
        <Link className="is-dark" to="/signup">Join free as an artist <ArrowRight size={17} aria-hidden="true" /></Link>
      </div>
    </SitePage>
  );
}
