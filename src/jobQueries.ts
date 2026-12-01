import type { Job } from "./data";
import { drivers } from "./data";

export function localDateKey(date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const part = (name: string) => parts.find((p) => p.type === name)!.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
} // Format validation only: this does not assert that a postcode is deliverable.
export function normalizePostcode(value: string): string | null {
  const compact = value.toUpperCase().replace(/\s+/g, "");
  if (
    !/^(?:GIR0AA|[A-PR-UWYZ][A-HK-Y]?\d[A-Z\d]?\d[ABD-HJLNP-UW-Z]{2})$/.test(
      compact,
    )
  )
    return null;
  return compact.slice(0, -3) + " " + compact.slice(-3);
}
export function districtOf(value: string): string | null {
  return normalizePostcode(value)?.split(" ")[0] ?? null;
}
export interface JobFilters {
  search: string;
  area: string;
  type: string;
  status: string;
  showCancelled?: boolean;
}
export const emptyFilters: JobFilters = {
  search: "",
  area: "",
  type: "",
  status: "",
  showCancelled: true,
};
export function jobsForDate(jobs: Job[], date: string) {
  return jobs.filter((job) => job.date === date);
}
export function filterJobs(jobs: Job[], filters: JobFilters) {
  return jobs.filter(
    (job) =>
      (filters.showCancelled !== false || job.status !== "Cancelled") &&
      (!filters.area ||
        districtOf(job.postcode)?.match(/^[A-Z]+/)?.[0] === filters.area) &&
      (!filters.type || job.type === filters.type) &&
      (!filters.status || job.status === filters.status) &&
      [
        job.customer.name,
        job.address,
        normalizePostcode(job.postcode) ?? job.postcode,
        drivers.find((d) => d.id === job.driverId)?.name ?? "",
      ]
        .join(" ")
        .toLowerCase()
        .includes(filters.search.trim().toLowerCase()),
  );
}
export function groupJobsByDistrict(jobs: Job[]): Record<string, Job[]> {
  return jobs.reduce<Record<string, Job[]>>((groups, job) => {
    const district = districtOf(job.postcode);
    if (district) (groups[district] ??= []).push(job);
    return groups;
  }, {});
}
export function districtSummary(jobs: Job[], district: string, date: string) {
  const matching = groupJobsByDistrict(jobsForDate(jobs, date))[district] ?? [];
  return {
    jobs: matching,
    total: matching.length,
    deliveries: matching.filter((j) => j.type === "Delivery").length,
    collections: matching.filter((j) => j.type === "Collection").length,
  };
}
