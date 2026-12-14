import { describe, expect, it } from "vitest";

import { createMediaSigner } from "../src/server/auth.js";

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
