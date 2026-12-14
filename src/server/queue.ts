import { and, eq, inArray, isNull, lte, ne, notExists, or } from "drizzle-orm";
import type { FastifyBaseLogger } from "fastify";
import { type Db, getSettings } from "./db/index.js";
import { copies, keptPlaylists, keptVideos } from "./db/schema.js";
import type { DownloaderClient, Job } from "./downloader.js";
import { NOT_SUPPORTED } from "./playlists.js";
import { effectiveFor, getUser, usageBytes } from "./policy.js";
import type { FolderStore } from "./storage/folder.js";
import type { TypeTypeClient } from "./typetype/client.js";
import {
  chooseFormat,
  fallbackFormat,
  type Format,
  isDownloaderFull,
  isPermanentFailure,
  isYoutube,
  siteOf,
  mimeTypeFor,
  retryDelayMs,
} from "./video.js";

const TICK_MS = 5_000;
const POLL_MS = 5_000;
const JOB_TIMEOUT_MS = 3 * 3_600_000;
const SKIP_UNFIT_MS = 30 * 60_000;
const CLEANUP_EVERY_MS = 10 * 60_000;

export type Progress = {
  videoKey: string;
  userId: string;
  startedAt: number;
  job: Job | null;
  format: Format | null;
};

export type PauseReason =
  "disabled" | "disk_full" | "no_folder" | "downloader_full" | null;

type Candidate = { videoKey: string; url: string; userId: string };

type Deps = {
  db: Db;
  tt: TypeTypeClient;
  serviceToken: () => Promise<string>;
  downloader: DownloaderClient;
  store: FolderStore | null;
  log: FastifyBaseLogger;
};

