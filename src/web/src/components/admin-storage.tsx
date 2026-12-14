import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { api } from "../lib/api";
import { bytes, quality, quota, userName } from "../lib/format";
import type { Page, QuotaRow, Storage } from "../lib/types";
import {
  Badge,
  Bar,
  Card,
  CardTitle,
  Empty,
  limitTone,
  Pager,
  Td,
  Th,
} from "./ui";

const PAUSED: Record<NonNullable<Storage["paused"]>, string> = {
  disabled: "Server copies are turned off, so nothing downloads.",
  disk_full: "Downloads are paused: the disk is past the limit you set.",
  no_folder: "Downloads are paused: the folder can't be written to.",
  downloader_full:
    "Downloads are paused: TypeType's Downloader is low on space on its own disk (not this folder). It tries again every 10 minutes.",
};

const Stat = ({
  label,
  value,
  sub,
}: {
  label: string;
  value: string;
  sub?: string;
}) => (
  <div className="border-line bg-card flex flex-col gap-1 rounded-xl border px-5 py-4">
    <span className="text-muted text-xs">{label}</span>

    <span className="text-2xl font-semibold">{value}</span>

    {sub && <span className="text-soft text-xs">{sub}</span>}
  </div>
);

export const StorageStats = ({ storage }: { storage: Storage }) => (
  <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
    <Stat label="Files on disk" value={storage.files.toLocaleString()} />

    <Stat label="Space on disk" value={bytes(storage.diskBytes)} />

    <Stat
      label="Saved by storing once"
      value={bytes(storage.savedBytes)}
      sub="Videos several people keep"
    />

    <Stat
      label="Downloading"
      value={String(storage.downloading)}
      sub={`${storage.waiting.toLocaleString()} waiting${storage.paused ? " · paused" : ""}`}
    />
  </div>
);

export const FolderCard = ({ storage }: { storage: Storage }) => {
  const f = storage.folder;

  return (
    <Card>
      <CardTitle title="Where copies are stored" />

      {storage.paused && (
        <div className="border-warn/30 bg-warn/5 text-warn rounded-lg border px-4 py-3 text-[13px]">
          {PAUSED[storage.paused]}
        </div>
      )}

      {f ? (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2 text-[13px]">
            <code className="text-fg">{f.path}</code>

            <span className="text-muted">
              {bytes(f.totalBytes - f.freeBytes)} used of {bytes(f.totalBytes)}{" "}
              · {Math.round(f.usedPercent)}%
            </span>
          </div>

          <Bar
            percent={f.usedPercent}
            tone={limitTone(f.usedPercent, f.limitPercent)}
            marker={f.limitPercent}
            markerTitle={
              f.limitPercent == null
                ? undefined
                : `Downloads pause at ${Math.round(f.limitPercent)}% used`
            }
          />

          <span className="text-soft text-xs">
            Copies use {bytes(storage.diskBytes)} of it; the rest is other files
            on the same disk. Set by {f.variable} in the service's environment.
          </span>
        </div>
      ) : (
        <p className="text-muted m-0 text-[13px]">
          No folder is set. Set SERVER_COPIES_DIR and restart the service.
        </p>
      )}

      {storage.downloader && <DownloaderDisk disk={storage.downloader} />}
    </Card>
  );
};

export const QuotasCard = () => {
  const [page, setPage] = useState(1);
  const { data } = useQuery({
    queryKey: ["admin", "quotas", page],
    queryFn: () => api<Page<QuotaRow>>(`/admin/quotas?page=${page}`),
  });

  return (
    <Card>
      <CardTitle
        title="Space by person"
        hint="Each person is charged the full size of what they keep, even when the file is shared with someone else, so nobody's space depends on other people. The disk holds one copy."
      />

      {!data || data.items.length === 0 ? (
        <Empty>Nobody keeps anything yet.</Empty>
      ) : (
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <Th>User</Th>
              <Th>Space used</Th>
              <Th>Highest quality</Th>
              <Th />
            </tr>
          </thead>

          <tbody>
            {data.items.map((u) => {
              const percent = u.quotaBytes
                ? (u.usedBytes / u.quotaBytes) * 100
                : 0;

              return (
                <tr key={u.id}>
                  <Td>{userName(u.name, u.id)}</Td>

                  <Td>
                    <div className="flex max-w-xs flex-col gap-1.5">
                      <span>
                        {bytes(u.usedBytes)}{" "}
                        <span className="text-soft">
                          of {quota(u.quotaBytes)}
                        </span>
                      </span>

                      {u.quotaBytes !== null && (
                        <Bar
                          percent={percent}
                          tone={
                            percent >= 100
                              ? "bad"
                              : percent > 85
                                ? "warn"
                                : "accent"
                          }
                        />
                      )}
                    </div>
                  </Td>

                  <Td className="text-muted">
                    {u.maxHeight ? quality(u.maxHeight) : "No cap"}
                  </Td>

                  <Td>
                    {!u.canKeep && <Badge tone="warn">Blocked</Badge>}{" "}
                    {u.override && <Badge>Own settings</Badge>}
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      {data && (
        <Pager
          page={data.page}
          pageSize={data.pageSize}
          total={data.total}
          noun="people"
          onPage={setPage}
        />
      )}
    </Card>
  );
};

/** TypeType's Downloader writes each video here first; when it runs low, the Downloader refuses jobs. */
const DownloaderDisk = ({
  disk,
}: {
  disk: NonNullable<Storage["downloader"]>;
}) => (
  <div className="border-line mt-2 flex flex-col gap-2 border-t pt-4">
    <div className="flex flex-wrap items-baseline justify-between gap-2 text-[13px]">
      <span className="text-fg">
        TypeType Downloader's disk (temporary files)
      </span>

      <span className="text-muted">
        {bytes(disk.freeBytes)} free of {bytes(disk.totalBytes)} ·{" "}
        {Math.round(disk.usedPercent)}%
      </span>
    </div>

    <Bar
      percent={disk.usedPercent}
      tone={limitTone(disk.usedPercent, disk.limitPercent)}
      marker={disk.limitPercent}
      markerTitle={
        disk.limitPercent == null
          ? undefined
          : `The Downloader refuses downloads past ${Math.round(disk.limitPercent)}% used`
      }
    />

    <span className="text-soft text-xs">
      Each video is downloaded here first, then copied to the folder above. When
      this disk runs low, the Downloader refuses new downloads
      {disk.limitPercent != null &&
        ` (past ${Math.round(disk.limitPercent)}% used, the yellow line)`}
      . Read from {disk.path} ({disk.variable}).
    </span>
  </div>
);
