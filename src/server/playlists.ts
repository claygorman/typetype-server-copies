import { randomUUID } from "node:crypto";
import { and, eq, notInArray } from "drizzle-orm";
import type { Db } from "./db/index.js";
import { copies, keptPlaylists, keptVideos } from "./db/schema.js";
import { fromInserted } from "./db/upsert.js";
import type { TypeTypeClient } from "./typetype/client.js";
import { siteOf, videoKey } from "./video.js";

export const NOT_SUPPORTED =
  "Not supported: only YouTube, Bilibili and NicoNico videos can be kept";

/** Videos the Downloader cannot fetch are recorded as such once, instead of failing and retrying. */
const unsupported = (url: string) =>
  siteOf(url)
    ? {}
    : { status: "unavailable" as const, lastError: NOT_SUPPORTED };

/** Kept playlists are re-read from TypeType when their owner is active and the last read is older than this. */
export const RESYNC_AFTER_MS = 10 * 60_000;

export type KeptRow = typeof keptPlaylists.$inferSelect;

/** Copies the playlist's current videos from TypeType and queues the ones without a copy. */
export const syncPlaylist = async (
  db: Db,
  tt: TypeTypeClient,
  token: string,
  kept: KeptRow,
): Promise<void> => {
  const playlist = await tt.playlist(token, kept.playlistId);
  const rows = playlist.videos.map((v, i) => ({
    keptPlaylistId: kept.id,
    videoKey: videoKey(v.url),
    url: v.url,
    title: v.title ?? "",
    thumbnail: v.thumbnail || null,
    durationSeconds: Number.isFinite(v.duration)
      ? Math.round(v.duration)
      : null,
    position: Number.isFinite(v.position) ? v.position : i,
  }));
  // One playlist can list a video twice; keep the first.
  const unique = [...new Map(rows.map((r) => [r.videoKey, r])).values()];

  await db.transaction(async (tx) => {
    if (unique.length === 0) {
      await tx.delete(keptVideos).where(eq(keptVideos.keptPlaylistId, kept.id));
    } else {
      await tx.delete(keptVideos).where(
        and(
          eq(keptVideos.keptPlaylistId, kept.id),
          notInArray(
            keptVideos.videoKey,
            unique.map((r) => r.videoKey),
          ),
        ),
      );
      await tx
        .insert(keptVideos)
        .values(unique)
        .onConflictDoUpdate({
          target: [keptVideos.keptPlaylistId, keptVideos.videoKey],
          set: fromInserted(keptVideos, [
            "title",
            "thumbnail",
            "durationSeconds",
            "position",
            "url",
          ]),
        });
      await tx
        .insert(copies)
        .values(
          unique.map((r) => ({
            videoKey: r.videoKey,
            url: r.url,
            ...unsupported(r.url),
          })),
        )
        .onConflictDoNothing();
    }

    await tx
      .update(keptPlaylists)
      .set({ name: playlist.name, syncedAt: new Date() })
      .where(eq(keptPlaylists.id, kept.id));
  });
};

export const keepPlaylist = async (
  db: Db,
  tt: TypeTypeClient,
  token: string,
  userId: string,
  playlistId: string,
): Promise<KeptRow> => {
  const playlist = await tt.playlist(token, playlistId);
  const [row] = await db
    .insert(keptPlaylists)
    .values({ id: randomUUID(), userId, playlistId, name: playlist.name })
    .onConflictDoUpdate({
      target: [keptPlaylists.userId, keptPlaylists.playlistId],
      set: { name: playlist.name },
    })
    .returning();

  if (!row) throw new Error("keep insert returned nothing");

  await syncPlaylist(db, tt, token, row);

  return row;
};

/**
 * Stops keeping a playlist. Files are not deleted here: the cleanup removes a copy once no kept playlist
 * holds it any more.
 */
export const unkeepPlaylist = async (
  db: Db,
  userId: string,
  playlistId: string,
): Promise<void> => {
  // Its kept_videos rows go with it (ON DELETE CASCADE).
  await db
    .delete(keptPlaylists)
    .where(
      and(
        eq(keptPlaylists.userId, userId),
        eq(keptPlaylists.playlistId, playlistId),
      ),
    );
};

/** Re-reads every kept playlist of a user that has not been read recently. Failures are left for next time. */
export const resyncStale = async (
  db: Db,
  tt: TypeTypeClient,
  token: string,
  userId: string,
): Promise<void> => {
  const rows = await db.query.keptPlaylists.findMany({
    where: eq(keptPlaylists.userId, userId),
  });

  for (const row of rows) {
    if (row.syncedAt && Date.now() - row.syncedAt.getTime() < RESYNC_AFTER_MS)
      continue;

    try {
      await syncPlaylist(db, tt, token, row);
    } catch {
      // The playlist may have been deleted in TypeType; the next visit tries again.
    }
  }
};
