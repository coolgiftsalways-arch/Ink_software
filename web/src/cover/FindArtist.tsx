import { useEffect, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router";
import { ArrowRight, MapPin, Search, Star } from "lucide-react";

import { COMPANY } from "../../../server/company.ts";
import { api, rupees } from "../api.ts";
import { photoUrl } from "../photo.ts";
import { useStart } from "../start.ts";
import { SitePage } from "./Site.tsx";

interface Artist {
  slug: string;
  name: string;
  city: string;
  styles: string[];
  startingPricePaise: number | null;
  coverId: string;
  profilePhotoId: string | null;
  stars: number | null;
  reviews: number;
}
interface Choice {
  value: string;
  total: number;
}
interface Found {
  artists: Artist[];
  hasMore?: boolean;
  cities?: Choice[]; // Missing until the database knows the search
  styles?: Choice[];
}

function Card({ artist, style }: { artist: Artist; style: string }) {
  // The style somebody looks for is always one of the names shown.
  const styles = [...new Set([...artist.styles.filter((name) => name === style), ...artist.styles])];
  return (
    <li>
      <Link className="find-card" to={`/book/${artist.slug}`} state={{ from: "directory" }}>
        <img src={photoUrl(artist.slug, artist.coverId)} alt={`Tattoo by ${artist.name}`} loading="lazy" width="400" height="400" />
        <span className="find-name">
          {artist.profilePhotoId && <img src={photoUrl(artist.slug, artist.profilePhotoId)} alt="" loading="lazy" width="44" height="44" />}
          <span>
            <strong>{artist.name}</strong>
            <span><MapPin size={14} aria-hidden="true" /> {artist.city}</span>
          </span>
          {artist.stars !== null && (
            <span className="find-stars" aria-label={`${artist.stars} of 5 stars, ${artist.reviews} reviews`}><Star size={15} aria-hidden="true" /> {artist.stars} <small>({artist.reviews})</small></span>
          )}
        </span>
        <span className="find-styles">{styles.slice(0, 3).map((name) => <i key={name}>{name}</i>)}</span>
        <span className="find-go">
          {artist.startingPricePaise ? `From ${rupees(artist.startingPricePaise)}` : "Ask for a price"}
          <ArrowRight size={17} aria-hidden="true" />
        </span>
      </Link>
    </li>
  );
}

/* Clients look for an artist by city and style. The search is in the address,
   so a link such as /artists?city=Mumbai can be shared. */
export default function FindArtist() {
  const [params, setParams] = useSearchParams();
  const [error, setError] = useState("");
  const [isMore, setIsMore] = useState(false);
  const city = params.get("city") ?? "";
  const style = params.get("style") ?? "";
  const words = params.get("words") ?? "";
  const query = new URLSearchParams({ city, style, words }).toString();
  const drawn = useStart<Found>(`/artists?${query}`); // The server already searched
  const [found, setFound] = useState(drawn);

  useEffect(() => {
    let isOld = false;
    setError("");
    if (drawn) {
      setFound(drawn);
      return undefined;
    }
    api<Found>(`/artists?${query}`)
      .then((data) => !isOld && setFound(data))
      .catch((loadError: Error) => !isOld && setError(loadError.message));
    return () => {
      isOld = true;
    };
  }, [query, drawn]);

  const change = (name: string, value: string) =>
    setParams((old) => {
      const next = new URLSearchParams(old);
      if (value) next.set(name, value);
      else next.delete(name);
      return next;
    }, { replace: true, preventScrollReset: true });
  const search = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    change("words", String(new FormData(event.currentTarget).get("words")).trim());
  };
  async function more() {
    setIsMore(true);
    try {
      const page = Math.ceil(found!.artists.length / 30);
      const next = await api<Found>(`/artists?${query}&page=${page}`);
      const known = new Set(found!.artists.map(({ slug }) => slug));
      setFound({ ...next, artists: [...found!.artists, ...next.artists.filter(({ slug }) => !known.has(slug))] });
    } catch (moreError) {
      setError((moreError as Error).message);
    } finally {
      setIsMore(false);
    }
  }

  const isSearching = Boolean(city || style || words);
  const cities = found?.cities ?? [];
  // A link can name a city that nobody is in, or write it another way.
  const known = cities.find(({ value }) => value.toLowerCase() === city.toLowerCase())?.value ?? city;
  const hasStyles = Boolean(found?.styles?.length);
  return (
    <SitePage title="Find an artist" intro={`Choose your city${hasStyles ? " and a style" : ""}, look at real work, and ask the artist directly. No login needed.`}>
      <section className="find" aria-busy={!found}>
        {found?.cities && (
          <>
            <div className="find-bar">
              <label>
                <span>City</span>
                <select value={known} onChange={(event) => change("city", event.target.value)}>
                  <option value="">All cities</option>
                  {known && !cities.some(({ value }) => value === known) && <option value={known}>{known}</option>}
                  {cities.map(({ value, total }) => <option key={value} value={value}>{value} ({total})</option>)}
                </select>
              </label>
              <form role="search" onSubmit={search}>
                <label>
                  <span>Name</span>
                  <input key={words} type="search" name="words" defaultValue={words} placeholder="Artist or studio" maxLength={80} />
                </label>
                <button type="submit" aria-label="Search"><Search size={20} aria-hidden="true" /></button>
              </form>
            </div>
            {hasStyles && (
              <div className="find-chips" role="group" aria-label="Style">
                <button type="button" aria-pressed={!style} onClick={() => change("style", "")}>All styles</button>
                {found.styles!.map(({ value }) => (
                  <button key={value} type="button" aria-pressed={style === value} onClick={() => change("style", style === value ? "" : value)}>{value}</button>
                ))}
              </div>
            )}
          </>
        )}
        {error && <p role="alert">{error}</p>}
        {found && (
          <>
            <ul className="find-cards">
              {found.artists.map((artist) => <Card key={artist.slug} artist={artist} style={style} />)}
            </ul>
            {!found.artists.length && (
              <div className="find-none">
                <h2>{isSearching ? "Nobody found yet" : "The first artists are coming"}</h2>
                <p>{isSearching ? "Try another city or style." : "Tell us your idea and your city on WhatsApp, and we’ll help you look for an artist."}</p>
                {!isSearching && COMPANY.whatsapp && <a href={COMPANY.whatsapp} target="_blank" rel="noreferrer">Message us on WhatsApp</a>}
                {isSearching && <button type="button" onClick={() => setParams({}, { replace: true })}>Show everybody</button>}
              </div>
            )}
            {found.hasMore && <button type="button" className="find-more" disabled={isMore} onClick={() => void more()}>{isMore ? "One moment…" : "Show more"}</button>}
          </>
        )}
      </section>
      <p className="find-join">Are you a tattoo artist? <Link to="/signup">Show your work here</Link></p>
    </SitePage>
  );
}
