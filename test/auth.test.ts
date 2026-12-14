import type { FastifyRequest } from "fastify";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createAuth, createMediaSigner } from "../src/server/auth.js";
import {
  type TypeTypeClient,
  TypeTypeError,
} from "../src/server/typetype/client.js";

const signer = createMediaSigner("x".repeat(40));

describe("media links", () => {
  it("accept the user and video they were signed for", () => {
    const s = signer.sign("dQw4w9WgXcQ", "user-1");

    expect(signer.verify("dQw4w9WgXcQ", "user-1", s.e, s.s)).toBe(true);
  });

  it("reject another user, another video or a changed expiry", () => {
    const s = signer.sign("dQw4w9WgXcQ", "user-1");

    expect(signer.verify("dQw4w9WgXcQ", "user-2", s.e, s.s)).toBe(false);
    expect(signer.verify("aaaaaaaaaaa", "user-1", s.e, s.s)).toBe(false);
    expect(signer.verify("dQw4w9WgXcQ", "user-1", s.e + 60, s.s)).toBe(false);
  });

  it("reject an expired link", () => {
    const past = Math.floor(Date.now() / 1000) - 1;

    expect(signer.verify("dQw4w9WgXcQ", "user-1", past, "anything")).toBe(
      false,
    );
  });
});

describe("active users for background work", () => {
  const request = (token: string) =>
    ({ headers: { authorization: `Bearer ${token}` } }) as FastifyRequest;

  const fakeTypeType = (valid: Set<string>, reachable = { ok: true }) =>
    ({
      me: async (token: string) => {
        if (!reachable.ok) throw new Error("connect ECONNREFUSED");

        if (!valid.has(token)) throw new TypeTypeError(401, "expired");

        return { id: "user-1", role: "user", publicUsername: "clay" };
      },
    }) as unknown as TypeTypeClient;

  afterEach(() => vi.useRealTimers());

  it("lists a user while their newest token works, and forgets it once TypeType refuses it", async () => {
    vi.useFakeTimers();
    const valid = new Set(["token-a"]);
    const auth = createAuth(fakeTypeType(valid));

    await auth.fromRequest(request("token-a"));
    expect((await auth.activeUsers()).map((u) => u.token)).toEqual(["token-a"]);

    valid.delete("token-a");
    vi.advanceTimersByTime(61_000);
    expect(await auth.activeUsers()).toEqual([]);
    expect(await auth.activeUsers()).toEqual([]);
  });

  it("uses the newest token a user signed in with", async () => {
    const auth = createAuth(fakeTypeType(new Set(["old", "new"])));

    await auth.fromRequest(request("old"));
    await auth.fromRequest(request("new"));

    expect((await auth.activeUsers()).map((u) => u.token)).toEqual(["new"]);
  });

  it("keeps the token when TypeType cannot be reached", async () => {
    vi.useFakeTimers();
    const reachable = { ok: true };
    const auth = createAuth(fakeTypeType(new Set(["token-a"]), reachable));

    await auth.fromRequest(request("token-a"));
    reachable.ok = false;
    vi.advanceTimersByTime(61_000);
    expect(await auth.activeUsers()).toEqual([]);

    reachable.ok = true;
    expect((await auth.activeUsers()).map((u) => u.token)).toEqual(["token-a"]);
  });
});
