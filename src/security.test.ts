/// <reference types="node" />
/**
 * @file Guards the security headers in netlify.toml, so a later edit cannot quietly
 * weaken them. If one of these fails, a change loosened the site's defenses: put the
 * header back, or update this test on purpose, with a comment saying why.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const toml = readFileSync(new URL("../netlify.toml", import.meta.url), "utf8");

/** Reads one header's value from the `[headers.values]` block for "/*". */
function header(name: string): string {
  const match = toml.match(new RegExp(`^\\s*${name} = "([^"]*)"`, "m"));
  if (!match) throw new Error(`netlify.toml is missing the ${name} header`);
  return match[1]!;
}

/** The CSP as a map of directive -> its sources. */
const csp = new Map(
  header("Content-Security-Policy")
    .split(";")
    .map((d) => d.trim().split(/\s+/))
    .filter((parts) => parts[0])
    .map(([name, ...sources]) => [name!, sources]),
);

describe("Content Security Policy", () => {
  it("denies by default and allows only this site", () => {
    expect(csp.get("default-src")).toEqual(["'none'"]);
    for (const directive of ["script-src", "style-src", "font-src", "connect-src", "form-action"]) {
      expect(csp.get(directive)).toEqual(["'self'"]);
    }
  });

  it("never allows inline code, eval, or wildcard sources", () => {
    const all = [...csp.values()].flat();
    for (const banned of ["'unsafe-inline'", "'unsafe-eval'", "'unsafe-hashes'", "*", "http:", "https:"]) {
      expect(all).not.toContain(banned);
    }
  });

  it("blocks plugins, base tag hijacks, and framing", () => {
    expect(csp.get("object-src")).toEqual(["'none'"]);
    expect(csp.get("base-uri")).toEqual(["'none'"]);
    expect(csp.get("frame-ancestors")).toEqual(["'none'"]);
  });

  it("enforces Trusted Types and HTTPS upgrades", () => {
    expect(csp.get("require-trusted-types-for")).toEqual(["'script'"]);
    expect(csp.get("trusted-types")).toEqual(["'none'"]);
    expect(csp.has("upgrade-insecure-requests")).toBe(true);
  });
});

describe("other security headers", () => {
  it("are all present with safe values", () => {
    expect(header("X-Frame-Options")).toBe("DENY");
    expect(header("X-Content-Type-Options")).toBe("nosniff");
    expect(header("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(header("Strict-Transport-Security")).toMatch(/max-age=(\d{8,})/);
    expect(header("Cross-Origin-Opener-Policy")).toBe("same-origin");
    expect(header("Cross-Origin-Resource-Policy")).toBe("same-origin");
    expect(header("X-Permitted-Cross-Domain-Policies")).toBe("none");
  });

  it("switch off the powerful browser features", () => {
    const policy = header("Permissions-Policy");
    for (const feature of ["camera", "microphone", "geolocation", "payment", "usb"]) expect(policy).toContain(`${feature}=()`);
  });
});
