import {
  and,
  count,
  desc,
  eq,
  inArray,
  isNotNull,
  min,
  ne,
  or,
  sum,
} from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { diskOf } from "../storage/folder.js";

import type { Auth } from "../auth.js";
import { getSettings, saveSettings } from "../db/index.js";
import {
  copies,
  type CopyStatus,
  keptPlaylists,
  keptVideos,
  users,
} from "../db/schema.js";
import { effectiveFor, usageBytes } from "../policy.js";
import type { Queue } from "../queue.js";
import type { Deps } from "./deps.js";
import { pageOf } from "./user.js";

const settingsBody = z.object({
  enabled: z.boolean(),
  whoCanKeep: z.enum(["everyone", "allowlist"]),
  defaultQuotaBytes: z.number().int().nonnegative().nullable(),
  defaultMaxHeight: z.number().int().positive().nullable(),
  whoCanPlay: z.enum(["keepers", "anyone"]),
  downloadsAtATime: z.number().int().min(1).max(4),
  folderMaxUsedPercent: z.number().int().min(10).max(99),
});

const overrideBody = z.object({
  name: z.string().max(200).nullable().optional(),
  access: z.enum(["allowed", "blocked"]).nullable(),
  quotaOverride: z.boolean(),
  quotaBytes: z.number().int().nonnegative().nullable(),
  maxHeightOverride: z.boolean(),
  maxHeight: z.number().int().positive().nullable(),
});

type Tab = "active" | "attention" | "finished";

const TAB_STATUSES: Record<Tab, CopyStatus[]> = {
  active: ["downloading", "waiting", "retrying"],
  attention: ["unavailable", "skipped"],
  finished: ["ready"],
};

/**
 * Used % at which the Downloader starts refusing jobs: it wants BOTH at least `percent` free and at least
 * `bytes` free, so the lower of the two limits wins. Null when neither is known.
 */
export const downloaderLimitPercent = (
  totalBytes: number,
  minFree: { percent?: number; bytes?: number } = {},
): number | null => {
  const limits: number[] = [];

  if (minFree.percent !== undefined) limits.push(100 - minFree.percent);

  if (minFree.bytes !== undefined && totalBytes > 0)
    limits.push(Math.max(0, ((totalBytes - minFree.bytes) / totalBytes) * 100));

  return limits.length ? Math.min(...limits) : null;
};

const downloaderDisk = async (
  path: string,
  minFree?: { percent?: number; bytes?: number },
) => {
  const disk = await diskOf(path);

  return disk
    ? {
        path,
        variable: "DOWNLOADER_DATA_DIR",
        ...disk,
        limitPercent: downloaderLimitPercent(disk.totalBytes, minFree),
      }
    : null;
};

