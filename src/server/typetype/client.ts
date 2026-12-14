// The parts of the TypeType server API this service uses. Everything goes through the documented HTTP API
// with the caller's own token, so the service never reads TypeType's database.

export type Me = {
  id: string;
  role: string | null;
  publicUsername: string | null;
};

export type PlaylistVideo = {
  url: string;
  title: string;
  thumbnail: string;
  duration: number;
  position: number;
};

export type Playlist = {
  id: string;
  name: string;
  videoCount: number;
  videos: PlaylistVideo[];
};

export type PlaylistSummary = { id: string; name: string; videoCount: number };

export type StreamItem = {
  mimeType: string;
  codec: string | null;
  width: number;
  height: number;
  fps: number;
  contentLength: number;
  bitrate: number | null;
};

export type StreamInfo = {
  videoOnlyStreams: StreamItem[];
  audioStreams: StreamItem[];
  isLive?: boolean;
};

export type UserHit = { id: string; email: string | null; name: string | null };

export class TypeTypeError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const TIMEOUT_MS = 20_000;

export const createTypeTypeClient = (baseUrl: string) => {
  const base = baseUrl.replace(/\/+$/, "");

  const send = async (
    path: string,
    token: string | null,
    init: RequestInit = {},
  ): Promise<Response> => {
    const headers = new Headers(init.headers);

    if (token) headers.set("Authorization", `Bearer ${token}`);

    if (init.body) headers.set("Content-Type", "application/json");

    const res = await fetch(`${base}${path}`, {
      ...init,
      headers,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      const where = `${init.method ?? "GET"} ${path.split("?")[0]}`;

      throw new TypeTypeError(
        res.status,
        `${where} returned ${res.status} ${text.slice(0, 200)}`,
      );
    }

    return res;
  };

  const call = async <T>(
    path: string,
    token: string | null,
    init: RequestInit = {},
  ): Promise<T> => (await (await send(path, token, init)).json()) as T;

  // The server returns the access token in the body and the refresh token only as a cookie.
  const tokens = async (
    path: string,
    body: unknown,
  ): Promise<{ accessToken: string; refreshToken?: string }> => {
    const res = await send(path, null, {
      method: "POST",
      body: JSON.stringify(body),
    });
    const { accessToken } = (await res.json()) as { accessToken: string };
    const cookie = res.headers
      .getSetCookie()
      .find((c) => c.startsWith("refresh_token="));
    const refreshToken =
      cookie?.slice("refresh_token=".length).split(";")[0] || undefined;

    return { accessToken, refreshToken };
  };

  return {
    me: (token: string) => call<Me>("/auth/me", token),
    playlists: (token: string) => call<PlaylistSummary[]>("/playlists", token),
    playlist: (token: string, id: string) =>
      call<Playlist>(`/playlists/${encodeURIComponent(id)}`, token),
    /** Stream list of a YouTube video (the same endpoint the Downloader reads). */
    youtubeStreams: (token: string, url: string) =>
      call<StreamInfo>(
        `/streams/youtube/sabr?url=${encodeURIComponent(url)}`,
        token,
      ),
    searchUsers: (token: string, q: string) =>
      call<UserHit[] | { items: UserHit[] }>(
        `/admin/users/search?q=${encodeURIComponent(q)}&limit=8`,
        token,
      ).then((r) => (Array.isArray(r) ? r : r.items)),
    login: (identifier: string, password: string) =>
      tokens("/auth/login", { identifier, password }),
    refresh: (refreshToken: string) =>
      tokens("/auth/refresh", { token: refreshToken }),
  };
};

export type TypeTypeClient = ReturnType<typeof createTypeTypeClient>;

/**
 * The service's own TypeType account. Downloads run as this account so they keep going while nobody is signed
 * in; the Downloader fetches each video's streams from the server with this token.
 */
export const createServiceSession = (
  client: TypeTypeClient,
  identifier: string,
  password: string,
) => {
  let access: { token: string; expiresAt: number } | null = null;
  let refreshToken: string | null = null;

  const expiryOf = (jwt: string): number => {
    try {
      const payload = JSON.parse(
        Buffer.from(jwt.split(".")[1] ?? "", "base64url").toString("utf8"),
      ) as { exp?: number };

      return (payload.exp ?? 0) * 1000;
    } catch {
      return Date.now() + 10 * 60_000;
    }
  };

  const store = (r: { accessToken: string; refreshToken?: string }) => {
    access = { token: r.accessToken, expiresAt: expiryOf(r.accessToken) };

    if (r.refreshToken) refreshToken = r.refreshToken;

    return r.accessToken;
  };

  return {
    token: async (): Promise<string> => {
      if (access && access.expiresAt - Date.now() > 5 * 60_000)
        return access.token;

      if (refreshToken) {
        try {
          return store(await client.refresh(refreshToken));
        } catch {
          refreshToken = null;
        }
      }

      return store(await client.login(identifier, password));
    },
  };
};
