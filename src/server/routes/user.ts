import { and, asc, count, countDistinct, eq, inArray } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { Auth, MediaSigner } from "../auth.js";
import { getSettings } from "../db/index.js";
import { copies, keptPlaylists, keptVideos } from "../db/schema.js";
import { keepPlaylist, resyncStale, unkeepPlaylist } from "../playlists.js";
import {
  effectiveFor,
  touchUser,
  userKeepsVideo,
  usageBytes,
} from "../policy.js";
import type { Queue } from "../queue.js";
import type { TypeTypeClient } from "../typetype/client.js";
import { videoKey } from "../video.js";
import type { Deps } from "./deps.js";

export const PAGE_SIZE = 50;

const pageOf = (raw: unknown, size = PAGE_SIZE) => {
  const page = Math.max(1, Number.parseInt(String(raw ?? "1"), 10) || 1);

  return { page, size, offset: (page - 1) * size };
};

export { pageOf };

/** Counts per kept playlist: ready / waiting / downloading / unavailable. */
const playlistCounts = async (deps: Deps, keptIds: string[]) => {
  if (keptIds.length === 0) return new Map<string, Record<string, number>>();

  const rows = await deps.db
    .select({
      kept: keptVideos.keptPlaylistId,
      status: copies.status,
      n: count(),
    })
    .from(keptVideos)
    .innerJoin(copies, eq(copies.videoKey, keptVideos.videoKey))
    .where(inArray(keptVideos.keptPlaylistId, keptIds))
    .groupBy(keptVideos.keptPlaylistId, copies.status);
  const out = new Map<string, Record<string, number>>();

  for (const r of rows) {
    const m = out.get(r.kept) ?? {};

    m[r.status] = Number(r.n);
    out.set(r.kept, m);
  }

  return out;
};

const activity = (
  deps: { db: Deps["db"]; tt: TypeTypeClient },
  token: string,
  userId: string,
) => {
  // Fire and forget: keeps kept playlists in step with TypeType while the user is around.
  void resyncStale(deps.db, deps.tt, token, userId).catch(() => undefined);
};

