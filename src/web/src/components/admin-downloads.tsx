import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api, post } from "../lib/api";
import { bytes, copyLine, eta, userName, when } from "../lib/format";
import { setQuery, useLocation } from "../lib/router";
import type { DownloadRow, Page, Storage } from "../lib/types";
import {
  Badge,
  Bar,
  Button,
  Card,
  CardTitle,
  Empty,
  Pager,
  Segmented,
  Td,
  Th,
} from "./ui";

type Tab = "active" | "attention" | "finished";

const Actions = ({ row, tab }: { row: DownloadRow; tab: Tab }) => {
  const client = useQueryClient();
  const act = useMutation({
    mutationFn: (action: string) =>
      post(`/admin/downloads/${encodeURIComponent(row.videoKey)}/${action}`),
    onSettled: () => client.invalidateQueries({ queryKey: ["admin"] }),
  });

  if (tab === "finished") return null;

  return (
    <div className="flex flex-wrap gap-1.5">
      {tab === "active" && row.status !== "downloading" && (
        <Button onClick={() => act.mutate("top")} disabled={act.isPending}>
          Move to top
        </Button>
      )}

      {tab === "active" && (
        <Button onClick={() => act.mutate("cancel")} disabled={act.isPending}>
          Cancel
        </Button>
      )}

      {tab === "attention" && (
        <>
          <Button onClick={() => act.mutate("retry")} disabled={act.isPending}>
            Retry
          </Button>

          {row.status !== "skipped" && (
            <Button onClick={() => act.mutate("skip")} disabled={act.isPending}>
              Skip
            </Button>
          )}
        </>
      )}
    </div>
  );
};

const progress = (r: DownloadRow, place: number) => {
  if (r.status === "downloading") {
    const pct = r.progressPercent ?? 0;
    const speed = r.speedBytesPerSecond
      ? `${bytes(r.speedBytesPerSecond)}/s`
      : null;

    return (
      <div className="flex min-w-40 flex-col gap-1.5">
        <span>
          {Math.round(pct)}%{speed ? ` · ${speed}` : ""}
        </span>

        <Bar percent={pct} />

        <span className="text-soft text-xs">
          {eta(r.etaSeconds) ?? "starting…"}
        </span>
      </div>
    );
  }

  if (r.status === "retrying") {
    return (
      <span className="text-muted" title={r.lastError ?? undefined}>
        Retrying {r.nextAttemptAt ? when(r.nextAttemptAt) : "soon"} · tried{" "}
        {r.attempts}×
      </span>
    );
  }

  return <span className="text-muted">Waiting · #{place}</span>;
};

export const DownloadsCard = () => {
  const { query } = useLocation();
  const tab = (query.get("tab") as Tab | null) ?? "active";
  const page = Number(query.get("dpage") ?? "1") || 1;

  const { data } = useQuery({
    queryKey: ["admin", "downloads", tab, page],
    queryFn: () =>
      api<Page<DownloadRow> & { paused: string | null }>(
        `/admin/downloads?tab=${tab}&page=${page}`,
      ),
    refetchInterval: tab === "active" ? 3_000 : 15_000,
  });

  const title = (r: DownloadRow) => (
    <>
      <a
        href={r.url}
        target="_blank"
        rel="noreferrer"
        className="text-fg hover:text-link no-underline"
      >
        {r.title || r.url}
      </a>

      {r.status !== "ready" && (r.sizeBytes || r.expectedBytes) && (
        <span className="text-soft ml-2 text-xs">
          {bytes(r.sizeBytes ?? r.expectedBytes)}
        </span>
      )}
    </>
  );

  // Same query (and cache) as the Storage page, so the count matches what the stats show.
  const attention =
    useQuery({
      queryKey: ["admin", "storage"],
      queryFn: () => api<Storage>("/admin/storage"),
    }).data?.attention ?? 0;

  return (
    <Card>
      <CardTitle
        title="Downloads"
        action={
          <Segmented
            label="Downloads"
            value={tab}
            onChange={(t) =>
              setQuery({ tab: t === "active" ? null : t, dpage: null })
            }
            options={[
              { value: "active", label: "In progress" },
              {
                value: "attention",
                label: "Needs attention",
                badge: attention,
                badgeTitle: `${attention} ${attention === 1 ? "video needs" : "videos need"} Retry or Skip`,
              },
              { value: "finished", label: "Finished" },
            ]}
          />
        }
      />

      {!data || data.items.length === 0 ? (
        <Empty>
          {tab === "active"
            ? "Nothing to download right now."
            : tab === "attention"
              ? "Nothing needs attention."
              : "Nothing finished yet."}
        </Empty>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <Th>Video</Th>
                <Th>User · playlist</Th>
                <Th>
                  {tab === "attention"
                    ? "Problem"
                    : tab === "finished"
                      ? "Copy"
                      : "Progress"}
                </Th>
                {tab === "finished" ? <Th>Finished</Th> : <Th />}
              </tr>
            </thead>

            <tbody>
              {data.items.map((r, i) => (
                <tr key={r.videoKey}>
                  <Td className="max-w-md">{title(r)}</Td>

                  <Td className="text-muted">
                    {userName(r.userName, r.userId)}
                    {r.playlist ? ` · ${r.playlist}` : ""}
                  </Td>

                  <Td>
                    {tab === "active" &&
                      progress(
                        r,
                        // Place in line among the waiting videos; running downloads are not in line.
                        (data.page - 1) * data.pageSize +
                          data.items
                            .slice(0, i + 1)
                            .filter((x) => x.status !== "downloading").length,
                      )}

                    {tab === "attention" && (
                      <div className="flex flex-col gap-1">
                        <span>{r.lastError ?? "Unavailable"}</span>

                        <span className="text-soft text-xs">
                          {r.status === "skipped"
                            ? "Skipped by an admin"
                            : `Tried ${r.attempts}× · gave up`}
                        </span>
                      </div>
                    )}

                    {tab === "finished" && (
                      <span className="text-muted">{copyLine(r)}</span>
                    )}
                  </Td>

                  <Td
                    className={
                      tab === "finished" ? "text-muted whitespace-nowrap" : ""
                    }
                  >
                    {tab === "finished" ? (
                      when(r.readyAt)
                    ) : (
                      <Actions row={r} tab={tab} />
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {data && (
        <Pager
          page={data.page}
          pageSize={data.pageSize}
          total={data.total}
          noun={tab === "active" ? "waiting" : "videos"}
          onPage={(p) => setQuery({ dpage: p }, { replace: false })}
        />
      )}

      {tab === "active" && (
        <p className="text-soft m-0 text-xs">
          People take turns: one video from each person in order, so one long
          playlist can't block everyone else.
          {data?.paused && (
            <>
              {" "}
              <Badge tone="warn">Paused</Badge>
            </>
          )}
        </p>
      )}
    </Card>
  );
};
