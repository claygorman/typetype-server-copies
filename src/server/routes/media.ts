import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";

import type { MediaSigner } from "../auth.js";
import { getSettings } from "../db/index.js";
import { copies } from "../db/schema.js";
import type { Deps } from "./deps.js";

/**
 * Serves a copy to the user its link was signed for. Range requests work (seeking), via @fastify/static's
 * sendFile. A bad or expired link gets 404, so a guessed URL reveals nothing.
 */
export const mediaRoutes = async (
  app: FastifyInstance,
  deps: Deps & { signer: MediaSigner },
) => {
  const { db, store, signer } = deps;

  app.get("/media/:file", async (req, reply) => {
    const { file } = req.params as { file: string };
    const q = req.query as { u?: string; e?: string; s?: string };
    const key = file.split(".")[0] ?? "";

    const valid = signer.verify(key, q.u ?? "", Number(q.e), q.s ?? "");

    if (!valid || !store) return reply.code(404).send();

    const [copy, settings] = await Promise.all([
      db.query.copies.findFirst({ where: eq(copies.videoKey, key) }),
      getSettings(db),
    ]);

    if (
      !settings.enabled ||
      copy?.status !== "ready" ||
      copy.fileName !== file
    ) {
      return reply.code(404).send();
    }

    reply.header("Cache-Control", "private, max-age=3600");
    reply.type(copy.mimeType ?? "video/mp4");

    return reply.sendFile(file, store.dir, { cacheControl: false });
  });
};
