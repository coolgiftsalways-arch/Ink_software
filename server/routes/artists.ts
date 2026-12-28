import { Router } from "express";

import type { Database } from "../db.ts";
import { findArtists } from "../search.ts";

/* "Find an artist". Public. */
export function artistsRoutes(db: Database) {
  const router = Router();
  router.get("/", async (req, res) => {
    res.json(await findArtists(db, req.query));
  });
  return router;
}
