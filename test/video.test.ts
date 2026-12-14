import { describe, expect, it } from "vitest";

import type { StreamItem } from "../src/server/typetype/client.js";
import {
  chooseFormat,
  fallbackFormat,
  isDownloaderFull,
  isPermanentFailure,
  retryDelayMs,
  siteOf,
  videoKey,
} from "../src/server/video.js";

const stream = (over: Partial<StreamItem>): StreamItem =>
  ({
    mimeType: "video/mp4",
    codec: "avc1.640028",
    width: 1920,
    height: 1080,
    fps: 30,
    contentLength: 100,
    bitrate: 1,
    ...over,
  }) as StreamItem;

describe("videoKey", () => {
  it("uses the YouTube id for every YouTube URL form, like the v1 feature", () => {
    const forms = [
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      "https://youtube.com/watch?feature=share&v=dQw4w9WgXcQ",
      "https://m.youtube.com/shorts/dQw4w9WgXcQ",
      "https://youtu.be/dQw4w9WgXcQ?t=3",
      "https://www.youtube.com/live/dQw4w9WgXcQ",
      "https://www.youtube.com/embed/dQw4w9WgXcQ",
    ];

    for (const url of forms) expect(videoKey(url)).toBe("dQw4w9WgXcQ");
  });

  it("hashes other URLs and ignores the fragment", () => {
    const key = videoKey("https://example.com/video/1#t=10");

    expect(key).toMatch(/^[0-9a-f]{32}$/);
    expect(key).toBe(videoKey("https://example.com/video/1"));
  });

  it("does not take an id from a look-alike host", () => {
    expect(videoKey("https://notyoutube.com/watch?v=dQw4w9WgXcQ")).not.toBe(
      "dQw4w9WgXcQ",
    );
  });
});

describe("chooseFormat", () => {
  it("prefers H.264 at the same height", () => {
    const f = chooseFormat(
      [stream({ codec: "vp09.00.40.08" }), stream({ codec: "avc1.640028" })],
      [],
      1080,
    );

    expect(f.videoCodec).toBe("avc1");
  });

  it("stays at or under the height cap", () => {
    const f = chooseFormat(
      [
        stream({ height: 2160, width: 3840, codec: "vp09.00.51.08" }),
        stream({ height: 720, width: 1280 }),
      ],
      [],
      1080,
    );

    expect(f.height).toBe(720);
  });

  it("measures vertical videos by their short side", () => {
    const f = chooseFormat([stream({ width: 1080, height: 1920 })], [], 1080);

    expect(f.height).toBe(1920);
  });

  it("takes the smallest stream when nothing fits the cap", () => {
    const f = chooseFormat(
      [stream({ height: 1440, width: 2560, codec: "vp09.00.50.08" })],
      [],
      720,
    );

    expect(f.height).toBe(1440);
  });

  it("adds the largest audio stream to the expected size", () => {
    const f = chooseFormat(
      [stream({ contentLength: 1000 })],
      [stream({ contentLength: 50 })],
      1080,
    );

    expect(f.expectedBytes).toBe(1050);
  });

  it("asks for VP9 above 1080p when there is no stream info", () => {
    expect(fallbackFormat(2160).videoCodec).toBe("vp09");
    expect(fallbackFormat(1080).videoCodec).toBeNull();
  });
});

describe("failures", () => {
  it("treats a removed or private video as permanent", () => {
    expect(isPermanentFailure("Video unavailable")).toBe(true);
    expect(isPermanentFailure("This video is private")).toBe(true);
    expect(isPermanentFailure("streams endpoint returned 403: Forbidden")).toBe(
      true,
    );
  });

  it("treats timeouts and server errors as transient", () => {
    expect(isPermanentFailure("Download timed out")).toBe(false);
    expect(isPermanentFailure("Downloader returned 502")).toBe(false);
  });

  it("retries when the Downloader is out of space or unavailable itself", () => {
    expect(
      isPermanentFailure(
        "Downloader returned 507: download storage is below the free-space threshold",
      ),
    ).toBe(false);
    expect(
      isPermanentFailure("Downloader returned 503: Service Unavailable"),
    ).toBe(false);
  });

  it("recognises the Downloader's own disk being low", () => {
    expect(
      isDownloaderFull(
        "Downloader returned 507: download storage is below the free-space threshold",
      ),
    ).toBe(true);
    expect(isDownloaderFull("Downloader returned 502")).toBe(false);
  });

  it("still knows a real age restriction", () => {
    expect(isPermanentFailure("Sign in to confirm your age")).toBe(true);
    expect(isPermanentFailure("This video is age-restricted")).toBe(true);
  });

  it("retries with growing gaps, then once a day", () => {
    expect(retryDelayMs(1)).toBe(5 * 60_000);
    expect(retryDelayMs(4)).toBe(8 * 3_600_000);
    expect(retryDelayMs(9)).toBe(24 * 3_600_000);
  });
});

describe("other sites", () => {
  it("knows which sites the Downloader can fetch", () => {
    expect(siteOf("https://www.bilibili.com/video/BV1DMZFBFEx7")).toBe(
      "bilibili",
    );
    expect(siteOf("https://b23.tv/abc")).toBe("bilibili");
    expect(siteOf("https://www.nicovideo.jp/watch/sm9")).toBe("niconico");
    expect(siteOf("https://vimeo.com/123")).toBeNull();
  });

  it("stores one Bilibili video once, whatever the link", () => {
    const a = videoKey(
      "https://www.bilibili.com/video/BV1DMZFBFEx7?spm_id_from=333&vd_source=x",
    );
    const b = videoKey("https://m.bilibili.com/video/BV1DMZFBFEx7/");

    expect(a).toBe("bilibili-BV1DMZFBFEx7");
    expect(b).toBe(a);
    expect(videoKey("https://www.bilibili.com/video/BV1DMZFBFEx7?p=2")).toBe(
      "bilibili-BV1DMZFBFEx7-p2",
    );
  });

  it("stores one NicoNico video once", () => {
    expect(videoKey("https://www.nicovideo.jp/watch/sm9?ref=x")).toBe(
      "niconico-sm9",
    );
    expect(videoKey("https://nico.ms/sm9")).toBe("niconico-sm9");
  });

  it("lets the Downloader pick the codec outside YouTube", () => {
    expect(fallbackFormat(2160, false).videoCodec).toBeNull();
  });
});
