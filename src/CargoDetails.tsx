import type { Job } from "./data";
import { lineName, packagingText, productForLine } from "./catalogue";
export function CargoDetails({ job }: { job: Job }) {
  return (
    <div className="cargo-details">
      {job.collectionDescription && (
        <p className="collection-description">
          <strong>Collection:</strong> {job.collectionDescription}
        </p>
      )}
      {!!job.items?.length && (
        <ul>
          {job.items.map((line) => (
            <li key={line.id}>
              <strong>{lineName(line)}</strong> · {line.quantity}{" "}
              {line.unit === "units" ? "individual units" : line.unit}
              <small>
                {packagingText(
                  line.packaging ?? productForLine(line)?.packaging,
                )}
                {line.contents && line.contents !== "Unspecified"
                  ? " · " + line.contents + " contents"
                  : ""}{" "}
                ·{" "}
                {line.weight?.verified
                  ? line.weight.kg + " kg verified total line weight"
                  : "Weight unknown" +
                    (line.weight ? " (supplied weight unverified)" : "")}
              </small>
              {line.notes && <small>{line.notes}</small>}
            </li>
          ))}
        </ul>
      )}
      {job.notes && <p>Notes: {job.notes}</p>}
    </div>
  );
}
