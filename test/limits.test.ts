import { describe, expect, it } from "vitest";

import { downloaderLimitPercent } from "../src/server/routes/admin.js";

describe("the Downloader's limit line", () => {
  it("takes the lower of the percent and bytes limits", () => {
    // 415 GB disk: 10% free → 90% used; 20 GB free → ~95.2% used. The Downloader stops at the first.
    expect(downloaderLimitPercent(415e9, { percent: 10, bytes: 20e9 })).toBe(
      90,
    );
    expect(downloaderLimitPercent(100e9, { percent: 10, bytes: 20e9 })).toBe(
      80,
    );
  });

  it("has no line when neither is set", () => {
    expect(downloaderLimitPercent(415e9, {})).toBeNull();
  });
});
