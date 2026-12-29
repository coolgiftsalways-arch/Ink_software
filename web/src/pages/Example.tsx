import { useEffect } from "react";
import { Link } from "react-router";

import { EXAMPLE_SLUG } from "../photo.ts";
import Booking, { type Artist } from "./Booking.tsx";

const photo = (id: string, title: string, style: string) => ({ id, title, style, width: 1000, height: 1000 });

/* Made up, and the page says so. The designs are our own drawings. */
const EXAMPLE: Artist = {
  slug: EXAMPLE_SLUG,
  theme: "awwads-wing",
  name: "Your Studio Name",
  city: "Your city",
  ai: false,
  address: "",
  bio: "This is where you tell clients who you are: how you started, what you love to tattoo and what a first visit looks like.\n\nA few honest sentences are enough. Clients read this before they send a request.",
  startedYear: 2019,
  styles: ["Fine line", "Mandala", "Dotwork", "Geometric"],
  startingPricePaise: 3000_00,
  instagram: "",
  hours: "Tuesday to Sunday, 11 am to 8 pm",
  heroTitle: "",
  heroText: "",
  contactPhone: "",
  contactEmail: "",
  awards: [],
  slots: { hero: null, profile: null, contact: null, logo: null },
  styleImages: {},
  // As many as an artist can add. They show what clients want to know.
  questions: [
    { question: "Do I pay a deposit?", answer: "Yes, a small one by UPI to hold your date. It comes off the price of your tattoo." },
    { question: "Does it hurt?", answer: "A little. Most people say it feels like scratching. Ribs, feet, hands and spine are more sensitive, and we can take breaks whenever you want." },
    { question: "Are the needles new and sterile?", answer: "Always. I open new, sterile needles in front of you, wear fresh gloves and clean everything between clients." },
    { question: "When is it healed?", answer: "The skin usually needs 2 to 4 weeks. Keep it clean, don’t scratch it, and avoid swimming and strong sun until then. I send you the aftercare steps." },
    { question: "Is a touch-up included?", answer: "Yes, one small touch-up is free in the first 3 months, once the tattoo has healed." },
    { question: "Do you do cover-ups?", answer: "Often, yes. It depends on the size and colour of the old tattoo. Add a photo of it to your request, and I tell you what is possible." },
  ],
  photos: [
    photo("mandala", "Mandala on the palm", "Mandala"),
    photo("butterfly", "Butterfly, dotwork wings", "Dotwork"),
    photo("rose", "Rose with two leaves", "Fine line"),
    photo("mountains", "Mountains at night", "Geometric"),
    photo("compass", "Compass", "Geometric"),
    photo("fern", "Fern", "Fine line"),
  ],
  profilePhotoId: "mark",
  reviews: { total: 0, stars: null, newest: [] },
};

/* What an artist gets, before signing up. */
export default function Example() {
  useEffect(() => {
    document.title = "Example artist page | Ink Convention";
    window.scrollTo(0, 0);
  }, []);
  return (
    <>
      <aside className="example-bar">
        <p><strong>Example page</strong> Not a real artist.<span> Yours has your own work, prices and link.</span></p>
        <Link to="/signup">Make my page</Link>
      </aside>
      <Booking example={EXAMPLE} />
    </>
  );
}
