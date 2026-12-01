import type { Job } from "./data";
import type { JobLineItem, CargoUnit } from "./productModels";
import type { LoadQuantities } from "./routeModels";
export const cargoUnits: CargoUnit[] = [
  "cases",
  "boxes",
  "kegs",
  "pallets",
  "units",
];
export type WeightState = "Known" | "Partially known" | "Unknown";
export const zeroCargo = (): LoadQuantities => ({
  cases: 0,
  boxes: 0,
  fullKegs: 0,
  emptyKegs: 0,
  fullPallets: 0,
  unspecifiedKegs: 0,
  unspecifiedPallets: 0,
});
export function addCargo(
  a: LoadQuantities,
  b: LoadQuantities,
  sign = 1,
): LoadQuantities {
  return Object.fromEntries(
    [...new Set([...Object.keys(a), ...Object.keys(b)])].map((k) => [
      k,
      (a[k as keyof LoadQuantities] ?? 0) +
        sign * (b[k as keyof LoadQuantities] ?? 0),
    ]),
  ) as unknown as LoadQuantities;
}
export function lineCargo(line: JobLineItem): LoadQuantities {
  const q = zeroCargo();
  const n =
    Number.isFinite(line.quantity) && line.quantity > 0 ? line.quantity : 0;
  if (line.unit === "cases") q.cases = n;
  if (line.unit === "boxes") q.boxes = n;
  if (line.unit === "units") q.individualUnits = n;
  if (line.unit === "kegs") {
    if (line.contents === "Full") q.fullKegs = n;
    else if (line.contents === "Empty") q.emptyKegs = n;
    else q.unspecifiedKegs = n;
  }
  if (line.unit === "pallets") {
    if (line.contents === "Full") q.fullPallets = n;
    else if (line.contents === "Empty") q.emptyPallets = n;
    else q.unspecifiedPallets = n;
  }
  return q;
}
export function jobCargo(job: Job) {
  const lines = job.items?.length ? job.items : undefined;
  let quantities = zeroCargo();
  let unknownCargo = false;
  let knownWeightKg = 0;
  let weightState: WeightState = "Unknown";
  if (lines) {
    quantities = lines.reduce((q, l) => addCargo(q, lineCargo(l)), quantities);
    const weighed = lines.filter(
      (l) =>
        l.weight?.verified && Number.isFinite(l.weight.kg) && l.weight.kg >= 0,
    );
    knownWeightKg = weighed.reduce((n, l) => n + l.weight!.kg, 0);
    weightState =
      weighed.length === lines.length
        ? "Known"
        : weighed.length
          ? "Partially known"
          : "Unknown";
  } else {
    if (job.loadQuantities)
      quantities = { ...quantities, ...job.loadQuantities };
    else if (job.quantity !== undefined && job.load) {
      if (job.load === "Cases") quantities.cases = job.quantity;
      if (job.load === "Kegs") quantities.unspecifiedKegs = job.quantity;
      if (job.load === "Pallets") quantities.unspecifiedPallets = job.quantity;
    } else unknownCargo = true;
    if (
      job.estimatedWeightKg !== undefined &&
      Number.isFinite(job.estimatedWeightKg) &&
      job.estimatedWeightKg >= 0
    ) {
      knownWeightKg = job.estimatedWeightKg;
      weightState = "Known";
    }
  }
  return { quantities, unknownCargo, knownWeightKg, weightState };
}
export function aggregateCargo(jobs: Job[]) {
  const active = jobs.filter((j) => j.status !== "Cancelled");
  const summaries = active.map(jobCargo);
  return {
    quantities: summaries.reduce(
      (q, s) => addCargo(q, s.quantities),
      zeroCargo(),
    ),
    unknownCargoJobs: summaries.filter((s) => s.unknownCargo).length,
    knownWeightKg: summaries.reduce((n, s) => n + s.knownWeightKg, 0),
    weightState: (!summaries.length ||
    summaries.every((s) => s.weightState === "Unknown")
      ? "Unknown"
      : summaries.every((s) => s.weightState === "Known")
        ? "Known"
        : "Partially known") as WeightState,
    totalStops: active.length,
  };
}
export function cargoText(job: Job): string {
  if (!job.items?.length && job.collectionDescription?.trim())
    return job.collectionDescription.trim();
  if (
    !job.items?.length &&
    !job.loadQuantities &&
    job.quantity !== undefined &&
    job.load
  )
    return job.quantity + " " + job.load.toLowerCase();
  const s = jobCargo(job);
  if (s.unknownCargo) return "Load not supplied";
  const q = s.quantities;
  return (
    [
      [q.cases, "cases"],
      [q.boxes, "boxes"],
      [q.fullKegs + q.emptyKegs + q.unspecifiedKegs, "kegs"],
      [q.fullPallets + (q.emptyPallets ?? 0) + q.unspecifiedPallets, "pallets"],
      [q.individualUnits ?? 0, "individual units"],
    ]
      .filter(([n]) => Number(n) > 0)
      .map(([n, u]) => n + " " + u)
      .join(" · ") || "No quantities recorded"
  );
}
export function cargoCount(count: number, unknownJobs: number) {
  return unknownJobs ? (count ? count + " known + unknown" : "Unknown") : count;
}
export function collectedEmptyKegs(jobs: Job[]) {
  return jobs
    .filter((j) => j.type === "Collection" && j.status !== "Cancelled")
    .reduce((n, j) => n + jobCargo(j).quantities.emptyKegs, 0);
}
