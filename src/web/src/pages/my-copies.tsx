import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";

import { PlaylistRow } from "../components/playlist-row";
import { QuotaCard } from "../components/quota-card";
import { Card, CardTitle, Empty, Pager, Segmented } from "../components/ui";
import { api } from "../lib/api";
import { setQuery, useLocation } from "../lib/router";
import type { Me, PlaylistItem } from "../lib/types";

const PER_PAGE = 10;

type Sort = "attention" | "name" | "recent";

const attention = (p: PlaylistItem) =>
  p.kept
    ? p.outOfSpace * 1000 + p.unavailable * 10 + p.waiting + p.downloading
    : -1;

const sorters: Record<Sort, (a: PlaylistItem, b: PlaylistItem) => number> = {
  attention: (a, b) =>
    attention(b) - attention(a) ||
    Number(b.kept) - Number(a.kept) ||
    a.name.localeCompare(b.name),
  name: (a, b) => a.name.localeCompare(b.name),
  recent: (a, b) =>
    (b.keptAt ?? "").localeCompare(a.keptAt ?? "") ||
    a.name.localeCompare(b.name),
};

/** Your playlists with a Keep on server switch each; one open at a time, kept in the URL. */
export const MyCopies = ({ me, focus }: { me: Me; focus?: string }) => {
  const { query } = useLocation();
  const sort = (query.get("sort") as Sort | null) ?? "attention";
  const page = Number(query.get("page") ?? "1") || 1;
  const open = query.get("open") ?? focus ?? null;
  const filter =
    (query.get("filter") as "waiting" | "unavailable" | null) ?? "all";
  const videoPage = Number(query.get("vpage") ?? "1") || 1;

  const { data, isPending } = useQuery({
    queryKey: ["playlists"],
    queryFn: () => api<{ items: PlaylistItem[] }>("/playlists"),
    refetchInterval: 15_000,
  });

  const sorted = useMemo(
    () => [...(data?.items ?? [])].sort(sorters[sort]),
    [data, sort],
  );

  // Coming from a playlist's button: show the page that holds it.
  const focusPage = focus
    ? Math.floor(sorted.findIndex((p) => p.id === focus) / PER_PAGE) + 1
    : 0;
  const shownPage = query.get("page") ? page : focusPage > 0 ? focusPage : page;
  const shown = sorted.slice((shownPage - 1) * PER_PAGE, shownPage * PER_PAGE);

  useEffect(() => {
    if (focus)
      document
        .getElementById(`playlist-${focus}`)
        ?.scrollIntoView({ block: "center" });
  }, [focus, data]);

  const kept = sorted.filter((p) => p.kept);
  const waitingVideos = kept.reduce((n, p) => n + p.outOfSpace, 0);
  const waitingPlaylists = kept.filter((p) => p.outOfSpace > 0).length;

  return (
    <div className="flex flex-col gap-5">
      <QuotaCard
        me={me}
        waiting={{ videos: waitingVideos, playlists: waitingPlaylists }}
      />

      {!me.canKeep && (
        <Card>
          <p className="text-muted m-0 text-[13px]">
            {me.reason === "disabled"
              ? "Server copies are turned off on this server."
              : "Your admin hasn't allowed you to keep playlists on the server. Copies you already have still play."}
          </p>
        </Card>
      )}

      <Card>
        <CardTitle
          title={`Your playlists (${kept.length} kept)`}
          action={
            <Segmented
              label="Sort"
              value={sort}
              onChange={(s) =>
                setQuery({ sort: s === "attention" ? null : s, page: null })
              }
              options={[
                { value: "attention", label: "Needs attention first" },
                { value: "name", label: "Name" },
                { value: "recent", label: "Recently kept" },
              ]}
            />
          }
        />

        {isPending ? (
          <Empty>Loading…</Empty>
        ) : sorted.length === 0 ? (
          <Empty>
            You have no playlists yet. Make one in TypeType, then come back here
            to keep it.
          </Empty>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {shown.map((p) => (
              <div key={p.id} id={`playlist-${p.id}`}>
                <PlaylistRow
                  playlist={p}
                  me={me}
                  open={open === p.id}
                  videoPage={videoPage}
                  filter={filter}
                />
              </div>
            ))}
          </ul>
        )}

        <Pager
          page={shownPage}
          pageSize={PER_PAGE}
          total={sorted.length}
          noun="playlists"
          onPage={(p) => setQuery({ page: p }, { replace: false })}
        />

        <p className="text-soft m-0 text-xs">
          A video in two of your kept playlists counts once against your space.
          New videos you add to a kept playlist are picked up on their own.
        </p>
      </Card>
    </div>
  );
};
