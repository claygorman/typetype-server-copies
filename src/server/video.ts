import { createHash } from "node:crypto";
import type { StreamItem } from "./typetype/client.js";

const YOUTUBE_ID =
  /(?:[?&]v=|\/shorts\/|\/live\/|\/embed\/|youtu\.be\/)([A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])/;
const VALID_KEY = /^[A-Za-z0-9_-]{11,64}$/;

const isYoutube = (url: string): boolean => {
  try {
    const host = new URL(url).hostname.toLowerCase();

    return (
      host === "youtu.be" ||
      host === "youtube.com" ||
      host.endsWith(".youtube.com")
    );
  } catch {
    return false;
  }
};

/** Same key as the v1 fork feature, so its files can be adopted: the YouTube id, else a hash of the URL. */
const hostOf = (url: string): string => {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return "";
  }
};

const onDomain = (host: string, domain: string): boolean =>
  host === domain || host.endsWith(`.${domain}`);

/** Sites TypeType-Downloader can fetch; anything else fails there, so it is not tried. */
export type Site = "youtube" | "bilibili" | "niconico" | null;

export const siteOf = (url: string): Site => {
  const host = hostOf(url);

  if (isYoutube(url)) return "youtube";

  if (
    host === "b23.tv" ||
    onDomain(host, "bilibili.com") ||
    onDomain(host, "bilibili.tv")
  )
    return "bilibili";

  if (host === "nico.ms" || onDomain(host, "nicovideo.jp")) return "niconico";

  return null;
};

const BILIBILI_ID = /\/video\/(BV[0-9A-Za-z]{10}|av\d+)/;
const NICONICO_ID = /\b((?:sm|so|nm)\d+)\b/;

/** One key per video, so the same video under two links is stored once. */
const siteKey = (url: string): string | null => {
  const site = siteOf(url);

  if (site === "youtube") return YOUTUBE_ID.exec(url)?.[1] ?? null;

  if (site === "bilibili") {
    const id = BILIBILI_ID.exec(url)?.[1];

    if (!id) return null;

    // Multi-part videos: each part is its own video.
    const part = Number(new URL(url).searchParams.get("p") ?? "1");

    return part > 1 ? `bilibili-${id}-p${part}` : `bilibili-${id}`;
  }

  if (site === "niconico") {
    const id = NICONICO_ID.exec(url)?.[1];

    return id ? `niconico-${id}` : null;
  }

  return null;
};

export const videoKey = (url: string): string => {
  const trimmed = url.trim();
  const key = siteKey(trimmed);

  if (key) return key;

  const canonical = trimmed.split("#")[0] ?? trimmed;

  return createHash("sha256")
    .update(canonical, "utf8")
    .digest("hex")
    .slice(0, 32);
};

export const isValidKey = (key: string): boolean => VALID_KEY.test(key);

export { isYoutube };

export type Format = {
  container: string;
  videoCodec: string | null;
  height: number;
  expectedBytes: number | null;
};

const CODECS = ["avc1", "vp09", "vp9", "av01"] as const;
const UNCAPPED = 4320;

const family = (s: StreamItem): string | null => {
  const codec = s.codec?.toLowerCase() ?? "";

  return CODECS.find((c) => codec.startsWith(c)) ?? null;
};

/** Vertical videos report their short side as the quality, like the player does. */
const effectiveHeight = (s: StreamItem): number =>
  s.width > 0 ? Math.min(s.width, s.height) : s.height;

// H.264 plays everywhere, so it wins at equal height; YouTube only offers it up to 1080p.
const rank = (s: StreamItem): number =>
  ({ avc1: 0, vp09: 1, vp9: 1, av01: 2 })[family(s) ?? "av01"] ?? 2;

/** Picks the best video stream at or under maxHeight (null = no cap), like the v1 chooser. */
export const chooseFormat = (
  videos: StreamItem[],
  audios: StreamItem[],
  maxHeight: number | null,
): Format => {
  const usable = videos.filter((s) => s.height > 0 && family(s) !== null);

  if (usable.length === 0) return fallbackFormat(maxHeight);

  const lowest = Math.min(...usable.map(effectiveHeight));
  const fitting = usable.filter(
    (s) => maxHeight === null || effectiveHeight(s) <= maxHeight,
  );
  const pool =
    fitting.length > 0
      ? fitting
      : usable.filter((s) => effectiveHeight(s) === lowest);
  const best = [...pool].sort(
    (a, b) =>
      effectiveHeight(b) - effectiveHeight(a) ||
      rank(a) - rank(b) ||
      (b.bitrate ?? 0) - (a.bitrate ?? 0),
  )[0];

  if (!best) return fallbackFormat(maxHeight);

  const audioBytes = Math.max(0, ...audios.map((a) => a.contentLength || 0));
  const container = best.mimeType.split("/")[1]?.split(";")[0]?.trim() || "mp4";

  return {
    container,
    videoCodec: best.codec?.split(".")[0]?.toLowerCase() ?? null,
    height: best.height,
    expectedBytes:
      best.contentLength > 0 ? best.contentLength + audioBytes : null,
  };
};

/** Without stream info: an empty codec means H.264, which stops at 1080p, so higher targets ask for VP9. */
export const fallbackFormat = (
  maxHeight: number | null,
  youtube = true,
): Format => ({
  container: "mp4",
  // Other sites: no codec, so the Downloader picks the best at the height.
  videoCodec:
    youtube && (maxHeight === null || maxHeight > 1080) ? "vp09" : null,
  height: maxHeight ?? UNCAPPED,
  expectedBytes: null,
});

export const mimeTypeFor = (container: string | null): string => {
  const c = (container ?? "mp4").toLowerCase();

  if (c === "webm") return "video/webm";

  if (c === "mkv") return "video/x-matroska";

  return "video/mp4";
};

// Failures that will not change by waiting: the video is gone, private, members-only or blocked.
const PERMANENT = [
  /private/i,
  /removed/i,
  /unavailable/i,
  /not available/i,
  /members[- ]only/i,
  /\bage[- ]?(restricted|gated|verification)\b|confirm your age|sign in to confirm/i,
  /copyright/i,
  /terminated/i,
  /does not exist/i,
  /\b40[34]\b/,
  /\b410\b/,
  /\b451\b/,
];

/**
 * Checked first: the Downloader's own trouble (a 5xx, its disk filling up) passes, whatever words the
 * message also contains ("503: Service Unavailable" must not read as "video unavailable").
 */
const TRANSIENT = [
  /Downloader returned 5\d\d\b/i,
  /free[- ]space|disk (is )?full|no space left|storage is below/i,
];

/** The Downloader's own disk is low (HTTP 507, "below the free-space threshold"). */
export const isDownloaderFull = (message: string): boolean =>
  /Downloader returned 507\b|free[- ]space threshold|no space left/i.test(
    message,
  );

export const isPermanentFailure = (message: string): boolean =>
  !TRANSIENT.some((re) => re.test(message)) &&
  PERMANENT.some((re) => re.test(message));

/** Transient failures retry with growing gaps, then settle on one try a day. */
export const retryDelayMs = (attempts: number): number => {
  const steps = [5 * 60_000, 30 * 60_000, 2 * 3_600_000, 8 * 3_600_000];

  return steps[attempts - 1] ?? 24 * 3_600_000;
};
