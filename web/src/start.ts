import { createContext, useContext } from "react";

/* What the server already knew when it drew the page, by API address. So the
   first page appears at once, without asking again. */
export const Start = createContext<Record<string, unknown>>({});

export const useStart = <T>(path: string) => useContext(Start)[path] as T | undefined;

/* True while the page still is the one the server drew. It is already on the
   screen then, so it must not fade in again. */
const first = typeof location === "undefined" ? "" : location.pathname;
export const isDrawn = () => location.pathname === first && document.getElementById("root")!.hasAttribute("data-drawn");
