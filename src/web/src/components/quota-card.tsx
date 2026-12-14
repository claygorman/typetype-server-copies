import type { Me } from "../lib/types";
import { bytes, quality, quota } from "../lib/format";
import { Bar, Card, CardTitle } from "./ui";

export const QuotaCard = ({
  me,
  waiting,
}: {
  me: Me;
  waiting: { videos: number; playlists: number };
}) => {
  const full = me.quotaBytes !== null && me.usedBytes >= me.quotaBytes;
  const percent = me.quotaBytes ? (me.usedBytes / me.quotaBytes) * 100 : 0;

  return (
    <Card>
      <CardTitle
        title="Server copies"
        hint="Playlists you keep on the server play from disk, so seeking is instant."
      />

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <span className="text-muted text-xs">
            Your space{full ? " · full" : ""}
          </span>

          <span className="text-lg font-semibold">
            {bytes(me.usedBytes)}{" "}
            <span className="text-muted text-sm font-normal">
              of {quota(me.quotaBytes)}
            </span>
          </span>

          {me.quotaBytes !== null && (
            <Bar
              percent={percent}
              tone={full ? "bad" : percent > 85 ? "warn" : "accent"}
            />
          )}

          <span className="text-soft text-xs">
            {me.quotaSetForYou
              ? "Set for you by the admin"
              : "Default space for everyone"}
          </span>
        </div>

        <div className="flex flex-col gap-2">
          <span className="text-muted text-xs">Highest quality kept</span>

          <span className="text-lg font-semibold">
            {me.maxHeight ? quality(me.maxHeight) : "No cap"}
          </span>

          <span className="text-soft text-xs">
            {me.maxHeightSetForYou
              ? "Set for you by the admin"
              : "The server's default"}
          </span>
        </div>
      </div>

      {full && waiting.videos > 0 && (
        <div className="border-bad/30 bg-bad/5 rounded-lg border px-4 py-3 text-[13px] leading-normal">
          <strong className="text-bad">Your server space is full.</strong>{" "}
          <span className="text-muted">
            {waiting.videos} {waiting.videos === 1 ? "video" : "videos"} in{" "}
            {waiting.playlists}{" "}
            {waiting.playlists === 1 ? "playlist" : "playlists"} are waiting.
            They download on their own once space frees up: turn off a playlist
            you've finished with, or ask your admin for more room. Until then
            they play from YouTube as usual.
          </span>
        </div>
      )}

      {me.paused && (
        <div className="border-warn/30 bg-warn/5 text-muted rounded-lg border px-4 py-3 text-[13px]">
          <strong className="text-warn">
            Saving is paused on this server for now.
          </strong>{" "}
          Your admin has been told. Videos play from YouTube as usual meanwhile.
        </div>
      )}
    </Card>
  );
};