export const userRoutes = async (
  app: FastifyInstance,
  deps: Deps & { auth: Auth; signer: MediaSigner; queue: Queue },
) => {
  const { db, tt, auth, signer, queue } = deps;

  app.get("/api/v1/info", async () => {
    const settings = await getSettings(db);

    return { installed: true, enabled: settings.enabled };
  });

  app.get("/api/v1/me", async (req, reply) => {
    const user = await auth.require(req, reply);

    if (!user) return;

    const row = await touchUser(db, user.id, user.name);
    const settings = await getSettings(db);
    const policy = effectiveFor(settings, row);

    activity(deps, user.token, user.id);

    return {
      id: user.id,
      isAdmin: user.role === "admin",
      canKeep: policy.canKeep,
      reason: policy.reason,
      quotaBytes: policy.quotaBytes,
      maxHeight: policy.maxHeight,
      quotaSetForYou: row.quotaOverride,
      maxHeightSetForYou: row.maxHeightOverride,
      usedBytes: await usageBytes(db, user.id),
      // Users see that downloads are paused, never how full the server's disk is.
      paused: ["disk_full", "downloader_full"].includes(
        queue.pauseReason() ?? "",
      ),
    };
  });

  /** The player hook: is there a copy of this video for me? 404 = play normally. */
  app.get("/api/v1/lookup", async (req, reply) => {
    const user = await auth.require(req, reply);

    if (!user) return;

    const url = z
      .string()
      .url()
      .safeParse((req.query as { url?: string }).url);

    if (!url.success) return reply.code(400).send({ error: "url is required" });

    activity(deps, user.token, user.id);
    const key = videoKey(url.data);
    const copy = await db.query.copies.findFirst({
      where: eq(copies.videoKey, key),
    });

    if (!copy || copy.status !== "ready" || !copy.fileName)
      return reply.code(404).send({ error: "no copy" });

    const settings = await getSettings(db);

    if (!settings.enabled) return reply.code(404).send({ error: "no copy" });

    if (
      settings.whoCanPlay === "keepers" &&
      !(await userKeepsVideo(db, user.id, key))
    ) {
      return reply.code(404).send({ error: "no copy" });
    }

    const s = signer.sign(key, user.id);
    const query = new URLSearchParams({ u: s.u, e: String(s.e), s: s.s });

    return {
      mediaUrl: `${deps.basePath}/media/${copy.fileName}?${query}`,
      mimeType: copy.mimeType ?? "video/mp4",
      height: copy.height,
      fps: copy.fps,
      videoCodec: copy.videoCodec,
      sizeBytes: copy.sizeBytes,
      readyAt: copy.readyAt,
    };
  });

  /** The user's TypeType playlists, with whether each is kept and how far along it is. */
  app.get("/api/v1/playlists", async (req, reply) => {
    const user = await auth.require(req, reply);

    if (!user) return;

    const [list, kept] = await Promise.all([
      tt.playlists(user.token),
      db.query.keptPlaylists.findMany({
        where: eq(keptPlaylists.userId, user.id),
      }),
    ]);
    const keptBy = new Map(kept.map((k) => [k.playlistId, k]));
    const counts = await playlistCounts(
      deps,
      kept.map((k) => k.id),
    );
    const unfit = queue.unfitFor(user.id);
    const items = await Promise.all(
      list.map(async (p) => {
        const k = keptBy.get(p.id);
        const c = k ? (counts.get(k.id) ?? {}) : {};
        let outOfSpace = 0;

        if (k && unfit.size > 0) {
          const keys = await db
            .select({ key: keptVideos.videoKey })
            .from(keptVideos)
            .where(eq(keptVideos.keptPlaylistId, k.id));

          outOfSpace = keys.filter((r) => unfit.has(r.key)).length;
        }

        return {
          id: p.id,
          name: p.name,
          videoCount: p.videoCount,
          kept: Boolean(k),
          keptAt: k?.keptAt ?? null,
          ready: c.ready ?? 0,
          downloading: c.downloading ?? 0,
          waiting: (c.waiting ?? 0) + (c.retrying ?? 0),
          unavailable: (c.unavailable ?? 0) + (c.skipped ?? 0),
          outOfSpace,
        };
      }),
    );

    return { items };
  });

  app.put("/api/v1/playlists/:id/keep", async (req, reply) => {
    const user = await auth.require(req, reply);

    if (!user) return;

    const { id } = req.params as { id: string };
    const body = z.object({ keep: z.boolean() }).safeParse(req.body);

    if (!body.success)
      return reply.code(400).send({ error: "keep must be true or false" });

    if (!body.data.keep) {
      await unkeepPlaylist(db, user.id, id);

      return { kept: false };
    }

    const row = await touchUser(db, user.id, user.name);
    const policy = effectiveFor(await getSettings(db), row);

    if (!policy.canKeep)
      return reply.code(403).send({
        error: "You can't keep playlists on this server",
        reason: policy.reason,
      });

    await keepPlaylist(db, tt, user.token, user.id, id);

    return { kept: true };
  });

  /** Videos of one kept playlist with their copy state, 10 per page, optionally filtered. */
  app.get("/api/v1/playlists/:id/videos", async (req, reply) => {
    const user = await auth.require(req, reply);

    if (!user) return;

    const { id } = req.params as { id: string };
    const q = req.query as { page?: string; filter?: string };
    const kept = await db.query.keptPlaylists.findFirst({
      where: and(
        eq(keptPlaylists.userId, user.id),
        eq(keptPlaylists.playlistId, id),
      ),
    });

    if (!kept) return reply.code(404).send({ error: "playlist is not kept" });

    const { page, size, offset } = pageOf(q.page, 10);
    const filter =
      q.filter === "waiting"
        ? inArray(copies.status, ["waiting", "retrying", "downloading"])
        : q.filter === "unavailable"
          ? inArray(copies.status, ["unavailable", "skipped"])
          : undefined;
    const where = and(eq(keptVideos.keptPlaylistId, kept.id), filter);
    const [rows, [total]] = await Promise.all([
      db
        .select({
          videoKey: keptVideos.videoKey,
          url: keptVideos.url,
          title: keptVideos.title,
          thumbnail: keptVideos.thumbnail,
          durationSeconds: keptVideos.durationSeconds,
          position: keptVideos.position,
          status: copies.status,
          sizeBytes: copies.sizeBytes,
          height: copies.height,
          lastError: copies.lastError,
          nextAttemptAt: copies.nextAttemptAt,
        })
        .from(keptVideos)
        .innerJoin(copies, eq(copies.videoKey, keptVideos.videoKey))
        .where(where)
        .orderBy(asc(keptVideos.position))
        .limit(size)
        .offset(offset),
      db
        .select({ n: count() })
        .from(keptVideos)
        .innerJoin(copies, eq(copies.videoKey, keptVideos.videoKey))
        .where(where),
    ]);

    // How many users keep each of these videos: "shared" means the file is not only theirs.
    const keepers = rows.length
      ? await db
          .select({
            videoKey: keptVideos.videoKey,
            users: countDistinct(keptPlaylists.userId),
          })
          .from(keptVideos)
          .innerJoin(
            keptPlaylists,
            eq(keptPlaylists.id, keptVideos.keptPlaylistId),
          )
          .where(
            inArray(
              keptVideos.videoKey,
              rows.map((r) => r.videoKey),
            ),
          )
          .groupBy(keptVideos.videoKey)
      : [];

    const keeperCount = new Map(keepers.map((k) => [k.videoKey, k.users]));
    const unfit = queue.unfitFor(user.id);
    const running = new Map(queue.running().map((r) => [r.videoKey, r]));

    return {
      page,
      pageSize: size,
      total: Number(total?.n ?? 0),
      items: rows.map((r) => ({
        ...r,
        shared: (keeperCount.get(r.videoKey) ?? 0) > 1,
        outOfSpace: unfit.has(r.videoKey),
        progressPercent: running.get(r.videoKey)?.job?.progressPercent ?? null,
      })),
    };
  });
};
