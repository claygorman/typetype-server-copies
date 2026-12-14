import type { Db } from "../db/index.js";
import type { DownloaderClient } from "../downloader.js";
import type { FolderStore } from "../storage/folder.js";
import type { TypeTypeClient } from "../typetype/client.js";

export type Deps = {
  db: Db;
  tt: TypeTypeClient;
  downloader: DownloaderClient;
  store: FolderStore | null;
  /** Optional read-only mount of the Downloader's data folder, only to show its free space. */
  downloaderDataDir?: string;
  downloaderMinFree?: { percent?: number; bytes?: number };
  basePath: string;
};
