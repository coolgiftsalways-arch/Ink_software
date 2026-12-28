import { useEffect, useRef } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";

import type { Photo } from "../api.ts";
import { photoUrl } from "../photo.ts";
import { Button } from "../ui.tsx";

/* One photo, large. Arrow keys and swipes go to the next one. */
export function Lightbox({
  photos,
  index,
  slug,
  onMove,
  onClose,
  onChoose,
}: {
  photos: Photo[];
  index: number;
  slug: string;
  onMove: (index: number) => void;
  onClose: () => void;
  onChoose: (photo: Photo) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const touchX = useRef(0);
  const photo = photos[index]!;
  const step = (amount: number) => {
    const next = index + amount;
    if (photos[next]) onMove(next);
  };

  useEffect(() => {
    dialog.current?.showModal(); // Keeps the keyboard inside. Escape closes it.
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, []);

  return (
    <dialog
      ref={dialog}
      className="lightbox"
      aria-label={photo.title || "Tattoo"}
      onClose={onClose}
      onKeyDown={(event) => {
        if (event.key === "ArrowLeft") step(-1);
        if (event.key === "ArrowRight") step(1);
      }}
      onTouchStart={(event) => {
        touchX.current = event.touches[0]!.clientX;
      }}
      onTouchEnd={(event) => {
        const moved = event.changedTouches[0]!.clientX - touchX.current;
        if (Math.abs(moved) > 50) step(moved > 0 ? -1 : 1);
      }}
    >
      <button type="button" className="round close" aria-label="Close" onClick={() => dialog.current?.close()}>
        <X size={22} aria-hidden="true" />
      </button>
      <img
        key={photo.id}
        src={photoUrl(slug, photo.id, "large")}
        width={photo.width}
        height={photo.height}
        alt={photo.title || "Tattoo"}
        style={{ backgroundImage: `url("${photoUrl(slug, photo.id)}")` }}
      />
      <footer>
        <p>
          <strong>{photo.title || "Tattoo"}</strong>
          {photo.style && <span>{photo.style}</span>}
        </p>
        <div>
          <button type="button" className="round" aria-label="Previous photo" disabled={index === 0} onClick={() => step(-1)}>
            <ChevronLeft size={22} aria-hidden="true" />
          </button>
          <button type="button" className="round" aria-label="Next photo" disabled={index === photos.length - 1} onClick={() => step(1)}>
            <ChevronRight size={22} aria-hidden="true" />
          </button>
          <Button kind="coral" onClick={() => onChoose(photo)}>I want something like this</Button>
        </div>
      </footer>
    </dialog>
  );
}
