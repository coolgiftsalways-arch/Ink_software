import type { CSSProperties } from "react";
import type { Look } from "../themes/look.ts";

/* The covers of looks 11 to 20. The drawings belong to the look (theme.css in
   its folder); the photos are always the artist's own. */
export function LookCover({ look, photos }: { look: Look; photos: string[] }) {
  const shown = photos.slice(0, look.coverPhotos ?? 1);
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
