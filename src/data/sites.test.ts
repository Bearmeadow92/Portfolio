/// <reference types="node" />
/**
 * Live sites link off this site, so they get a few guard rails: every link is HTTPS
 * (no downgrade on the way out), every screenshot actually exists in public/, and the
 * recorded image size matches the file, so cards never jump while loading.
 */
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { liveSites } from "./sites";

/** Reads a WebP's pixel size from its header (VP8, VP8L, or VP8X chunk). */
function webpSize(buf: Buffer): { width: number; height: number } {
  const chunk = buf.toString("ascii", 12, 16);
  if (chunk === "VP8 ") return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
  if (chunk === "VP8L") {
    const bits = buf.readUInt32LE(21);
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
  }
  // VP8X: 24 bit width-1 and height-1 at offsets 24 and 27.
  return { width: buf.readUIntLE(24, 3) + 1, height: buf.readUIntLE(27, 3) + 1 };
}

describe("live sites", () => {
  it("links only over HTTPS", () => {
    for (const site of liveSites) expect(new URL(site.url).protocol).toBe("https:");
  });

  it("has a real screenshot with the recorded size and alt text", () => {
    for (const site of liveSites) {
      const file = new URL(`../../public${site.image.src}`, import.meta.url);
      expect(existsSync(file)).toBe(true);
      expect(webpSize(readFileSync(file))).toEqual({ width: site.image.width, height: site.image.height });
      expect(site.image.alt.length).toBeGreaterThan(10);
    }
  });
});
