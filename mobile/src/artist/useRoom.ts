import { useCallback, useRef } from "react";

import { api, type Room, type RoomPhoto } from "../api";
import type { Picked } from "../photos";
import { prepareForRoom } from "../photos";
import { useLive } from "../ui";

/* The chat and the designs of one client, always up to date. */
export function useRoom(id: string) {
  const known = useRef<Room>(undefined);
  const live = useLive(
    useCallback(async () => {
      const fresh = await api<Room>(`/rooms/${id}?version=${known.current?.version ?? ""}`);
      // With nothing new, the answer has only the version.
      if (known.current?.version !== fresh.version) known.current = fresh;
      return known.current!;
    }, [id]),
    4,
  );
  const { show } = live;
  const act = useCallback(
    async (path: string, body?: object, method = "POST") => {
      const fresh = await api<Room>(`/rooms/${id}${path}`, method, body);
      known.current = fresh;
      show(fresh);
      return fresh;
    },
    [id, show],
  );
  const addPhoto = useCallback(
    async (photo: Picked, kind: RoomPhoto["kind"]) => (await act("/photos", { ...(await prepareForRoom(photo)), kind })).added!,
    [act],
  );
  return { room: live.data, error: live.error, load: live.load, act, addPhoto };
}
