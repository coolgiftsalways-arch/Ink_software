import { useEffect, useRef } from "react";
import { X } from "lucide-react";

import { OnSkin } from "./OnSkin.tsx";
import { layersOf, type Design, type RoomPhoto } from "./types.ts";

/* A photo or a design from the chat, large and with zoom. */
export function Viewer({ url, photos, body, design, onClose }: { url: (id: string) => string; photos: RoomPhoto[]; body: RoomPhoto; design?: Design; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal(); // Escape closes it
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, []);
  return (
    <dialog ref={dialog} className="viewer" aria-label={design ? "The design" : "Photo"} onClose={onClose} onClick={(event) => event.target === dialog.current && dialog.current.close()}>
      <button type="button" className="round" aria-label="Close" onClick={() => dialog.current?.close()}><X size={22} aria-hidden="true" /></button>
      <OnSkin url={url} photos={photos} body={body} layers={design ? layersOf(design) : []} canZoom />
    </dialog>
  );
}
