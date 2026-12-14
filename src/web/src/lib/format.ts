const UNITS = ["B", "KB", "MB", "GB", "TB"];

export const bytes = (n: number | null | undefined): string => {
  if (!n || n <= 0) return "0 B";

  const i = Math.min(
    UNITS.length - 1,
    Math.floor(Math.log(n) / Math.log(1000)),
  );
  const value = n / 1000 ** i;

  return `${value >= 100 || i === 0 ? Math.round(value) : value.toFixed(1)} ${UNITS[i]}`;
};

export const GB = 1000 ** 3;

/** Bytes as a GB number for an input box: at most 2 decimals, so 53.6870912 shows as 53.69. */
export const gbInput = (bytes: number): string =>
  String(Math.round((bytes / GB) * 100) / 100);

export const quota = (n: number | null): string =>
  n === null ? "no limit" : bytes(n);

export const quality = (
  height: number | null | undefined,
  fps?: number | null,
): string => {
  if (!height) return "—";

  if (height >= 4320) return "No cap";

  return fps && fps > 30 ? `${height}p${fps}` : `${height}p`;
};

const CODECS: Record<string, string> = {
  avc1: "H.264",
  vp09: "VP9",
  vp9: "VP9",
  av01: "AV1",
};

// Copies store the full codec string (e.g. avc1.4D401F); the family before the dot is what people know.
export const codec = (c: string | null | undefined): string | null => {
  if (!c) return null;

  const family = c.split(".")[0]?.toLowerCase() ?? c;

  return CODECS[family] ?? family.toUpperCase();
};

export const copyLine = (c: {
  height: number | null;
  fps?: number | null;
  videoCodec?: string | null;
  sizeBytes: number | null;
}) =>
  [
    quality(c.height, c.fps),
    codec(c.videoCodec),
    c.sizeBytes ? bytes(c.sizeBytes) : null,
  ]
    .filter((x) => x && x !== "—")
    .join(" · ");

export const duration = (s: number | null): string => {
  if (!s) return "";

  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");

  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
};

export const eta = (s: number | null): string | null => {
  if (!s || s <= 0) return null;

  if (s < 60) return `about ${Math.round(s)} s left`;

  if (s < 3600) return `about ${Math.round(s / 60)} min left`;

  return `about ${(s / 3600).toFixed(1)} h left`;
};

export const when = (iso: string | null): string => {
  if (!iso) return "";

  const d = new Date(iso);
  const today = new Date().toDateString() === d.toDateString();
  const time = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

  return today
    ? `today ${time}`
    : `${d.toLocaleDateString([], { month: "short", day: "numeric" })} ${time}`;
};

export const userName = (
  name: string | null | undefined,
  id: string | null | undefined,
) => name || (id ? `user ${id.slice(0, 8)}` : "—");
