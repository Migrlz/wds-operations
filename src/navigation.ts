export type WorkspacePage = "dashboard" | "routes" | "deliveries" | "brewery";
export function pageFromHash(): WorkspacePage {
  const value = window.location.hash.slice(1);
  return value === "routes" || value === "deliveries" || value === "brewery"
    ? value
    : "dashboard";
}
