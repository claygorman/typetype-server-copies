import { readFileSync } from "node:fs";
import { z } from "zod";

// Connection details and secrets only. Every policy (who may keep playlists, quotas, quality, storage choice)
// lives in the database and is edited on the admin page, so the two can never disagree.

const secret = (name: string): string | undefined => {
  const direct = process.env[name]?.trim();

  if (direct) return direct;

  const file = process.env[`${name}_FILE`]?.trim();

  if (!file) return undefined;

  return readFileSync(file, "utf8").trim() || undefined;
};

const schema = z.object({
  port: z.coerce.number().int().positive().default(8095),
  basePath: z
    .string()
    .default("/server-copies")
    .transform((v) => `/${v.replace(/^\/+|\/+$/g, "")}`),
  databaseUrl: z.string().min(1),
  typetypeServerUrl: z.url(),
  downloaderUrl: z.url(),
  serviceUser: z.string().min(1),
  servicePassword: z.string().min(1),
  // Optional: without it, a random one is made on first start and kept in the database.
  mediaSecret: z
    .string()
    .min(32, "SERVER_COPIES_MEDIA_SECRET must be at least 32 characters")
    .optional(),
  dir: z.string().optional(),
  downloaderDataDir: z.string().optional(),
  // Copies of the Downloader's own STORAGE_MIN_FREE_* (it has no API for them), only to draw its limit.
  downloaderMinFreePercent: z.coerce.number().min(0).max(100).optional(),
  downloaderMinFreeBytes: z.coerce.number().int().nonnegative().optional(),
  webDir: z.string().default(new URL("../web", import.meta.url).pathname),
});

export type Config = z.infer<typeof schema>;

export const loadConfig = (): Config =>
  schema.parse({
    port: process.env.PORT,
    basePath: process.env.SERVER_COPIES_BASE_PATH,
    databaseUrl: secret("SERVER_COPIES_DATABASE_URL"),
    typetypeServerUrl: process.env.TYPETYPE_SERVER_URL,
    downloaderUrl: process.env.DOWNLOADER_SERVICE_URL,
    serviceUser: process.env.SERVER_COPIES_TYPETYPE_USER,
    servicePassword: secret("SERVER_COPIES_TYPETYPE_PASSWORD"),
    mediaSecret: secret("SERVER_COPIES_MEDIA_SECRET"),
    dir: process.env.SERVER_COPIES_DIR?.trim() || undefined,
    downloaderDataDir: process.env.DOWNLOADER_DATA_DIR?.trim() || undefined,
    downloaderMinFreePercent:
      process.env.DOWNLOADER_MIN_FREE_PERCENT?.trim() || undefined,
    downloaderMinFreeBytes:
      process.env.DOWNLOADER_MIN_FREE_BYTES?.trim() || undefined,
    webDir: process.env.SERVER_COPIES_WEB_DIR,
  });