export const createQueue = ({
  db,
  tt,
  serviceToken,
  downloader,
  store,
  log,
}: Deps) => {
  const running = new Map<string, Progress>();
  const cancelled = new Set<string>();
  // user -> videoKey -> until: videos that did not fit the user's quota, not tried again for a while.
  const unfit = new Map<string, Map<string, number>>();
  let lastUser = "";
  let pause: PauseReason = null;

  // TypeType's Downloader refuses jobs (507) when ITS disk is low. That's not the video's fault: pause the
  // whole queue for a while, show it on the admin page, and don't count it against the video.
  const DOWNLOADER_FULL_PAUSE_MS = 10 * 60_000;
  let downloaderFullUntil = 0;
  let timer: NodeJS.Timeout | null = null;
  let lastCleanup = 0;

  /** Waiting videos with their keepers, in playlist order: the oldest kept playlist first, then position. */
  const candidates = async (): Promise<Candidate[]> =>
    db
      .select({
        videoKey: copies.videoKey,
        url: copies.url,
        userId: keptPlaylists.userId,
      })
      .from(copies)
      .innerJoin(keptVideos, eq(keptVideos.videoKey, copies.videoKey))
      .innerJoin(keptPlaylists, eq(keptPlaylists.id, keptVideos.keptPlaylistId))
      .where(
        and(
          inArray(copies.status, ["waiting", "retrying"]),
          or(
            isNull(copies.nextAttemptAt),
            lte(copies.nextAttemptAt, new Date()),
          ),
        ),
      )
      .orderBy(copies.priority, keptPlaylists.keptAt, keptVideos.position)
      .limit(2000);

  /** Takes users in turn so one big playlist never blocks everyone else. */
  const pick = async (): Promise<{
    candidate: Candidate;
    format: Format;
  } | null> => {
    const settings = await getSettings(db);
    const byUser = new Map<string, Candidate[]>();

    for (const c of await candidates()) {
      if (running.has(c.videoKey)) continue;

      const list = byUser.get(c.userId) ?? [];

      if (!list.some((x) => x.videoKey === c.videoKey)) list.push(c);

      byUser.set(c.userId, list);
    }

    const order = [...byUser.keys()].sort();
    const start = order.findIndex((u) => u > lastUser);
    const rotated =
      start < 0 ? order : [...order.slice(start), ...order.slice(0, start)];

    for (const userId of rotated) {
      const policy = effectiveFor(settings, await getUser(db, userId));

      if (!policy.canKeep) continue;

      const used = await usageBytes(db, userId);
      const skips = unfit.get(userId) ?? new Map<string, number>();

      for (const candidate of byUser.get(userId) ?? []) {
        if ((skips.get(candidate.videoKey) ?? 0) > Date.now()) continue;

        if (!siteOf(candidate.url)) {
          await db
            .update(copies)
            .set({ status: "unavailable", lastError: NOT_SUPPORTED })
            .where(eq(copies.videoKey, candidate.videoKey));

          continue;
        }

        const format = await resolveFormat(candidate.url, policy.maxHeight);
        const need = format.expectedBytes ?? 0;

        if (policy.quotaBytes !== null && used + need > policy.quotaBytes) {
          skips.set(candidate.videoKey, Date.now() + SKIP_UNFIT_MS);
          unfit.set(userId, skips);
          continue;
        }

        lastUser = userId;

        return { candidate, format };
      }
    }

    return null;
  };

  const resolveFormat = async (
    url: string,
    maxHeight: number | null,
  ): Promise<Format> => {
    if (!isYoutube(url)) return fallbackFormat(maxHeight, false);

    try {
      const info = await tt.youtubeStreams(await serviceToken(), url);

      if (info.isLive) return fallbackFormat(maxHeight);

      return chooseFormat(
        info.videoOnlyStreams ?? [],
        info.audioStreams ?? [],
        maxHeight,
      );
    } catch {
      return fallbackFormat(maxHeight);
    }
  };

  const fail = async (key: string, message: string): Promise<void> => {
    const row = await db.query.copies.findFirst({
      where: eq(copies.videoKey, key),
    });

    if (isDownloaderFull(message)) {
      downloaderFullUntil = Date.now() + DOWNLOADER_FULL_PAUSE_MS;
      pause = "downloader_full";

      await db
        .update(copies)
        .set({
          status: "retrying",
          lastError: message.slice(0, 500),
          nextAttemptAt: new Date(downloaderFullUntil),
        })
        .where(eq(copies.videoKey, key));
      log.warn({ video: key }, "Downloader is low on space; pausing downloads");

      return;
    }

    const attempts = (row?.attempts ?? 0) + 1;
    const permanent = isPermanentFailure(message);

    await db
      .update(copies)
      .set({
        status: permanent ? "unavailable" : "retrying",
        attempts,
        lastError: message.slice(0, 500),
        nextAttemptAt: permanent
          ? null
          : new Date(Date.now() + retryDelayMs(attempts)),
      })
      .where(eq(copies.videoKey, key));
    log.warn(
      { video: key, permanent, attempts },
      "server copy download failed",
    );
  };

  const run = async ({
    candidate,
    format,
  }: {
    candidate: Candidate;
    format: Format;
  }): Promise<void> => {
    const key = candidate.videoKey;
    const progress: Progress = {
      videoKey: key,
      userId: candidate.userId,
      startedAt: Date.now(),
      job: null,
      format,
    };

    running.set(key, progress);
    await db
      .update(copies)
      .set({ status: "downloading", expectedBytes: format.expectedBytes })
      .where(eq(copies.videoKey, key));
    let jobId: string | null = null;

    try {
      if (!store) throw new Error("No storage folder is configured");

      jobId = await downloader.createJob(
        candidate.url,
        format,
        `Bearer ${await serviceToken()}`,
      );
      const deadline = Date.now() + JOB_TIMEOUT_MS;
      let job: Job | null = null;

      while (Date.now() < deadline) {
        if (cancelled.has(key)) break;

        job = await downloader.job(jobId);
        progress.job = job;

        if (job.status === "done" || job.status === "failed") break;

        await new Promise((r) => setTimeout(r, POLL_MS));
      }

      if (cancelled.has(key)) {
        await downloader.cancel(jobId);
        await db
          .update(copies)
          .set({ status: "skipped" })
          .where(eq(copies.videoKey, key));

        return;
      }

      if (!job || (job.status !== "done" && job.status !== "failed")) {
        await downloader.cancel(jobId);
        await fail(key, "Download timed out");

        return;
      }

      if (job.status === "failed") {
        await fail(key, job.error ?? "Download failed");

        return;
      }

      const ext = /^[a-z0-9]{2,5}$/.test(job.container ?? "")
        ? (job.container as string)
        : format.container;
      const fileName = `${key}.${ext}`;
      const size = await store.write(
        fileName,
        await downloader.artifact(jobId),
      );

      await db
        .update(copies)
        .set({
          status: "ready",
          backend: "folder",
          fileName,
          sizeBytes: size,
          mimeType: mimeTypeFor(ext),
          height: job.height ?? format.height,
          fps: job.fps,
          videoCodec: job.videoCodec ?? format.videoCodec,
          lastError: null,
          nextAttemptAt: null,
          readyAt: new Date(),
        })
        .where(eq(copies.videoKey, key));
      log.info({ video: key, bytes: size }, "server copy ready");
    } catch (error) {
      await fail(key, error instanceof Error ? error.message : String(error));
    } finally {
      if (jobId) await downloader.remove(jobId);

      running.delete(key);
      cancelled.delete(key);
    }
  };

  /** Deletes copies that no kept playlist holds any more. */
  const cleanup = async (): Promise<void> => {
    const orphans = await db
      .select({ videoKey: copies.videoKey, fileName: copies.fileName })
      .from(copies)
      .where(
        and(
          ne(copies.status, "downloading"),
          notExists(
            db
              .select({ videoKey: keptVideos.videoKey })
              .from(keptVideos)
              .where(eq(keptVideos.videoKey, copies.videoKey)),
          ),
        ),
      );

    for (const o of orphans) {
      if (o.fileName && store)
        await store.remove(o.fileName).catch(() => undefined);

      await db.delete(copies).where(eq(copies.videoKey, o.videoKey));
    }

    if (orphans.length > 0)
      log.info({ removed: orphans.length }, "removed copies nobody keeps");
  };

  const tick = async (): Promise<void> => {
    const settings = await getSettings(db);

    if (Date.now() - lastCleanup > CLEANUP_EVERY_MS) {
      lastCleanup = Date.now();
      await cleanup();
    }

    if (!settings.enabled) {
      pause = "disabled";

      return;
    }

    if (!store) {
      pause = "no_folder";

      return;
    }

    const disk = await store.disk();

    if (disk.usedPercent >= settings.folderMaxUsedPercent) {
      pause = "disk_full";

      return;
    }

    if (Date.now() < downloaderFullUntil) {
      pause = "downloader_full";

      return;
    }

    pause = null;

    while (running.size < Math.max(1, settings.downloadsAtATime)) {
      const next = await pick();

      if (!next) return;

      void run(next);
    }
  };

  return {
    start: async (): Promise<void> => {
      // A restart interrupts downloads; they go back in line.
      await db
        .update(copies)
        .set({ status: "waiting" })
        .where(eq(copies.status, "downloading"));
      const loop = async () => {
        try {
          await tick();
        } catch (error) {
          log.error({ err: error }, "server copies queue tick failed");
        }

        timer = setTimeout(loop, TICK_MS);
      };

      void loop();
    },
    stop: () => {
      if (timer) clearTimeout(timer);
    },
    running: () => [...running.values()],
    pauseReason: () => pause,
    cancel: (key: string) => {
      if (running.has(key)) cancelled.add(key);
    },
    /** Forget quota skips, e.g. after the admin raises a quota. */
    resetUnfit: (userId?: string) =>
      userId ? unfit.delete(userId) : unfit.clear(),
    unfitFor: (userId: string): Set<string> => {
      const now = Date.now();

      return new Set(
        [...(unfit.get(userId) ?? new Map()).entries()]
          .filter(([, t]) => t > now)
          .map(([k]) => k),
      );
    },
  };
};

export type Queue = ReturnType<typeof createQueue>;
