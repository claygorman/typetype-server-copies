import type { PlaylistItem } from "../lib/types";
import { Badge } from "./ui";

/** The Keep on server states from the playlist button design, as one short label. */
export const keepStatus = (
  p: PlaylistItem,
  paused: boolean,
): { label: string; tone: "plain" | "good" | "warn" | "bad"; hint: string } => {
  const total = Math.max(
    p.videoCount,
    p.ready + p.downloading + p.waiting + p.unavailable,
  );
  const pending = p.downloading + p.waiting;
  const count = `${p.ready}/${total}`;
  const unavailable = p.unavailable ? ` · ${p.unavailable} unavailable` : "";

  if (!p.kept)
    return {
      label: "Not kept",
      tone: "plain",
      hint: "Plays from YouTube as usual.",
    };

  if (p.outOfSpace > 0) {
    return {
      label: `${count} · out of space`,
      tone: "bad",
      hint: `${p.outOfSpace} videos are waiting for space. They'll download on their own once space frees up.`,
    };
  }

  if (pending > 0 && paused) {
    return {
      label: `${count} · paused`,
      tone: "warn",
      hint: "Saving is paused on this server for now.",
    };
  }

  if (pending > 0)
    return {
      label: `${count} on server${unavailable}`,
      tone: "plain",
      hint: `Saving to server · ${p.ready} of ${total}`,
    };

  if (p.unavailable > 0) {
    return {
      label: `${count} on server${unavailable}`,
      tone: "warn",
      hint: "Some videos can't be saved (private, removed, age-locked or not supported). They play from YouTube if they still can.",
    };
  }

  return {
    label: "Kept on server",
    tone: "good",
    hint: "Every video is on the server.",
  };
};

export const KeepStatus = ({
  playlist,
  paused,
}: {
  playlist: PlaylistItem;
  paused: boolean;
}) => {
  const s = keepStatus(playlist, paused);

  return (
    <span title={s.hint}>
      <Badge tone={s.tone}>{s.label}</Badge>
    </span>
  );
};
