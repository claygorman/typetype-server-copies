import { useQuery } from "@tanstack/react-query";

import { api } from "../lib/api";
import { bytes, duration, quality } from "../lib/format";
import { setQuery } from "../lib/router";
import type { Page, VideoItem } from "../lib/types";
import { Badge, Empty, Pager, Segmented, Td, Th } from "./ui";

type Filter = "all" | "waiting" | "unavailable";

// TypeType's watch page takes a YouTube id as is, and any other video by its full URL.
const watchHref = (v: VideoItem) =>
  `/watch?v=${encodeURIComponent(/^[A-Za-z0-9_-]{11}$/.test(v.videoKey) ? v.videoKey : v.url)}`;

const statusOf = (v: VideoItem) => {
  if (v.status === "ready") return <Badge tone="good">On server</Badge>;

  if (v.status === "downloading") {
    return (
      <Badge>
        {v.progressPercent !== null
          ? `Saving · ${Math.round(v.progressPercent)}%`
          : "Saving"}
      </Badge>
    );
  }

  if (v.outOfSpace) return <Badge tone="bad">Waiting for space</Badge>;

  if (v.status === "unavailable" || v.status === "skipped") {
    return (
      <span title={v.lastError ?? undefined}>
        <Badge tone="warn">
          {v.lastError?.startsWith("Not supported")
            ? "Not supported"
            : "Unavailable"}
        </Badge>
      </span>
    );
  }

  if (v.status === "retrying")
    return (
      <span title={v.lastError ?? undefined}>
        <Badge>Will retry</Badge>
      </span>
    );

  return <Badge>Waiting</Badge>;
};

/** Videos of one kept playlist, 10 per page; the page and filter live in the URL so Back works. */
export const PlaylistVideos = ({
  playlistId,
  page,
  filter,
}: {
  playlistId: string;
  page: number;
  filter: Filter;
}) => {
  const { data, isPending } = useQuery({
    queryKey: ["videos", playlistId, page, filter],
    queryFn: () =>
      api<Page<VideoItem>>(
        `/playlists/${encodeURIComponent(playlistId)}/videos?page=${page}&filter=${filter}`,
      ),
    refetchInterval: 10_000,
  });

  return (
    <div className="border-line flex flex-col gap-3 border-t pt-4">
      <Segmented
        label="Show"
        value={filter}
        onChange={(f) =>
          setQuery({ filter: f === "all" ? null : f, vpage: null })
        }
        options={[
          { value: "all", label: "All" },
          { value: "waiting", label: "Waiting" },
          { value: "unavailable", label: "Unavailable" },
        ]}
      />

      {isPending ? (
        <Empty>Loading…</Empty>
      ) : !data || data.items.length === 0 ? (
        <Empty>Nothing here.</Empty>
      ) : (
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <Th className="w-10">#</Th>
              <Th>Video</Th>
              <Th>Copy</Th>
              <Th>Status</Th>
            </tr>
          </thead>

          <tbody>
            {data.items.map((v) => (
              <tr key={v.videoKey}>
                <Td className="text-soft">{v.position + 1}</Td>

                <Td>
                  <a
                    href={watchHref(v)}
                    className="text-fg hover:text-link no-underline"
                  >
                    {v.title || v.url}
                  </a>

                  <span className="text-soft ml-2 text-xs">
                    {duration(v.durationSeconds)}
                  </span>

                  {v.shared && (
                    <span
                      className="text-soft ml-2 text-xs"
                      title="Someone else keeps this video too. The file is stored once."
                    >
                      · shared
                    </span>
                  )}
                </Td>

                <Td className="text-muted whitespace-nowrap">
                  {v.status === "ready"
                    ? `${quality(v.height)} · ${bytes(v.sizeBytes)}`
                    : "—"}
                </Td>

                <Td>{statusOf(v)}</Td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {data && (
        <Pager
          page={data.page}
          pageSize={data.pageSize}
          total={data.total}
          noun="videos"
          onPage={(p) => setQuery({ vpage: p }, { replace: false })}
        />
      )}
    </div>
  );
};
