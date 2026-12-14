import type { Db } from "../db/index.js";
import type { DownloaderClient } from "../downloader.js";
import type { FolderStore } from "../storage/folder.js";
import type { TypeTypeClient } from "../typetype/client.js";

export type Deps = {
  db: Db;
  tt: TypeTypeClient;
  downloader: DownloaderClient;
  store: FolderStore | null;
  basePath: string;
};
