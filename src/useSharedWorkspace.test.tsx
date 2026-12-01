import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchWorkspace, sendCommand, type ServerState } from "./apiClient";
import { useSharedWorkspace } from "./useSharedWorkspace";
import { localDateKey } from "./jobQueries";
vi.unmock("./useSharedWorkspace");
vi.mock("./apiClient", () => ({
  fetchWorkspace: vi.fn(),
  sendCommand: vi.fn(),
}));
const snapshot = (revision: number): ServerState => ({
  revision,
  jobs: [],
  routes: [],
  offRoute: [],
  requests: [],
  breweryProducts: [],
  breweries: [],
  drivers: [],
  message: "",
});
afterEach(() => {
  vi.resetAllMocks();
});
describe("shared database workspace", () => {
  it("waits for the API and never inserts demo jobs when unavailable", async () => {
    vi.mocked(fetchWorkspace).mockRejectedValue(new Error("API unavailable"));
    const { result } = renderHook(() => useSharedWorkspace());
    await waitFor(() => expect(result.current.error).toBe("API unavailable"));
    expect(result.current.ready).toBe(false);
    expect(result.current.state.jobs).toEqual([]);
  });
  it("pulls another tab's change on focus without remounting the workspace", async () => {
    vi.mocked(fetchWorkspace)
      .mockResolvedValueOnce(snapshot(1))
      .mockResolvedValueOnce(snapshot(2));
    const { result } = renderHook(() => useSharedWorkspace());
    await waitFor(() => expect(result.current.state.revision).toBe(1));
    act(() => window.dispatchEvent(new Event("focus")));
    await waitFor(() => expect(result.current.state.revision).toBe(2));
    expect(fetchWorkspace).toHaveBeenLastCalledWith(
      '"1"',
      expect.any(AbortSignal),
    );
  });
  it("acknowledges saves only after the server responds and reports failed saves", async () => {
    vi.mocked(fetchWorkspace).mockResolvedValue(snapshot(1));
    const { result } = renderHook(() => useSharedWorkspace());
    await waitFor(() => expect(result.current.ready).toBe(true));
    let resolve!: (data: ServerState) => void;
    vi.mocked(sendCommand).mockImplementationOnce(
      () =>
        new Promise((r) => {
          resolve = r;
        }),
    );
    let save!: Promise<boolean | void>;
    act(() => {
      save = Promise.resolve(
        result.current.dispatch({
          type: "createRoute",
          id: "r",
          date: "2035-03-14",
        }),
      );
    });
    await waitFor(() => expect(sendCommand).toHaveBeenCalledTimes(1));
    expect(result.current.state.revision).toBe(1);
    await act(async () => {
      resolve(snapshot(2));
      expect(await save).toBe(true);
    });
    vi.mocked(sendCommand).mockRejectedValueOnce(
      new Error("Conflict: review latest route"),
    );
    await act(async () => {
      expect(
        await result.current.dispatch({
          type: "createRoute",
          id: "r2",
          date: "2035-03-14",
        }),
      ).toBe(false);
    });
    expect(result.current.state.revision).toBe(2);
    expect(result.current.error).toContain("Conflict");
    expect(result.current.state.routes).toEqual([]);
  });
  it("uses the London calendar around summer midnight", () => {
    expect(localDateKey(new Date("2026-07-01T23:30:00Z"))).toBe("2026-07-02");
    expect(localDateKey(new Date("2026-01-01T23:30:00Z"))).toBe("2026-01-01");
  });
});