export const adminRoutes = async (
  app: FastifyInstance,
  deps: Deps & { auth: Auth; queue: Queue },
) => {
  const { db, tt, auth, queue, store, downloaderDataDir, downloaderMinFree } =
    deps;

  app.get("/api/v1/admin/settings", async (req, reply) => {
    if (!(await auth.requireAdmin(req, reply))) return;

    return {
      settings: await getSettings(db),

      // Shown read-only with a lock: these come from the environment, not from this page.
      environment: {
        folder: store?.dir ?? null,
        folderVariable: "SERVER_COPIES_DIR",
      },
    };
  });

  app.put("/api/v1/admin/settings", async (req, reply) => {
    if (!(await auth.requireAdmin(req, reply))) return;

    const body = settingsBody.safeParse(req.body);

    if (!body.success) {
      return reply
        .code(400)
        .send({ error: body.error.issues[0]?.message ?? "invalid settings" });
    }

    await saveSettings(db, body.data);
    queue.resetUnfit();

    return { settings: body.data };
  });

  /** Users with an override, 50 per page. */
  app.get("/api/v1/admin/overrides", async (req, reply) => {
    if (!(await auth.requireAdmin(req, reply))) return;

    const { page, size, offset } = pageOf(
      (req.query as { page?: string }).page,
    );

    const where = or(
      isNotNull(users.access),
      eq(users.quotaOverride, true),
      eq(users.maxHeightOverride, true),
    );

    const [rows, [total]] = await Promise.all([
      db
        .select()
        .from(users)
        .where(where)
        .orderBy(users.name)
        .limit(size)
        .offset(offset),
      db.select({ n: count() }).from(users).where(where),
    ]);

    const items = await Promise.all(
      rows.map(async (u) => ({ ...u, usedBytes: await usageBytes(db, u.id) })),
    );

    return { page, pageSize: size, total: Number(total?.n ?? 0), items };
  });

  app.put("/api/v1/admin/users/:id", async (req, reply) => {
    if (!(await auth.requireAdmin(req, reply))) return;

    const { id } = req.params as { id: string };
    const body = overrideBody.safeParse(req.body);

    if (!body.success) {
      return reply
        .code(400)
        .send({ error: body.error.issues[0]?.message ?? "invalid override" });
    }

    const { name, ...values } = body.data;

    await db
      .insert(users)
      .values({ id, name: name ?? null, ...values })
      .onConflictDoUpdate({
        target: users.id,
        set: { ...values, ...(name ? { name } : {}) },
      });

    queue.resetUnfit(id);

    return { ok: true };
  });

  app.delete("/api/v1/admin/users/:id/override", async (req, reply) => {
    if (!(await auth.requireAdmin(req, reply))) return;

    const { id } = req.params as { id: string };

    await db
      .update(users)
      .set({
        access: null,
        quotaOverride: false,
        quotaBytes: null,
        maxHeightOverride: false,
        maxHeight: null,
      })
      .where(eq(users.id, id));

    queue.resetUnfit(id);

    return { ok: true };
  });

  /** Find-a-user autocomplete: TypeType's own admin user search, called with the admin's token. */
  app.get("/api/v1/admin/users/search", async (req, reply) => {
    const admin = await auth.requireAdmin(req, reply);

    if (!admin) return;

    const q = String((req.query as { q?: string }).q ?? "").trim();

    if (q.length < 2) return { items: [] };

    return { items: await tt.searchUsers(admin.token, q) };
  });

  app.get("/api/v1/admin/storage", async (req, reply) => {
    if (!(await auth.requireAdmin(req, reply))) return;

    // Bytes users are charged in total: each ready copy once per user who keeps it.
    const charged = db
      .selectDistinct({
        userId: keptPlaylists.userId,
        videoKey: copies.videoKey,
        sizeBytes: copies.sizeBytes,
      })
      .from(copies)
      .innerJoin(keptVideos, eq(keptVideos.videoKey, copies.videoKey))
      .innerJoin(keptPlaylists, eq(keptPlaylists.id, keptVideos.keptPlaylistId))
      .where(eq(copies.status, "ready"))
      .as("charged");

    const [[files], [kept]] = await Promise.all([
      db
        .select({ n: count(), bytes: sum(copies.sizeBytes) })
        .from(copies)
        .where(eq(copies.status, "ready")),

      db.select({ bytes: sum(charged.sizeBytes) }).from(charged),
    ]);

    const [waiting] = await db
      .select({ n: count() })
      .from(copies)
      .where(inArray(copies.status, ["waiting", "retrying"]));

    // Failed for good and waiting on an admin (Retry or Skip). Skipped ones were a choice, so they don't count.
    const [attention] = await db
      .select({ n: count() })
      .from(copies)
      .where(eq(copies.status, "unavailable"));

    const diskBytes = Number(files?.bytes ?? 0);
    const chargedBytes = Number(kept?.bytes ?? 0);

    return {
      files: Number(files?.n ?? 0),
      diskBytes,
      savedBytes: Math.max(0, chargedBytes - diskBytes),
      downloading: queue.running().length,
      waiting: Number(waiting?.n ?? 0),
      attention: Number(attention?.n ?? 0),
      paused: queue.pauseReason(),
      folder: store
        ? {
            path: store.dir,
            variable: "SERVER_COPIES_DIR",
            ...(await store.disk()),
            // Downloads pause past this (admin setting "stop at % used").
            limitPercent: (await getSettings(db)).folderMaxUsedPercent,
          }
        : null,
      downloader: downloaderDataDir
        ? await downloaderDisk(downloaderDataDir, downloaderMinFree)
        : null,
    };
  });

  /** Every user who keeps something, with usage against their quota. */
  app.get("/api/v1/admin/quotas", async (req, reply) => {
    if (!(await auth.requireAdmin(req, reply))) return;

    const { page, size, offset } = pageOf(
      (req.query as { page?: string }).page,
    );
    const settings = await getSettings(db);

    const keepers = db
      .selectDistinct({ userId: keptPlaylists.userId })
      .from(keptPlaylists)
      .as("keepers");

    const [rows, [total]] = await Promise.all([
      db
        .select({ user: users })
        .from(keepers)
        .innerJoin(users, eq(users.id, keepers.userId))
        .orderBy(users.name)
        .limit(size)
        .offset(offset),
      db.select({ n: count() }).from(keepers),
    ]);

    const items = await Promise.all(
      rows.map(async ({ user }) => {
        const policy = effectiveFor(settings, user);

        return {
          id: user.id,
          name: user.name,
          usedBytes: await usageBytes(db, user.id),
          quotaBytes: policy.quotaBytes,
          maxHeight: policy.maxHeight,
          override:
            user.quotaOverride ||
            user.maxHeightOverride ||
            user.access !== null,
          canKeep: policy.canKeep,
        };
      }),
    );

    return { page, pageSize: size, total: Number(total?.n ?? 0), items };
  });

  app.get("/api/v1/admin/downloads", async (req, reply) => {
    if (!(await auth.requireAdmin(req, reply))) return;

    const q = req.query as { tab?: string; page?: string };
    const tab: Tab =
      q.tab === "attention" || q.tab === "finished" ? q.tab : "active";
    const { page, size, offset } = pageOf(q.page);

    const where = inArray(copies.status, TAB_STATUSES[tab]);

    // Who asked for each copy: the earliest keeper, for the user column.
    const keeper = db
      .select({
        videoKey: keptVideos.videoKey,
        userId: min(keptPlaylists.userId).as("user_id"),
        title: min(keptVideos.title).as("title"),
        playlist: min(keptPlaylists.name).as("playlist"),
      })
      .from(keptVideos)
      .innerJoin(keptPlaylists, eq(keptPlaylists.id, keptVideos.keptPlaylistId))
      .groupBy(keptVideos.videoKey)
      .as("keeper");

    const order =
      tab === "finished"
        ? [desc(copies.readyAt)]
        : [
            desc(eq(copies.status, "downloading")),
            copies.priority,
            copies.createdAt,
          ];

    const [rows, [total]] = await Promise.all([
      db
        .select({
          videoKey: copies.videoKey,
          url: copies.url,
          status: copies.status,
          sizeBytes: copies.sizeBytes,
          expectedBytes: copies.expectedBytes,
          height: copies.height,
          fps: copies.fps,
          videoCodec: copies.videoCodec,
          attempts: copies.attempts,
          lastError: copies.lastError,
          nextAttemptAt: copies.nextAttemptAt,
          readyAt: copies.readyAt,
          userId: keeper.userId,
          userName: users.name,
          title: keeper.title,
          playlist: keeper.playlist,
        })
        .from(copies)
        .leftJoin(keeper, eq(keeper.videoKey, copies.videoKey))
        .leftJoin(users, eq(users.id, keeper.userId))
        .where(where)
        .orderBy(...order)
        .limit(size)
        .offset(offset),
      db.select({ n: count() }).from(copies).where(where),
    ]);

    const running = new Map(queue.running().map((r) => [r.videoKey, r]));

    return {
      tab,
      page,
      pageSize: size,
      total: Number(total?.n ?? 0),
      paused: queue.pauseReason(),
      items: rows.map((r) => {
        const job = running.get(r.videoKey)?.job;

        return {
          ...r,
          progressPercent: job?.progressPercent ?? null,
          speedBytesPerSecond: job?.speedBytesPerSecond ?? null,
          etaSeconds: job?.etaSeconds ?? null,
        };
      }),
    };
  });

  app.post("/api/v1/admin/downloads/:key/:action", async (req, reply) => {
    if (!(await auth.requireAdmin(req, reply))) return;

    const { key, action } = req.params as { key: string; action: string };
    const where = eq(copies.videoKey, key);

    switch (action) {
      case "cancel":
        queue.cancel(key);
        await db
          .update(copies)
          .set({ status: "skipped" })
          .where(and(where, ne(copies.status, "ready")));
        break;

      case "top": {
        const [lowest] = await db
          .select({ p: min(copies.priority) })
          .from(copies);

        await db
          .update(copies)
          .set({ priority: (lowest?.p ?? 0) - 1 })
          .where(where);
        break;
      }

      case "retry":
        await db
          .update(copies)
          .set({
            status: "waiting",
            attempts: 0,
            lastError: null,
            nextAttemptAt: null,
          })
          .where(and(where, ne(copies.status, "ready")));
        break;

      case "skip":
        await db
          .update(copies)
          .set({ status: "skipped" })
          .where(and(where, ne(copies.status, "ready")));
        break;

      default:
        return reply.code(404).send({ error: "unknown action" });
    }

    return { ok: true };
  });
};
