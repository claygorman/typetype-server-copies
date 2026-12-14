import type { FastifyBaseLogger } from "fastify";
import type { Auth } from "./auth.js";
import type { Db } from "./db/index.js";
import { resyncStale } from "./playlists.js";
import type { TypeTypeClient } from "./typetype/client.js";

/** How often kept playlists are re-read in the background. */
export const RESYNC_EVERY_MS = 5 * 60_000;

/**
 * Re-reads kept playlists without waiting for the user to open a page, so a video added to a kept playlist in
 * TypeType starts downloading within minutes.
 *
 * Playlists are private, so they are read with the user's own token: the newest one this service has seen. A
 * TypeType token lasts an hour, so this covers the hour after the user last opened a Server Copies page or
 * played a video. After that, the next visit picks up the changes as before.
 */
export const startBackgroundResync = (deps: {
  db: Db;
  tt: TypeTypeClient;
  auth: Auth;
  log: FastifyBaseLogger;
}) => {
  let timer: NodeJS.Timeout | undefined;
  let stopped = false;

  const run = async () => {
    for (const user of await deps.auth.activeUsers()) {
      await resyncStale(deps.db, deps.tt, user.token, user.id);
    }
  };

  const loop = async () => {
    try {
      await run();
    } catch (error) {
      deps.log.warn({ err: error }, "background playlist re-check failed");
    }

    if (!stopped) timer = setTimeout(loop, RESYNC_EVERY_MS);
  };

  timer = setTimeout(loop, RESYNC_EVERY_MS);

  return {
    stop: () => {
      stopped = true;

      if (timer) clearTimeout(timer);
    },
  };
};
