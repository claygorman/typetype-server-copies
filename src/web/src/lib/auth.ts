// The pages are served on TypeType's own origin, so they share its sign-in: TypeType keeps the access token in
// localStorage under "typed-auth". When it has expired we refresh it the same way TypeType does and write it back,
// so the app's open tabs pick up the new token too.

const STORAGE_KEY = "typed-auth";

type Stored = { token: string; me?: unknown };

const read = (): Stored | null => {
  try {
    const parsed = JSON.parse(
      localStorage.getItem(STORAGE_KEY) ?? "null",
    ) as Stored | null;

    return typeof parsed?.token === "string" ? parsed : null;
  } catch {
    return null;
  }
};

export const currentToken = (): string | null => read()?.token ?? null;

let refreshing: Promise<string | null> | null = null;

/** Gets a new access token with TypeType's refresh cookie; null when the session has ended. */
export const refreshToken = (): Promise<string | null> => {
  refreshing ??= fetch("/api/auth/refresh", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: "{}",
  })
    .then(async (res) => {
      if (!res.ok) return null;

      const { accessToken } = (await res.json()) as { accessToken?: string };

      if (!accessToken) return null;

      const stored = read();

      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ ...stored, token: accessToken }),
      );

      return accessToken;
    })
    .catch(() => null)
    .finally(() => {
      refreshing = null;
    });

  return refreshing;
};
