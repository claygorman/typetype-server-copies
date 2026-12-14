import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { api, del, put } from "../lib/api";
import { bytes, GB, gbInput, userName } from "../lib/format";
import type { OverrideRow, Page, Settings, UserHit } from "../lib/types";
import {
  Button,
  Card,
  CardTitle,
  Empty,
  inputClass,
  Pager,
  Td,
  Th,
} from "./ui";

type Body = Omit<OverrideRow, "id" | "usedBytes">;

const blank = (name: string | null): Body => ({
  name,
  access: null,
  quotaOverride: false,
  quotaBytes: null,
  maxHeightOverride: false,
  maxHeight: null,
});

const UserSearch = ({
  onPick,
  listed,
}: {
  onPick: (u: UserHit) => void;
  listed: Set<string>;
}) => {
  const [q, setQ] = useState("");
  const { data } = useQuery({
    queryKey: ["admin", "search", q],
    queryFn: () =>
      api<{ items: UserHit[] }>(
        `/admin/users/search?q=${encodeURIComponent(q)}`,
      ),
    enabled: q.trim().length >= 2,
  });

  return (
    <div className="relative w-full max-w-xs">
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Add a person: search by name"
        aria-label="Search users"
        className={`${inputClass} w-full`}
      />

      {q.trim().length >= 2 && data && (
        <ul className="border-line bg-raised absolute z-10 m-0 mt-1 w-full list-none rounded-lg border p-1 shadow-xl">
          {data.items.length === 0 && (
            <li className="text-soft px-3 py-2 text-xs">Nobody found</li>
          )}

          {data.items.map((u) => (
            <li key={u.id}>
              <button
                type="button"
                disabled={listed.has(u.id)}
                onClick={() => {
                  onPick(u);
                  setQ("");
                }}
                className="text-fg hover:bg-field disabled:text-soft flex w-full cursor-pointer items-center justify-between rounded-md border-0 bg-transparent px-3 py-2 text-left text-[13px] disabled:cursor-default"
              >
                {u.name}

                {listed.has(u.id) && (
                  <span className="text-xs">already listed</span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

const Row = ({ row, settings }: { row: OverrideRow; settings: Settings }) => {
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: ["admin"] });
  const save = useMutation({
    mutationFn: (b: Body) =>
      put(`/admin/users/${encodeURIComponent(row.id)}`, b),
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: () =>
      del(`/admin/users/${encodeURIComponent(row.id)}/override`),
    onSuccess: refresh,
  });
  const body: Body = { ...row };
  const allowedByDefault = settings.whoCanKeep === "everyone";

  const quotaValue = row.quotaOverride
    ? row.quotaBytes === null
      ? "none"
      : "custom"
    : "default";

  return (
    <tr>
      <Td>{userName(row.name, row.id)}</Td>

      <Td>
        <select
          aria-label="Can keep playlists"
          value={row.access ?? (allowedByDefault ? "allowed" : "blocked")}
          onChange={(e) =>
            save.mutate({
              ...body,
              access: e.target.value as "allowed" | "blocked",
            })
          }
          className={inputClass}
        >
          <option value="allowed">Allowed</option>
          <option value="blocked">Blocked</option>
        </select>
      </Td>

      <Td>
        <div className="flex items-center gap-1.5">
          <select
            aria-label="Space"
            value={quotaValue}
            onChange={(e) => {
              const v = e.target.value;

              save.mutate({
                ...body,
                quotaOverride: v !== "default",
                quotaBytes:
                  v === "custom"
                    ? (row.quotaBytes ?? settings.defaultQuotaBytes ?? 100 * GB)
                    : null,
              });
            }}
            className={inputClass}
          >
            <option value="default">
              Default (
              {settings.defaultQuotaBytes === null
                ? "no limit"
                : bytes(settings.defaultQuotaBytes)}
              )
            </option>
            <option value="none">No limit</option>
            <option value="custom">Custom…</option>
          </select>

          {quotaValue === "custom" && (
            <input
              aria-label="Custom space in GB"
              defaultValue={gbInput(row.quotaBytes ?? 0)}
              onBlur={(e) =>
                save.mutate({
                  ...body,
                  quotaBytes: Math.round(Number(e.target.value) * GB),
                })
              }
              className={`${inputClass} w-20`}
            />
          )}
        </div>
      </Td>

      <Td>
        <select
          aria-label="Highest quality"
          value={
            row.maxHeightOverride ? String(row.maxHeight ?? "none") : "default"
          }
          onChange={(e) => {
            const v = e.target.value;

            save.mutate({
              ...body,
              maxHeightOverride: v !== "default",
              maxHeight: v === "default" || v === "none" ? null : Number(v),
            });
          }}
          className={inputClass}
        >
          <option value="default">
            Default (
            {settings.defaultMaxHeight
              ? `${settings.defaultMaxHeight}p`
              : "no cap"}
            )
          </option>
          <option value="none">No cap</option>
          {[720, 1080, 1440, 2160].map((h) => (
            <option key={h} value={h}>
              {h}p
            </option>
          ))}
        </select>
      </Td>

      <Td className="text-muted">{bytes(row.usedBytes)}</Td>

      <Td>
        <Button
          kind="danger"
          onClick={() => remove.mutate()}
          disabled={remove.isPending}
        >
          Remove
        </Button>
      </Td>
    </tr>
  );
};

export const AdminOverrides = ({ settings }: { settings: Settings }) => {
  const client = useQueryClient();
  const [page, setPage] = useState(1);
  const { data } = useQuery({
    queryKey: ["admin", "overrides", page],
    queryFn: () => api<Page<OverrideRow>>(`/admin/overrides?page=${page}`),
  });

  const add = useMutation({
    mutationFn: (u: UserHit) =>
      put(`/admin/users/${encodeURIComponent(u.id)}`, {
        ...blank(u.name),
        access: settings.whoCanKeep === "allowlist" ? "allowed" : "blocked",
      }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["admin"] }),
  });

  const listed = new Set(data?.items.map((r) => r.id));

  return (
    <Card>
      <CardTitle
        title={
          settings.whoCanKeep === "allowlist"
            ? "People allowed, and their limits"
            : "People with their own settings"
        }
        hint="Anyone not listed follows the defaults above."
        action={<UserSearch listed={listed} onPick={(u) => add.mutate(u)} />}
      />

      {!data || data.items.length === 0 ? (
        <Empty>Nobody has their own settings yet.</Empty>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <Th>User</Th>
                <Th>Can keep playlists</Th>
                <Th>Space</Th>
                <Th>Highest quality</Th>
                <Th>Used</Th>
                <Th />
              </tr>
            </thead>

            <tbody>
              {data.items.map((r) => (
                <Row key={r.id} row={r} settings={settings} />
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
          noun="people"
          onPage={setPage}
        />
      )}
    </Card>
  );
};
