import { cargoCount, collectedEmptyKegs } from "./cargo";
import type { Job } from "./data";
import { loadSummary } from "./routeUtils";
export function LoadSummary({
  jobs,
  title = "Load Summary (On Route)",
  compact = false,
}: {
  compact?: boolean;
  jobs: Job[];
  title?: string;
}) {
  const summary = loadSummary(jobs);
  const q = summary.quantities;
  const emptyCollected = collectedEmptyKegs(jobs);
  const value = (n: number) => cargoCount(n, summary.unknownCargoJobs);
  return (
    <section className="panel load-summary">
      <div className="panel-heading">
        <h2>{title}</h2>
      </div>
      <dl>
        {[
          ...(compact
            ? [["Cases / boxes", value(q.cases) + " / " + value(q.boxes)]]
            : [
                ["Stops / jobs", summary.totalStops],
                ["Cases", value(q.cases)],
                ["Boxes", value(q.boxes)],
              ]),
          ["Full kegs", q.unspecifiedKegs ? "Unknown" : value(q.fullKegs)],
          [
            "Empty kegs to collect",
            q.unspecifiedKegs ? "Unknown" : value(emptyCollected),
          ],
          [
            "Full pallets",
            q.unspecifiedPallets ? "Unknown" : value(q.fullPallets),
          ],
          ...(q.individualUnits || summary.unknownCargoJobs
            ? [["Individual units", value(q.individualUnits ?? 0)]]
            : []),
          ...(q.emptyPallets ? [["Empty pallets", value(q.emptyPallets)]] : []),
          ...(q.emptyKegs
            ? [["Empty kegs (all stops)", value(q.emptyKegs)]]
            : []),
          ...(summary.unknownCargoJobs
            ? [["Jobs with load not supplied", summary.unknownCargoJobs]]
            : []),
          ...(q.unspecifiedKegs
            ? [["Kegs · contents unknown", q.unspecifiedKegs]]
            : []),
          ...(q.unspecifiedPallets
            ? [["Pallets · contents unknown", q.unspecifiedPallets]]
            : []),
        ].map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
        <div>
          <dt>Job weight (est.)</dt>
          <dd>
            {summary.weightState === "Known"
              ? summary.knownWeightKg + " kg"
              : summary.weightState === "Partially known"
                ? "Partially known · " + summary.knownWeightKg + " kg known"
                : "Unknown"}
          </dd>
        </div>
      </dl>
      {!compact && (
        <p className="panel-note">
          Job quantities, not peak vehicle load. No item weights, contents or
          vehicle specifications are assumed.
        </p>
      )}
    </section>
  );
}
