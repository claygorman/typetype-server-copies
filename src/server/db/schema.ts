import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export type Settings = {
  enabled: boolean;
  /** everyone = every signed-in user may keep playlists; allowlist = only users set to "allowed". */
  whoCanKeep: "everyone" | "allowlist";
  /** null = no limit */
  defaultQuotaBytes: number | null;
  /** null = best available */
  defaultMaxHeight: number | null;
  /** keepers = only users who kept a playlist with the video; anyone = any signed-in user. */
  whoCanPlay: "keepers" | "anyone";
  downloadsAtATime: number;
  /** Pause new downloads when the folder's disk is this full. */
  folderMaxUsedPercent: number;
};

export const DEFAULT_SETTINGS: Settings = {
  enabled: false,
  whoCanKeep: "everyone",
  defaultQuotaBytes: 50 * 1000 ** 3, // decimal GB, as the admin page shows sizes
  defaultMaxHeight: 1080,
  whoCanPlay: "keepers",
  downloadsAtATime: 1,
  folderMaxUsedPercent: 90,
};

export const settings = pgTable("settings", {
  id: integer("id").primaryKey().default(1),
  value: jsonb("value").$type<Settings>().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/** TypeType users this service has seen, plus the admin's per-user overrides. */
export const users = pgTable("users", {
  id: text("id").primaryKey(),
  name: text("name"),
  /** null = follow the instance rule; allowed / blocked = explicit override. */
  access: text("access").$type<"allowed" | "blocked">(),
  quotaBytes: bigint("quota_bytes", { mode: "number" }),
  /** true when quotaBytes is an override (null quota + override = no limit). */
  quotaOverride: boolean("quota_override").notNull().default(false),
  maxHeight: integer("max_height"),
  maxHeightOverride: boolean("max_height_override").notNull().default(false),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const keptPlaylists = pgTable(
  "kept_playlists",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    playlistId: text("playlist_id").notNull(),
    name: text("name").notNull(),
    keptAt: timestamp("kept_at", { withTimezone: true }).notNull().defaultNow(),
    syncedAt: timestamp("synced_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("kept_playlists_user_playlist").on(t.userId, t.playlistId),
  ],
);

export const keptVideos = pgTable(
  "kept_videos",
  {
    keptPlaylistId: text("kept_playlist_id")
      .notNull()
      .references(() => keptPlaylists.id, { onDelete: "cascade" }),
    videoKey: text("video_key").notNull(),
    url: text("url").notNull(),
    title: text("title").notNull().default(""),
    thumbnail: text("thumbnail"),
    durationSeconds: integer("duration_seconds"),
    position: integer("position").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.keptPlaylistId, t.videoKey] }),

    // The queue and the cleanup look videos up by key across every playlist.
    index("kept_videos_video_key").on(t.videoKey),
  ],
);

/** Values the service makes for itself on first start, such as the key that signs playback links. */
export const secrets = pgTable("secrets", {
  name: text("name").primaryKey(),
  value: text("value").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export type CopyStatus =
  "waiting" | "downloading" | "ready" | "unavailable" | "retrying" | "skipped";

/** One stored file per video, shared by every user who keeps it (each user is still charged its full size). */
export const copies = pgTable(
  "copies",
  {
    videoKey: text("video_key").primaryKey(),
    url: text("url").notNull(),
    status: text("status").$type<CopyStatus>().notNull().default("waiting"),
    backend: text("backend").$type<"folder">().notNull().default("folder"),
    fileName: text("file_name"),
    sizeBytes: bigint("size_bytes", { mode: "number" }),
    expectedBytes: bigint("expected_bytes", { mode: "number" }),
    mimeType: text("mime_type"),
    height: integer("height"),
    fps: integer("fps"),
    videoCodec: text("video_codec"),
    attempts: integer("attempts").notNull().default(0),
    lastError: text("last_error"),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }),
    /** Lower runs first among one user's waiting videos ("Move to top"). */
    priority: integer("priority").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    readyAt: timestamp("ready_at", { withTimezone: true }),
  },
  (t) => [index("copies_status").on(t.status)],
);
