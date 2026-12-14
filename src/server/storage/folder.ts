import { createWriteStream } from "node:fs";
import { mkdir, rename, rm, stat, statfs } from "node:fs/promises";
import { join } from "node:path";
import type { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const SAFE_NAME = /^[A-Za-z0-9_-]{11,64}\.[a-z0-9]{2,5}$/;

/** Copies stored as files in one folder (SERVER_COPIES_DIR), named <videoKey>.<container>. */
export const createFolderStore = (dir: string) => {
  const pathOf = (fileName: string): string => {
    if (!SAFE_NAME.test(fileName))
      throw new Error(`unsafe file name ${fileName}`);

    return join(dir, fileName);
  };

  return {
    dir,
    pathOf,
    /** Writes to a temporary name first, so a half-written file is never served. */
    write: async (fileName: string, input: Readable): Promise<number> => {
      await mkdir(dir, { recursive: true });
      const final = pathOf(fileName);
      const partial = `${final}.part`;

      try {
        await pipeline(input, createWriteStream(partial));
        await rename(partial, final);
      } catch (error) {
        await rm(partial, { force: true });
        throw error;
      }

      return (await stat(final)).size;
    },
    size: async (fileName: string): Promise<number | null> => {
      try {
        return (await stat(pathOf(fileName))).size;
      } catch {
        return null;
      }
    },
    remove: async (fileName: string): Promise<void> => {
      await rm(pathOf(fileName), { force: true });
    },
    /** Space on the disk that holds the folder. */
    disk: async (): Promise<{
      totalBytes: number;
      freeBytes: number;
      usedPercent: number;
    }> => {
      await mkdir(dir, { recursive: true });
      const s = await statfs(dir);
      const totalBytes = s.blocks * s.bsize;
      const freeBytes = s.bavail * s.bsize;

      return {
        totalBytes,
        freeBytes,
        usedPercent:
          totalBytes > 0 ? ((totalBytes - freeBytes) / totalBytes) * 100 : 0,
      };
    },
  };
};

export type FolderStore = ReturnType<typeof createFolderStore>;

/** Free space of any folder, read-only (no mkdir). Null when it can't be read. */
export const diskOf = async (
  dir: string,
): Promise<{
  totalBytes: number;
  freeBytes: number;
  usedPercent: number;
} | null> => {
  try {
    const s = await statfs(dir);
    const totalBytes = s.blocks * s.bsize;
    const freeBytes = s.bavail * s.bsize;

    return {
      totalBytes,
      freeBytes,
      usedPercent:
        totalBytes > 0 ? ((totalBytes - freeBytes) / totalBytes) * 100 : 0,
    };
  } catch {
    return null;
  }
};
