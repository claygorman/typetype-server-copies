import { useQuery } from "@tanstack/react-query";

import { DownloadsCard as AdminDownloads } from "../components/admin-downloads";
import { AdminOverrides } from "../components/admin-overrides";
import { AdminSettings } from "../components/admin-settings";
import {
  FolderCard,
  QuotasCard,
  StorageStats,
} from "../components/admin-storage";
import { api } from "../lib/api";
import { WarnBadge } from "../components/ui";
import { navigate } from "../lib/router";
import type { Settings, Storage } from "../lib/types";

export type AdminSection = "settings" | "storage";

const SECTIONS: { id: AdminSection; label: string }[] = [
  { id: "settings", label: "Settings" },
  { id: "storage", label: "Storage & downloads" },
];

/** True when something on the Storage page needs the admin: failed videos, or paused downloads. */
export const needsYou = (s: Storage | undefined): boolean =>
  Boolean(s && (s.attention > 0 || (s.paused && s.paused !== "disabled")));

export const needsYouTitle = (s: Storage | undefined): string =>
  s?.paused && s.paused !== "disabled"
    ? "Downloads are paused"
    : `${s?.attention ?? 0} ${s?.attention === 1 ? "video needs" : "videos need"} attention`;

export const Admin = ({ section }: { section: AdminSection }) => {
  const settings = useQuery({
    queryKey: ["admin", "settings"],
    queryFn: () => api<{ settings: Settings }>("/admin/settings"),
  });
  const storage = useQuery({
    queryKey: ["admin", "storage"],
    queryFn: () => api<Storage>("/admin/storage"),
    refetchInterval: 10_000,
  });

  return (
    <div className="flex flex-wrap items-start gap-8">
      <nav
        aria-label="Admin sections"
        className="flex flex-[0_0_200px] flex-col gap-1 text-sm"
      >
        {SECTIONS.map((s) => (
          <a
            key={s.id}
            href={`/server-copies/admin${s.id === "settings" ? "" : `/${s.id}`}`}
            onClick={(e) => {
              e.preventDefault();
              navigate(`/admin${s.id === "settings" ? "" : `/${s.id}`}`);
            }}
            aria-current={section === s.id ? "page" : undefined}
            className={`border-l-2 px-3 py-2 no-underline ${
              section === s.id
                ? "border-accent bg-raised text-fg"
                : "text-muted hover:text-fg border-transparent"
            }`}
          >
            {s.label}
            {s.id === "storage" && needsYou(storage.data) && (
              <WarnBadge title={needsYouTitle(storage.data)} />
            )}
          </a>
        ))}
      </nav>

      <div className="flex min-w-0 flex-[999_1_560px] flex-col gap-5">
        {section === "settings" && (
          <>
            <AdminSettings />

            {settings.data && (
              <AdminOverrides settings={settings.data.settings} />
            )}

            {storage.data && (
              <p className="text-soft m-0 text-xs">
                In use: {storage.data.files}{" "}
                {storage.data.files === 1 ? "video" : "videos"} in a folder on
                the server.{" "}
                <a
                  href="/server-copies/admin/storage"
                  onClick={(e) => {
                    e.preventDefault();
                    navigate("/admin/storage");
                  }}
                >
                  Storage and downloads →
                </a>
              </p>
            )}
          </>
        )}

        {section === "storage" && storage.data && (
          <>
            <StorageStats storage={storage.data} />

            <FolderCard storage={storage.data} />

            <AdminDownloads />

            <QuotasCard />
          </>
        )}
      </div>
    </div>
  );
};
