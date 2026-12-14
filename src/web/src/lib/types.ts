export type Me = {
  id: string;
  isAdmin: boolean;
  canKeep: boolean;
  reason: "disabled" | "blocked" | "not_allowed" | null;
  quotaBytes: number | null;
  maxHeight: number | null;
  quotaSetForYou: boolean;
  maxHeightSetForYou: boolean;
  usedBytes: number;
  paused: boolean;
};

export type PlaylistItem = {
  id: string;
  name: string;
  videoCount: number;
  kept: boolean;
  keptAt: string | null;
  ready: number;
  downloading: number;
  waiting: number;
  unavailable: number;
  outOfSpace: number;
};

export type CopyStatus =
  "waiting" | "downloading" | "ready" | "unavailable" | "retrying" | "skipped";

export type VideoItem = {
  videoKey: string;
  url: string;
  title: string;
  thumbnail: string | null;
  durationSeconds: number | null;
  position: number;
  status: CopyStatus;
  sizeBytes: number | null;
  height: number | null;
  lastError: string | null;
  nextAttemptAt: string | null;
  shared: boolean;
  outOfSpace: boolean;
  progressPercent: number | null;
};

export type Page<T> = {
  page: number;
  pageSize: number;
  total: number;
  items: T[];
};

export type Settings = {
  enabled: boolean;
  whoCanKeep: "everyone" | "allowlist";
  defaultQuotaBytes: number | null;
  defaultMaxHeight: number | null;
  whoCanPlay: "keepers" | "anyone";
  downloadsAtATime: number;
  folderMaxUsedPercent: number;
};

export type OverrideRow = {
  id: string;
  name: string | null;
  access: "allowed" | "blocked" | null;
  quotaOverride: boolean;
  quotaBytes: number | null;
  maxHeightOverride: boolean;
  maxHeight: number | null;
  usedBytes: number;
};

export type UserHit = { id: string; name: string; email?: string };

export type Storage = {
  files: number;
  diskBytes: number;
  savedBytes: number;
  downloading: number;
  waiting: number;
  /** Videos that failed for good and need Retry or Skip. */
  attention: number;
  paused: "disabled" | "disk_full" | "no_folder" | "downloader_full" | null;
  folder: {
    path: string;
    variable: string;
    totalBytes: number;
    freeBytes: number;
    usedPercent: number;
    /** Used % where downloads stop; drawn as a line on the bar. */
    limitPercent: number | null;
  } | null;
  /** TypeType Downloader's temporary files disk, when mounted read-only (DOWNLOADER_DATA_DIR). */
  downloader: {
    path: string;
    variable: string;
    totalBytes: number;
    freeBytes: number;
    usedPercent: number;
    /** Used % where downloads stop; drawn as a line on the bar. */
    limitPercent: number | null;
  } | null;
};

export type QuotaRow = {
  id: string;
  name: string | null;
  usedBytes: number;
  quotaBytes: number | null;
  maxHeight: number | null;
  override: boolean;
  canKeep: boolean;
};

export type DownloadRow = {
  videoKey: string;
  url: string;
  status: CopyStatus;
  sizeBytes: number | null;
  expectedBytes: number | null;
  height: number | null;
  fps: number | null;
  videoCodec: string | null;
  attempts: number;
  lastError: string | null;
  nextAttemptAt: string | null;
  readyAt: string | null;
  userId: string | null;
  userName: string | null;
  title: string | null;
  playlist: string | null;
  progressPercent: number | null;
  speedBytesPerSecond: number | null;
  etaSeconds: number | null;
};
