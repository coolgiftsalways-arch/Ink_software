import { Router } from "express";

import type { Database } from "../db.ts";
import { shownArtists } from "../portfolio.ts";

export function artistsRoutes(db: Database) {
  const router = Router();

  router.get("/", async (_req, res) => {
    res.json({ artists: await shownArtists(db) });
  });

  return router;
}
