import { and, eq, inArray } from "drizzle-orm";
import type { Db } from "./db/index.js";
import {
  copies,
  keptPlaylists,
  keptVideos,
  type Settings,
  users,
} from "./db/schema.js";

export type UserRow = typeof users.$inferSelect;

export type Effective = {
  canKeep: boolean;
  /** Why not, for the UI: disabled / blocked / not_allowed */
  reason: "disabled" | "blocked" | "not_allowed" | null;
  quotaBytes: number | null;
  maxHeight: number | null;
};

export const effectiveFor = (
  settings: Settings,
  user: UserRow | undefined,
): Effective => {
  const quotaBytes = user?.quotaOverride
    ? (user.quotaBytes ?? null)
    : settings.defaultQuotaBytes;
  const maxHeight = user?.maxHeightOverride
    ? (user.maxHeight ?? null)
    : settings.defaultMaxHeight;

  if (!settings.enabled)
    return { canKeep: false, reason: "disabled", quotaBytes, maxHeight };

  if (user?.access === "blocked")
    return { canKeep: false, reason: "blocked", quotaBytes, maxHeight };

  if (settings.whoCanKeep === "allowlist" && user?.access !== "allowed") {
    return { canKeep: false, reason: "not_allowed", quotaBytes, maxHeight };
  }

  return { canKeep: true, reason: null, quotaBytes, maxHeight };
};

/** Remembers a TypeType user the first time they show up, and when they were last active. */
export const touchUser = async (
  db: Db,
  id: string,
  name: string | null,
): Promise<UserRow> => {
  const [row] = await db
    .insert(users)
    .values({ id, name, lastSeenAt: new Date() })
    .onConflictDoUpdate({
      target: users.id,
      set: { lastSeenAt: new Date(), ...(name ? { name } : {}) },
    })
    .returning();

  if (!row) throw new Error("user upsert returned nothing");

  return row;
};

export const getUser = (db: Db, id: string) =>
  db.query.users.findFirst({ where: eq(users.id, id) });

/**
 * Bytes a user is charged: every ready copy in their kept playlists, counted once per video, at full size even when
 * other users keep the same file.
 */
export const usageBytes = async (db: Db, userId: string): Promise<number> => {
  const rows = await db
    .selectDistinct({ videoKey: copies.videoKey, size: copies.sizeBytes })
    .from(copies)
    .innerJoin(keptVideos, eq(keptVideos.videoKey, copies.videoKey))
    .innerJoin(keptPlaylists, eq(keptPlaylists.id, keptVideos.keptPlaylistId))
    .where(
      and(
        eq(keptPlaylists.userId, userId),
        inArray(copies.status, ["ready", "downloading"]),
      ),
    );

  return rows.reduce((sum, r) => sum + (r.size ?? 0), 0);
};

/** True when the user keeps a playlist that holds this video. */
export const userKeepsVideo = async (
  db: Db,
  userId: string,
  key: string,
): Promise<boolean> => {
  const [row] = await db
    .select({ videoKey: keptVideos.videoKey })
    .from(keptVideos)
    .innerJoin(keptPlaylists, eq(keptPlaylists.id, keptVideos.keptPlaylistId))
    .where(and(eq(keptPlaylists.userId, userId), eq(keptVideos.videoKey, key)))
    .limit(1);

  return Boolean(row);
};
