import { describe, it, expect } from "vitest";
import source from "../assets/maps/london-districts.geojson?raw";
import type { FeatureCollection, Polygon } from "geojson";
import { initialJobs } from "./data";
import { districtOf } from "./jobQueries";
const data = JSON.parse(source) as FeatureCollection<Polygon, { name: string }>;
describe("pinned real London boundaries", () => {
  it("contains 171 distinct district polygons and covers every demo job", () => {
    const names = data.features.map((f) => f.properties.name);
    expect(data.type).toBe("FeatureCollection");
    expect(names).toHaveLength(171);
    expect(new Set(names).size).toBe(171);
    for (const name of [
      "E1",
      "N1",
      "NW10",
      "SE1",
      "SW4",
      "W1F",
      ...initialJobs.map((j) => districtOf(j.postcode)),
    ])
      expect(names).toContain(name);
    expect(names).not.toContain("W1");
  });
  it("has closed, non-empty geographic polygon rings in the London region", () => {
    for (const feature of data.features) {
      expect(feature.geometry.type).toBe("Polygon");
      expect(feature.geometry.coordinates.length).toBeGreaterThan(0);
      for (const ring of feature.geometry.coordinates) {
        expect(ring.length).toBeGreaterThanOrEqual(4);
        expect(ring[0]).toEqual(ring.at(-1));
        for (const [lon, lat] of ring) {
          expect(Number.isFinite(lon) && Number.isFinite(lat)).toBe(true);
          expect(lon).toBeGreaterThan(-0.7);
          expect(lon).toBeLessThan(0.5);
          expect(lat).toBeGreaterThan(51.2);
          expect(lat).toBeLessThan(51.9);
        }
      }
    }
  });
});
