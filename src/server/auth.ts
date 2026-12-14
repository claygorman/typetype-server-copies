import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { FastifyReply, FastifyRequest } from "fastify";
import { type TypeTypeClient, TypeTypeError } from "./typetype/client.js";

export type AuthUser = {
  id: string;
  role: string | null;
  name: string | null;
  token: string;
};

const CACHE_MS = 60_000;

/**
 * Checks a TypeType access token by asking TypeType who it belongs to (`GET /auth/me`). Answers are cached for a
 * minute per token, so a page full of requests costs one lookup.
 */
export const createAuth = (tt: TypeTypeClient) => {
  const cache = new Map<string, { user: AuthUser | null; until: number }>();
  /** The newest token seen for each user, so their kept playlists can be re-read while they are active. */
  const latest = new Map<string, string>();

  const verify = async (token: string): Promise<AuthUser | null> => {
    const id = createHash("sha256").update(token).digest("hex");
    const hit = cache.get(id);

    if (hit && hit.until > Date.now()) return hit.user;

    let user: AuthUser | null = null;

    try {
      const me = await tt.me(token);

      if (me.id && !me.id.startsWith("guest:")) {
        user = { id: me.id, role: me.role, name: me.publicUsername, token };
        latest.set(me.id, token);
      }
    } catch (error) {
      if (
        !(error instanceof TypeTypeError) ||
        (error.status !== 401 && error.status !== 403)
      )
        throw error;
    }

    cache.set(id, { user, until: Date.now() + CACHE_MS });

    if (cache.size > 5_000) cache.clear();

    return user;
  };

  const fromRequest = async (req: FastifyRequest): Promise<AuthUser | null> => {
    const header = req.headers.authorization ?? "";

    if (!header.startsWith("Bearer ")) return null;

    return verify(header.slice("Bearer ".length).trim());
  };

  return {
    fromRequest,
    /**
     * Users whose newest token still works, for work done on their behalf in the background. A token TypeType
     * refuses is forgotten; if TypeType cannot be reached, the token is kept and tried again next time.
     */
    activeUsers: async (): Promise<AuthUser[]> => {
      const out: AuthUser[] = [];

      for (const [userId, token] of [...latest]) {
        let user: AuthUser | null;

        try {
          user = await verify(token);
        } catch {
          continue;
        }

        if (user) {
          out.push(user);
        } else if (latest.get(userId) === token) {
          latest.delete(userId);
        }
      }

      return out;
    },
    /** Returns the signed-in user, or answers 401 and returns null. */
    require: async (
      req: FastifyRequest,
      reply: FastifyReply,
    ): Promise<AuthUser | null> => {
      const user = await fromRequest(req);

      if (!user) {
        await reply.code(401).send({ error: "Sign in to TypeType first" });

        return null;
      }

      return user;
    },
    requireAdmin: async (
      req: FastifyRequest,
      reply: FastifyReply,
    ): Promise<AuthUser | null> => {
      const user = await fromRequest(req);

      if (!user) {
        await reply.code(401).send({ error: "Sign in to TypeType first" });

        return null;
      }

      if (user.role !== "admin") {
        await reply.code(403).send({ error: "Admins only" });

        return null;
      }

      return user;
    },
  };
};

export type Auth = ReturnType<typeof createAuth>;

const LINK_TTL_S = 12 * 3600;

/**
 * Playback links are signed for one user and one video, so a copied link does not work for anyone else and
 * stops working after 12 hours. A <video> element cannot send headers, hence the signature in the URL.
 */
export const createMediaSigner = (secret: string) => {
  const mac = (key: string, user: string, expires: number) =>
    createHmac("sha256", secret)
      .update(`${key}\n${user}\n${expires}`)
      .digest("base64url");

  return {
    sign: (key: string, user: string): { u: string; e: number; s: string } => {
      const e = Math.floor(Date.now() / 1000) + LINK_TTL_S;

      return { u: user, e, s: mac(key, user, e) };
    },
    verify: (
      key: string,
      user: string,
      expires: number,
      signature: string,
    ): boolean => {
      if (!Number.isFinite(expires) || expires < Date.now() / 1000)
        return false;

      const want = Buffer.from(mac(key, user, expires));
      const got = Buffer.from(signature);

      return want.length === got.length && timingSafeEqual(want, got);
    },
  };
};

export type MediaSigner = ReturnType<typeof createMediaSigner>;
