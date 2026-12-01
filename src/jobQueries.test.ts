import { describe, it, expect } from "vitest";
import { initialJobs, summarize } from "./data";
import {
  normalizePostcode,
  districtOf,
  groupJobsByDistrict,
  districtSummary,
  jobsForDate,
  filterJobs,
  emptyFilters,
  localDateKey,
} from "./jobQueries";
describe("postcode normalization", () => {
  it.each([
    [" e1  6an ", "E1 6AN", "E1"],
    ["nw107aa", "NW10 7AA", "NW10"],
    ["w1f0aa", "W1F 0AA", "W1F"],
    ["EC1A1AB", "EC1A 1AB", "EC1A"],
    ["sw4 0ab", "SW4 0AB", "SW4"],
  ])("normalizes %s", (input, normalized, district) => {
    expect(normalizePostcode(input)).toBe(normalized);
    expect(districtOf(input)).toBe(district);
  });
  it.each(["E", "NW", "E1", "", "garbage", "12345", "E1 6A1"])(
    "rejects incomplete/invalid %s",
    (value) => {
      expect(normalizePostcode(value)).toBeNull();
      expect(districtOf(value)).toBeNull();
    },
  );
  it("keeps adjacent districts distinct", () => {
    const sample = ["E1 6AN", "e1 6an", "E10 7AA", "NW10 7AA"].map(
      (postcode, i) => ({ ...initialJobs[0], id: String(i), postcode }),
    );
    const groups = groupJobsByDistrict(sample);
    expect(groups.E1).toHaveLength(2);
    expect(groups.E10).toHaveLength(1);
    expect(groups.NW10).toHaveLength(1);
    expect(groups.E).toBeUndefined();
  });
});
describe("date and filter scope", () => {
  const today = "2026-10-21";
  const jobs = initialJobs.map((j) => ({ ...j, date: today }));
  it("uses London calendar dates independently of the host timezone", () => {
    expect(localDateKey(new Date("2026-10-21T22:30:00Z"))).toBe(today);
    expect(localDateKey(new Date("2026-10-21T23:30:00Z"))).toBe("2026-10-22");
  });
  it("excludes other dates from district counts and charges", () => {
    const mixed = [
      ...jobs,
      { ...jobs[0], id: "tomorrow", date: "2026-10-22", charge: 999 },
    ];
    expect(districtSummary(mixed, "E1", today)).toMatchObject({
      total: 1,
      deliveries: 1,
      collections: 0,
    });
    expect(summarize(jobsForDate(mixed, today))).toMatchObject({
      total: 12,
      estimated: 785,
      delivery: 585,
      collection: 200,
    });
    expect(jobsForDate(mixed, "2026-10-23")).toEqual([]);
  });
  it("combines search, area, type and status without changing totals", () => {
    const filtered = filterJobs(jobs, {
      search: "Alder Brewery",
      area: "SW",
      type: "Delivery",
      status: "Completed",
    });
    expect(filtered).toHaveLength(2);
    expect(filterJobs(jobs, emptyFilters)).toHaveLength(12);
    expect(
      filterJobs(jobs, {
        ...emptyFilters,
        area: "E",
        status: "Completed",
        type: "Collection",
      }),
    ).toHaveLength(1);
  });
  it("regroups after add/edit/removal and handles empty districts", () => {
    const added = { ...jobs[0], id: "new", type: "Collection" as const };
    expect(districtSummary([...jobs, added], "E1", today)).toMatchObject({
      total: 2,
      deliveries: 1,
      collections: 1,
    });
    expect(
      districtSummary([{ ...added, postcode: "NW10 7AA" }], "E1", today).total,
    ).toBe(0);
    expect(districtSummary([], "E1", today)).toMatchObject({
      total: 0,
      jobs: [],
    });
  });
});

it("combines cancellation visibility with status, date, type and postcode filters", () => {
  const jobs = initialJobs.map((job) => ({ ...job, date: "2026-10-21" }));
  const filters = {
    search: "",
    area: "EC",
    type: "Collection",
    status: "Cancelled",
    showCancelled: true,
  };
  expect(filterJobs(jobsForDate(jobs, "2026-10-21"), filters)).toHaveLength(1);
  expect(filterJobs(jobs, { ...filters, showCancelled: false })).toHaveLength(
    0,
  );
  expect(filterJobs(jobsForDate(jobs, "2026-10-22"), filters)).toHaveLength(0);
  expect(filterJobs(jobs, { ...filters, showCancelled: true })).toHaveLength(1);
});
