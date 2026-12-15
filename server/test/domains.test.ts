import { describe, expect, it } from "vitest";
import { domains, parseMetadata } from "../src/domains";
import { ruleSuggestions, sanitize } from "../src/ai";

describe("domain config", () => {
  it("accepts valid metadata and strips unknown keys", () => {
    expect(parseMetadata("interior", { color: "grey", price: 10, junk: 1 })).toEqual({ color: "grey", price: 10 });
  });
  it("rejects values outside the domain schema", () => {
    expect(() => parseMetadata("outfit", { season: "monsoon" })).toThrow();
    expect(() => parseMetadata("interior", { price: -5 })).toThrow();
  });
});

describe("suggestions", () => {
  it("rule-based suggestions are valid for every domain", () => {
    for (const d of Object.values(domains)) {
      const zones = d.zones.map((z) => z.name);
      const list = sanitize(d, zones, ruleSuggestions(d, "something cozy and warm"));
      expect(list.length).toBeGreaterThan(0);
      for (const s of list) expect(d.elementTypes.some((t) => t.type === s.type)).toBe(true);
    }
  });
  it("sanitize drops unknown types and remaps unknown zones", () => {
    const d = domains.interior;
    const out = sanitize(d, ["Seating"], [
      { zoneName: "Nowhere", type: "sofa", label: "A", metadata: { price: "x" } },
      { zoneName: "Seating", type: "spaceship", label: "B", metadata: {} },
    ]);
    expect(out).toEqual([{ zoneName: "Seating", type: "sofa", label: "A", metadata: {} }]);
  });
});
