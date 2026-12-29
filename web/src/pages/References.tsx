import { useEffect, useId, useRef, useState } from "react";
import { ImagePlus, X } from "lucide-react";

import { PhotoError, prepareRoomPhoto } from "../photo.ts";
import { Notice } from "../ui.tsx";

export const MAX_REFERENCES = 3;

export type Reference = Omit<Awaited<ReturnType<typeof prepareRoomPhoto>>, "onPaper">;

/* Photos of tattoos the client likes. They are only sent together with the
   request, into the private room of the client and the artist. */
export function References({ photos, onChange }: { photos: Reference[]; onChange: (photos: Reference[]) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const id = useId();
  const picker = useRef<HTMLInputElement>(null);
  const isHere = useRef(true);
  useEffect(() => {
    isHere.current = true;
    return () => { isHere.current = false; };
  }, []);

  async function add(files: File[]) {
    const room = MAX_REFERENCES - photos.length;
    const added: Reference[] = [];
    let problem = files.length > room ? `You can add up to ${MAX_REFERENCES} photos.` : "";
    setBusy(true);
    setError("");
    for (const file of files.slice(0, room)) {
      try {
        const { onPaper: _, ...photo } = await prepareRoomPhoto(file, false);
        added.push(photo);
      } catch (failure) {
        problem = failure instanceof PhotoError ? `This photo ${failure.message}` : "This photo can’t be added. Try another one.";
      }
    }
    if (!isHere.current) return;
    setBusy(false);
    setError(problem);
    if (added.length) onChange([...photos, ...added]);
  }

  return (
    <div className="field refs" role="group" aria-label="Photos you like">
      <label htmlFor={id}>Photos you like (optional)</label>
      <ul>
        {photos.map((photo, index) => (
          <li key={index}>
            <img src={`data:image/jpeg;base64,${photo.data}`} alt={`Your photo ${index + 1}`} />
            <button type="button" aria-label={`Remove photo ${index + 1}`} onClick={() => { setError(""); onChange(photos.filter((one) => one !== photo)); }}>
              <X size={16} aria-hidden="true" />
            </button>
          </li>
        ))}
        {photos.length < MAX_REFERENCES && (
          <li>
            <button type="button" className="refs-add" disabled={busy} onClick={() => picker.current?.click()}>
              <ImagePlus size={22} aria-hidden="true" /> {busy ? "One moment…" : "Add photos"}
            </button>
          </li>
        )}
      </ul>
      <input
        ref={picker}
        id={id}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          event.target.value = ""; // The same photo can be chosen again
          if (files.length) void add(files);
        }}
      />
      <small>For example a screenshot from Instagram or Pinterest. Only the artist sees them.</small>
      <Notice>{error}</Notice>
    </div>
  );
}
