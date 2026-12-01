import "@testing-library/jest-dom/vitest";
import { afterEach, vi } from "vitest";
import { cleanup } from "@testing-library/react";
afterEach(cleanup);
Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
  value() {
    this.setAttribute("open", "");
  },
});
Object.defineProperty(HTMLDialogElement.prototype, "close", {
  value() {
    this.removeAttribute("open");
  },
});

// Existing interaction suites explicitly use a reducer fixture; production has no local fallback.
vi.mock("./useSharedWorkspace", async () => {
  const { useReducer } = await import("react");
  const { workspaceReducer, createWorkspaceState } =
    await import("./workspaceState");
  return {
    useSharedWorkspace: () => {
      const [state, dispatch] = useReducer(workspaceReducer, undefined, () =>
        createWorkspaceState(),
      );
      return { state, dispatch, ready: true, error: "", retry: async () => {} };
    },
  };
});
