import { currentToken, refreshToken } from "./auth";

export const BASE = "/server-copies";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const send = (path: string, token: string | null, init: RequestInit) => {
  const headers = new Headers(init.headers);

  if (token) headers.set("Authorization", `Bearer ${token}`);

  if (init.body) headers.set("Content-Type", "application/json");

  return fetch(`${BASE}/api/v1${path}`, { ...init, headers });
};

/** Calls the service with the TypeType session, refreshing it once on 401. */
export const api = async <T>(
  path: string,
  init: RequestInit = {},
): Promise<T> => {
  let res = await send(path, currentToken(), init);

  if (res.status === 401) {
    const fresh = await refreshToken();

    if (fresh) res = await send(path, fresh, init);
  }

  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };

    throw new ApiError(
      res.status,
      body.error ?? `Request failed (${res.status})`,
    );
  }

  return (await res.json()) as T;
};

export const put = <T>(path: string, body: unknown) =>
  api<T>(path, { method: "PUT", body: JSON.stringify(body) });

export const post = <T>(path: string) => api<T>(path, { method: "POST" });

export const del = <T>(path: string) => api<T>(path, { method: "DELETE" });
