import type { CSSProperties } from "react";

import { OnSkin } from "./OnSkin.tsx";
import { layersOf, type Design, type RoomData, type RoomPhoto } from "./types.ts";

/* Shows the part of the photo with the tattoo. */
function closeUp({ x, y, width }: Design, body: RoomPhoto, size: number): CSSProperties {
  const shape = body.width / body.height;
  const wide = Math.max(size, size * shape, Math.min(size * 6, (size * 0.66) / width));
  const from = (at: number, all: number) => Math.min(0, Math.max(size - all, size / 2 - at * all));
  return { width: wide, left: from(x, wide), top: from(y, wide / shape) };
}

/* A design as a small square. */
export function Thumb({ room, url, design, size }: { room: RoomData; url: (id: string) => string; design: Design; size: number }) {
  const body = room.photos.find(({ id }) => id === design.bodyId);
  return (
    <span className="thumb" style={{ width: size, height: size }} aria-hidden="true">
      {body
        ? <span style={closeUp(design, body, size)}><OnSkin url={url} photos={room.photos} body={body} layers={layersOf(design)} /></span>
        : <img src={url(design.photoId)} alt="" />}
    </span>
  );
}
