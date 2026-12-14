import { existsSync } from "node:fs";

import fastifyStatic from "@fastify/static";
import Fastify from "fastify";

import { createAuth, createMediaSigner } from "./auth.js";
import { loadConfig } from "./config.js";
import {
  ensureDatabase,
  generatedSecret,
  openDb,
  runMigrations,
} from "./db/index.js";
import { createDownloaderClient } from "./downloader.js";
import { createQueue } from "./queue.js";
import { startBackgroundResync } from "./resync.js";
import { adminRoutes } from "./routes/admin.js";
import { mediaRoutes } from "./routes/media.js";
import { userRoutes } from "./routes/user.js";
import { createFolderStore } from "./storage/folder.js";
import {
  createServiceSession,
  createTypeTypeClient,
} from "./typetype/client.js";

const config = loadConfig();

const app = Fastify({
  logger: {
    level: process.env.LOG_LEVEL ?? "info",
    // Never log tokens or signed links.
    redact: ["req.headers.authorization", "req.headers.cookie"],
    serializers: {
      req: (req) => ({ method: req.method, url: req.url.split("?")[0] }),
    },
  },
  trustProxy: true,
});

await ensureDatabase(config.databaseUrl);

const { db, close } = openDb(config.databaseUrl);

await runMigrations(db);

const tt = createTypeTypeClient(config.typetypeServerUrl);
const session = createServiceSession(
  tt,
  config.serviceUser,
  config.servicePassword,
);
const downloader = createDownloaderClient(config.downloaderUrl);
const store = config.dir ? createFolderStore(config.dir) : null;

const auth = createAuth(tt);
const signer = createMediaSigner(
  config.mediaSecret ?? (await generatedSecret(db, "media")),
);

const queue = createQueue({
  db,
  tt,
  serviceToken: session.token,
  downloader,
  store,
  log: app.log,
});

const deps = {
  db,
  tt,
  downloader,
  store,
  basePath: config.basePath,
  downloaderDataDir: config.downloaderDataDir,
  downloaderMinFree: {
    percent: config.downloaderMinFreePercent,
    bytes: config.downloaderMinFreeBytes,
  },
};

await app.register(
  async (scoped) => {
    // The pages and the media route both use sendFile; one registration serves the built pages.
    await scoped.register(fastifyStatic, {
      root: existsSync(config.webDir) ? config.webDir : process.cwd(),
      serve: false,
    });

    await scoped.register(userRoutes, { ...deps, auth, signer, queue });
    await scoped.register(adminRoutes, { ...deps, auth, queue });
    await scoped.register(mediaRoutes, { ...deps, signer });

    scoped.get("/health", { logLevel: "warn" }, async () => ({ status: "ok" }));

    // Single-page app: every other GET under the base path gets the page, assets get their file.
    scoped.get("/*", async (req, reply) => {
      const path = (req.params as { "*": string })["*"];

      if (
        path.startsWith("assets/") &&
        existsSync(`${config.webDir}/${path}`)
      ) {
        return reply.sendFile(path, config.webDir);
      }

      return reply.sendFile("index.html", config.webDir);
    });
  },
  { prefix: config.basePath },
);

// Health checks run every 30 s; logging each one would bury everything else.
app.get("/health", { logLevel: "warn" }, async () => ({ status: "ok" }));

await queue.start();

const resync = startBackgroundResync({ db, tt, auth, log: app.log });

const shutdown = async () => {
  queue.stop();
  resync.stop();
  await app.close();
  await close();
  process.exit(0);
};

process.on("SIGTERM", () => void shutdown());
process.on("SIGINT", () => void shutdown());

await app.listen({ host: "0.0.0.0", port: config.port });
