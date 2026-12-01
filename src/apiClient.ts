import type { WorkspaceState } from "./requestModels";
import type { WorkspaceAction } from "./workspaceState";
import type { Customer, Driver } from "./data";
export interface ServerState extends WorkspaceState {
  revision: number;
  breweries: Customer[];
  drivers: (Driver & { active?: boolean })[];
}
const base = import.meta.env.VITE_API_BASE_URL || "/api";
export async function fetchWorkspace(
  etag?: string,
  signal?: AbortSignal,
): Promise<ServerState | null> {
  const r = await fetch(base + "/workspace", {
    signal,
    headers: etag ? { "If-None-Match": etag } : {},
  });
  if (r.status === 304) return null;
  if (!r.ok)
    throw new Error(
      "Shared API unavailable. Your last known data may be out of date.",
    );
  const data = await r.json();
  if (
    !Array.isArray(data.jobs) ||
    !Array.isArray(data.requests) ||
    !Number.isSafeInteger(data.revision)
  )
    throw new Error("Invalid API response. Nothing was saved.");
  return data;
}
export async function sendCommand(
  action: WorkspaceAction,
  id: string,
): Promise<ServerState> {
  const r = await fetch(base + "/commands", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Command-ID": id },
    body: JSON.stringify(action),
  });
  if (!r.ok) {
    const body = await r.json().catch(() => ({}));
    throw new Error(
      body.error ||
        "The API could not save this change. Your draft is retained.",
    );
  }
  return r.json();
}
