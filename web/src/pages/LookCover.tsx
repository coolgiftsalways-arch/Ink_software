import type { CSSProperties } from "react";
import type { ThemeId } from "../../../server/themes.ts";

/* The covers of looks 11 to 20. The drawings belong to the look; the photos
   are always the artist's own. How many photos each cover can show: */
const PHOTOS: Partial<Record<ThemeId, number>> = {
  "minimal-dark": 1,
  "clean-white": 1,
  "split-grid": 3,
  "bold-type": 1,
  "modern-neon": 1,
  "oriental-ink": 1,
  "nature-ink": 1,
  "futuristic": 1,
  "art-gallery": 3,
  "raw-studio": 1,
};

export function LookCover({ look, photos }: { look: ThemeId; photos: string[] }) {
  const shown = photos.slice(0, PHOTOS[look] ?? 1);
  return (
    <div className="look-cover" data-photos={shown.length} aria-hidden="true">
      <i className="look-cover-back" />
      {shown.length > 0 && (
        <div className="look-cover-photos">
          {shown.map((src) => (
            <span key={src} className="look-cover-photo">
              <img src={src} alt="" />
            </span>
          ))}
        </div>
      )}
      <i className="look-cover-front" />
    </div>
  );
}

/** "Black Rose Tattoo" becomes "Black" and "Rose Tattoo", one line each. */
export function CoverName({ name }: { name: string }) {
  const [first = "", ...rest] = name.trim().split(/\s+/);
  // The second line is written at 0.72 of the size
  const longest = Math.max(4, first.length, ...rest.map((word) => word.length * 0.72));
  return (
    <h1 className="hero-name" style={{ "--longest": longest } as CSSProperties}>
      {first} {rest.length > 0 && <span>{rest.join(" ")}</span>}
    </h1>
  );
}
