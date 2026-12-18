import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("production wrangler.toml", () => {
  const toml = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
  const origins = /ALLOWED_ORIGINS\s*=\s*"([^"]+)"/.exec(toml)![1].split(",");
  it("allows the Render URL and both custom domains (.me and .in, both spellings)", () => {
    for (const host of ["quotevoice.onrender.com", "quotevoice.codersvoice.me", "quotevoice.codersvoice.in", "qoutevoice.codersvoice.me", "qoutevoice.codersvoice.in"])
      expect(origins).toContain("https://" + host);
  });
  it("only lists clean https origins (no wildcard, path or trailing slash)", () => {
    for (const o of origins) expect(o).toMatch(/^https:\/\/[a-z0-9.-]+$/);
  });
});
