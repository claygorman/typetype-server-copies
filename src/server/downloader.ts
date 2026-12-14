import { Readable } from "node:stream";
import type { ReadableStream } from "node:stream/web";
import type { Format } from "./video.js";

export type Job = {
  status: "queued" | "running" | "done" | "failed" | string;
  error: string | null;
  stage: string | null;
  progressPercent: number | null;
  downloadedBytes: number | null;
  totalBytes: number | null;
  etaSeconds: number | null;
  speedBytesPerSecond: number | null;
  container: string | null;
  height: number | null;
  fps: number | null;
  videoCodec: string | null;
};

type RawJob = {
  status?: string;
  error?: string;
  stage?: string;
  progressPercent?: number | null;
  downloadedBytes?: number | null;
  totalBytes?: number | null;
  etaSeconds?: number | null;
  speedBytesPerSecond?: number | null;
  resolved?: {
    container?: string;
    height?: number;
    fps?: number;
    videoCodec?: string;
  } | null;
};

const num = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : null;

const parseJob = (raw: RawJob): Job => ({
  status: raw.status ?? "",
  error: raw.error?.trim() || null,
  stage: raw.stage?.trim() || null,
  progressPercent: num(raw.progressPercent),
  downloadedBytes: num(raw.downloadedBytes),
  totalBytes: num(raw.totalBytes),
  etaSeconds: num(raw.etaSeconds),
  speedBytesPerSecond: num(raw.speedBytesPerSecond),
  container: raw.resolved?.container?.trim() || null,
  height: num(raw.resolved?.height) || null,
  fps: num(raw.resolved?.fps) ? Math.round(raw.resolved?.fps ?? 0) : null,
  videoCodec: raw.resolved?.videoCodec?.trim().slice(0, 64) || null,
});

/** Client for TypeType-Downloader's job API (the same requests the v1 fork feature made). */
export const createDownloaderClient = (baseUrl: string) => {
  const base = baseUrl.replace(/\/+$/, "");
  const jobUrl = (id: string) =>
    `${base}/jobs/${id.replace(/[^A-Za-z0-9_-]/g, "")}`;

  const fail = async (res: Response): Promise<never> => {
    const body = (await res.json().catch(() => ({}))) as { error?: string };

    throw new Error(
      `Downloader returned ${res.status}${body.error ? `: ${body.error}` : ""}`,
    );
  };

  return {
    createJob: async (
      url: string,
      format: Format,
      authorization: string,
    ): Promise<string> => {
      const res = await fetch(`${base}/jobs`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: authorization,
        },
        body: JSON.stringify({
          url,
          options: {
            mode: "video",
            quality: "best",
            format: format.container,
            container: format.container,
            height: format.height,
            videoCodec: format.videoCodec ?? "",
            allowQualityFallback: false,
            sponsorBlock: false,
            thumbnailOnly: false,
          },
        }),
        signal: AbortSignal.timeout(30_000),
      });

      if (!res.ok) await fail(res);

      return ((await res.json()) as { id: string }).id;
    },
    job: async (id: string): Promise<Job> => {
      const res = await fetch(jobUrl(id), {
        signal: AbortSignal.timeout(30_000),
      });

      if (!res.ok) await fail(res);

      return parseJob((await res.json()) as RawJob);
    },
    artifact: async (id: string): Promise<Readable> => {
      const res = await fetch(`${jobUrl(id)}/artifact`);

      if (!res.ok || !res.body) await fail(res);

      return Readable.fromWeb(res.body as ReadableStream);
    },
    cancel: async (id: string): Promise<void> => {
      await fetch(`${jobUrl(id)}/cancel`, { method: "POST" }).catch(
        () => undefined,
      );
    },
    remove: async (id: string): Promise<void> => {
      await fetch(jobUrl(id), { method: "DELETE" }).catch(() => undefined);
    },
  };
};

export type DownloaderClient = ReturnType<typeof createDownloaderClient>;
