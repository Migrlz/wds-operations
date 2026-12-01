import { useCallback, useEffect, useRef, useState } from "react";
import { fetchWorkspace, sendCommand, type ServerState } from "./apiClient";
import type { WorkspaceAction, WorkspaceDispatch } from "./workspaceState";
import { drivers } from "./data";
import { catalogueCustomers } from "./catalogue";
const empty: ServerState = {
  jobs: [],
  routes: [],
  offRoute: [],
  requests: [],
  breweryProducts: [],
  message: "",
  revision: -1,
  breweries: [],
  drivers: [],
};
export function useSharedWorkspace() {
  const [state, setState] = useState<ServerState>(empty),
    [ready, setReady] = useState(false),
    [error, setError] = useState("");
  const retries = useRef(new Map<string, string>());
  const current = useRef(state),
    epoch = useRef(0),
    refresh = useRef<() => Promise<void>>(async () => {}),
    queue = useRef(Promise.resolve());
  const install = useCallback((data: ServerState) => {
    if (data.revision < current.current.revision) return;
    current.current = data;
    if (data.drivers.length) drivers.splice(0, drivers.length, ...data.drivers);
    if (data.breweries.length)
      catalogueCustomers.splice(
        0,
        catalogueCustomers.length,
        ...data.breweries,
      );
    setState(data);
    setReady(true);
  }, []);
  useEffect(() => {
    let alive = true,
      busy = false;
    const abort = new AbortController();
    const pull = async () => {
      if (busy || !alive) return;
      busy = true;
      const began = epoch.current;
      try {
        const data = await fetchWorkspace(
          current.current.revision < 0
            ? undefined
            : `"${current.current.revision}"`,
          abort.signal,
        );
        if (alive && began === epoch.current) {
          if (data) install(data);
          setError("");
        }
      } catch (e) {
        if (alive && !(e instanceof DOMException && e.name === "AbortError"))
          setError(e instanceof Error ? e.message : "Connection failed");
      } finally {
        busy = false;
      }
    };
    refresh.current = pull;
    void pull();
    const timer = window.setInterval(() => {
      if (document.visibilityState !== "hidden") void pull();
    }, 3000);
    const focus = () => void pull();
    window.addEventListener("focus", focus);
    document.addEventListener("visibilitychange", focus);
    return () => {
      alive = false;
      abort.abort();
      window.clearInterval(timer);
      window.removeEventListener("focus", focus);
      document.removeEventListener("visibilitychange", focus);
    };
  }, [install]);
  const dispatch = useCallback<WorkspaceDispatch>(
    (action) => {
      const a = { ...action };
      const st = current.current;
      let entity: { version?: number } | undefined;
      switch (a.type) {
        case "reviewRequest":
          entity = st.requests.find((r) => r.id === a.id);
          break;
        case "setJobCharge":
        case "cancel":
        case "reopen":
        case "offRoute":
        case "clearOffRoute":
          entity = st.jobs.find((j) => j.id === a.jobId);
          break;
        case "commitRoute":
          if (a.editing) entity = st.routes.find((r) => r.id === a.id);
          break;
        case "routeStatus":
        case "renameRoute":
        case "routeDriver":
        case "toggleJob":
        case "bulk":
        case "clearGroup":
        case "reorder":
          entity = st.routes.find((r) => r.id === a.routeId);
          break;
        case "archiveBreweryProduct":
          entity = st.breweryProducts.find((p) => p.id === a.id);
          break;
      }
      if (a.expectedVersion === undefined && entity?.version !== undefined)
        a.expectedVersion = entity.version;
      const payload = JSON.stringify(a);
      const id = retries.current.get(payload) ?? crypto.randomUUID();
      retries.current.set(payload, id);
      let result = false;
      const work = queue.current.then(async () => {
        epoch.current++;
        try {
          const data = await sendCommand(a as WorkspaceAction, id);
          install(data);
          retries.current.delete(payload);
          setError("");
          result = true;
        } catch (e) {
          setError(
            e instanceof Error ? e.message : "Save failed. Nothing was saved.",
          );
          setState((old) => ({
            ...old,
            message:
              "Save could not be confirmed. Review the latest server data before retrying; your draft is retained.",
          }));
        } finally {
          epoch.current++;
        }
      });
      queue.current = work.catch(() => {});
      return work.then(() => result);
    },
    [install],
  );
  return { state, dispatch, ready, error, retry: () => refresh.current() };
}
