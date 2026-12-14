import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { put } from "../lib/api";
import { setQuery } from "../lib/router";
import type { Me, PlaylistItem } from "../lib/types";
import { KeepStatus } from "./keep-status";
import { PlaylistVideos } from "./playlist-videos";
import { Button, Switch } from "./ui";

type Props = {
  playlist: PlaylistItem;
  me: Me;
  open: boolean;
  videoPage: number;
  filter: "all" | "waiting" | "unavailable";
};

export const PlaylistRow = ({
  playlist,
  me,
  open,
  videoPage,
  filter,
}: Props) => {
  const client = useQueryClient();
  const [confirmFull, setConfirmFull] = useState(false);
  const full = me.quotaBytes !== null && me.usedBytes >= me.quotaBytes;

  const keep = useMutation({
    mutationFn: (on: boolean) =>
      put(`/playlists/${encodeURIComponent(playlist.id)}/keep`, { keep: on }),
    onSettled: () => client.invalidateQueries(),
  });

  const toggle = (on: boolean) => {
    // Already full: it still turns on, but says so first.
    if (on && full && !confirmFull) {
      setConfirmFull(true);

      return;
    }

    setConfirmFull(false);
    keep.mutate(on);
  };

  return (
    <li
      className={`flex flex-col gap-3 rounded-xl border px-5 py-4 ${open ? "bg-raised border-[#33333a]" : "border-line"}`}
    >
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() =>
            setQuery(
              { open: open ? null : playlist.id, vpage: null, filter: null },
              { replace: false },
            )
          }
          className="text-fg min-w-0 flex-1 cursor-pointer border-0 bg-transparent p-0 text-left"
          aria-expanded={open}
        >
          <span className="block truncate text-sm font-medium">
            {playlist.name}
          </span>

          <span className="text-soft text-xs">
            {playlist.videoCount}{" "}
            {playlist.videoCount === 1 ? "video" : "videos"}
          </span>
        </button>

        <KeepStatus playlist={playlist} paused={me.paused} />

        <a
          href={`/playlists/${encodeURIComponent(playlist.id)}`}
          className="text-link text-xs no-underline"
        >
          Open playlist
        </a>

        <Switch
          on={playlist.kept}
          label={`Keep ${playlist.name} on server`}
          disabled={keep.isPending || (!playlist.kept && !me.canKeep)}
          onChange={toggle}
        />
      </div>

      {confirmFull && (
        <div className="border-bad/30 bg-bad/5 text-muted flex flex-wrap items-center gap-3 rounded-lg border px-4 py-3 text-[13px]">
          <span className="flex-1">
            Your server space is full. Videos will wait until space frees up.
          </span>

          <Button kind="primary" onClick={() => toggle(true)}>
            Keep anyway
          </Button>

          <Button onClick={() => setConfirmFull(false)}>Cancel</Button>
        </div>
      )}

      {keep.isError && (
        <span className="text-bad text-xs">{keep.error.message}</span>
      )}

      {open && playlist.kept && (
        <PlaylistVideos
          playlistId={playlist.id}
          page={videoPage}
          filter={filter}
        />
      )}

      {open && !playlist.kept && (
        <p className="border-line text-soft m-0 border-t pt-3 text-[13px]">
          Turn on Keep on server to download this playlist's videos to the
          server.
        </p>
      )}
    </li>
  );
};
