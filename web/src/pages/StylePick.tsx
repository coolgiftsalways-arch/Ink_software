import type { Artist } from "./Booking.tsx";
import { TATTOO_STYLES } from "../../../server/tattoo-styles.ts";
import { photoUrl } from "../photo.ts";

const plain = (text: string) => text.toLowerCase().replace(/[^a-z]/g, "").replace("grey", "gray").replace("color", "colour").replace("and", "");

/* The styles a client can choose from: the ones this artist does. An artist
   who hasn't said it yet can be asked for any of them. */
function stylesOf(artist: Artist) {
  const own = new Set(artist.styles.map(plain));
  const some = TATTOO_STYLES.filter((item) => own.has(plain(item.title)) || artist.styleImages?.[item.id]);
  return some.length > 1 ? some : TATTOO_STYLES;
}

/* "Pick your tattoo style", above the request form. */
export function StylePick({ artist, chosen, onChoose }: { artist: Artist; chosen: string; onChoose: (id: string) => void }) {
  return (
    <section className="style-pick" id="sec-styles" aria-labelledby="style-pick">
      <h2 id="style-pick">Pick your tattoo style</h2>
      <p>Not sure yet? Leave it open, and we talk about it.</p>
      <ul>
        {stylesOf(artist).map((item) => {
          const picture = artist.styleImages?.[item.id];
          return (
            <li key={item.id}>
              <button type="button" aria-pressed={chosen === item.id} onClick={() => onChoose(chosen === item.id ? "" : item.id)}>
                {picture && <img src={photoUrl(artist.slug, picture)} alt="" loading="lazy" />}
                <strong>{item.title}</strong>
                <small>{item.description}</small>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
