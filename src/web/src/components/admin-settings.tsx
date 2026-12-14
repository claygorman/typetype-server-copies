import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { api, put } from "../lib/api";
import { GB, gbInput } from "../lib/format";
import type { Settings } from "../lib/types";
import {
  Button,
  Card,
  CardTitle,
  Field,
  inputClass,
  Segmented,
  Switch,
} from "./ui";

const HEIGHTS = [
  { value: "", label: "No cap (follow each user's setting)" },
  { value: "720", label: "720p" },
  { value: "1080", label: "1080p" },
  { value: "1440", label: "1440p" },
  { value: "2160", label: "2160p (4K)" },
];

type Response = {
  settings: Settings;
  environment: { folder: string | null; folderVariable: string };
};

const gb = (b: number | null) => (b === null ? "" : gbInput(b));

export const AdminSettings = () => {
  const { data } = useQuery({
    queryKey: ["admin", "settings"],
    queryFn: () => api<Response>("/admin/settings"),
  });

  // Mounted once the settings are loaded, so the form starts from them.
  return data ? <SettingsForm data={data} /> : null;
};

const SettingsForm = ({ data }: { data: Response }) => {
  const client = useQueryClient();
  const [draft, setDraft] = useState<Settings>(data.settings);
  const [quotaGb, setQuotaGb] = useState(gb(data.settings.defaultQuotaBytes));

  const save = useMutation({
    mutationFn: (s: Settings) => put("/admin/settings", s),
    onSuccess: () => client.invalidateQueries(),
  });

  const set = <K extends keyof Settings>(k: K, v: Settings[K]) =>
    setDraft({ ...draft, [k]: v });

  const submit = (next: Settings = draft) => {
    const quota =
      quotaGb.trim() === "" ? null : Math.round(Number(quotaGb) * GB);

    save.mutate({
      ...next,
      defaultQuotaBytes: Number.isFinite(quota) ? quota : null,
    });
  };

  const changed =
    JSON.stringify({ ...draft, defaultQuotaBytes: null }) !==
      JSON.stringify({ ...data.settings, defaultQuotaBytes: null }) ||
    quotaGb !== gb(data.settings.defaultQuotaBytes);

  return (
    <Card>
      <CardTitle
        title="Server copies"
        hint="Let signed-in users keep playlists on the server. Videos are downloaded once and played from disk, so seeking is instant. Guests can't have playlists, so they never see this."
        action={
          <label className="text-muted flex items-center gap-2.5 text-[13px] whitespace-nowrap">
            <span>{draft.enabled ? "On" : "Off"}</span>

            <Switch
              on={draft.enabled}
              label="Allow server copies"
              onChange={(on) => {
                const next = { ...draft, enabled: on };

                setDraft(next);
                submit(next);
              }}
            />
          </label>
        }
      />

      <div
        className={`flex flex-col gap-5 ${draft.enabled ? "" : "opacity-50"}`}
      >
        <div className="flex flex-col gap-2">
          <span className="text-muted text-xs">
            Who can keep playlists on the server
          </span>

          <Segmented
            label="Who can keep playlists on the server"
            value={draft.whoCanKeep}
            onChange={(v) => set("whoCanKeep", v)}
            options={[
              { value: "everyone", label: "Everyone signed in" },
              { value: "allowlist", label: "Only people I allow" },
            ]}
          />

          <span className="text-soft text-xs">
            {draft.whoCanKeep === "everyone"
              ? "Anyone signed in can keep playlists. Block someone below if needed."
              : "Only the people you allow below can keep playlists."}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-x-6 gap-y-4 md:grid-cols-2">
          <Field
            label="Default space per user"
            htmlFor="quota"
            hint="Empty = no limit. Each user is charged the full size of what they keep."
          >
            <div className="flex items-center gap-2">
              <input
                id="quota"
                inputMode="decimal"
                value={quotaGb}
                onChange={(e) => setQuotaGb(e.target.value)}
                placeholder="no limit"
                className={`${inputClass} w-28`}
              />

              <span className="text-muted text-sm">GB</span>
            </div>
          </Field>

          <Field
            label="Default highest quality"
            htmlFor="cap"
            hint="Users get their own default quality up to this cap. 4K files are about 3x bigger."
          >
            <select
              id="cap"
              value={draft.defaultMaxHeight ?? ""}
              onChange={(e) =>
                set(
                  "defaultMaxHeight",
                  e.target.value ? Number(e.target.value) : null,
                )
              }
              className={inputClass}
            >
              {HEIGHTS.map((h) => (
                <option key={h.value} value={h.value}>
                  {h.label}
                </option>
              ))}
            </select>
          </Field>

          <Field
            label="Who can play a stored copy"
            htmlFor="share"
            hint="Files are stored once. This only decides who may stream them."
          >
            <select
              id="share"
              value={draft.whoCanPlay}
              onChange={(e) =>
                set("whoCanPlay", e.target.value as Settings["whoCanPlay"])
              }
              className={inputClass}
            >
              <option value="keepers">
                Only users who kept it (recommended)
              </option>
              <option value="anyone">Any signed-in user (home servers)</option>
            </select>
          </Field>

          <Field
            label="Downloads at a time"
            htmlFor="parallel"
            hint="Taken in turn across users, so one big playlist can't hog the queue."
          >
            <select
              id="parallel"
              value={draft.downloadsAtATime}
              onChange={(e) => set("downloadsAtATime", Number(e.target.value))}
              className={inputClass}
            >
              {[1, 2, 3, 4].map((n) => (
                <option key={n} value={n}>
                  {n}
                  {n === 1 ? " (recommended)" : ""}
                </option>
              ))}
            </select>
          </Field>

          <Field
            label="Pause all downloads when the disk is"
            htmlFor="full"
            hint="A guard for the whole disk, on top of every user's space."
          >
            <div className="flex items-center gap-2">
              <input
                id="full"
                type="number"
                min={10}
                max={99}
                value={draft.folderMaxUsedPercent}
                onChange={(e) =>
                  set("folderMaxUsedPercent", Number(e.target.value))
                }
                className={`${inputClass} w-20`}
              />

              <span className="text-muted text-sm">% full</span>
            </div>
          </Field>

          <Field
            label="Folder"
            hint={`Set by ${data.environment.folderVariable} in the service's environment.`}
          >
            <code className="border-line bg-page text-muted rounded-lg border px-2.5 py-2 text-[13px]">
              {data.environment.folder ?? "not set"}
            </code>
          </Field>
        </div>

        <div className="flex items-center gap-3">
          <Button
            kind="primary"
            onClick={() => submit()}
            disabled={!changed || save.isPending}
          >
            {save.isPending ? "Saving…" : "Save"}
          </Button>

          {save.isError && (
            <span className="text-bad text-xs">{save.error.message}</span>
          )}

          {save.isSuccess && !changed && (
            <span className="text-soft text-xs">Saved</span>
          )}
        </div>
      </div>
    </Card>
  );
};
