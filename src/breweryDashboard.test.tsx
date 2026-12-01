import { useReducer } from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BreweryPortal } from "./BreweryPortal";
import { breweryDashboard, breweryRequestStatus } from "./breweryQueries";
import { createWorkspaceState, workspaceReducer } from "./workspaceState";
import type { DeliveryRequest } from "./requestModels";
import { catalogueCustomers } from "./catalogue";
const today = "2030-01-20";
function request(
  id: string,
  status: DeliveryRequest["status"] = "New",
  breweryId = "alder",
  date = today,
): DeliveryRequest {
  return {
    id,
    brewery: catalogueCustomers.find((b) => b.id === breweryId)!,
    type: "Delivery",
    destinationName: id + " Demo Pub",
    address: "1 Fictional Lane",
    postcode: "E1 6AN",
    date,
    notes: "Use side entrance",
    status,
    history: [
      {
        status,
        at: "2030-01-01T10:00:00Z",
        actor: "Brewery",
        note: "Demo history note",
      },
    ],
    items: [
      {
        id: id + "-line",
        productId: "alder-pale-packaged",
        description: "Pale Ale",
        quantity: 5,
        unit: "cases",
        optionId: "alder-pale-packaged",
        packagingLabel: "Cases — unspecified size",
        packaging: { format: "Packaged", verification: "Unspecified" },
      },
    ],
  };
}
function fixture() {
  const s = createWorkspaceState([]);
  s.requests = [
    request("review"),
    request("changes", "Changes requested"),
    request("accepted", "Accepted", undefined, "2099-02-02"),
    request("rejected", "Rejected"),
    request("cancelled", "Accepted"),
    request("completed", "Accepted"),
    request("other", "New", "canal"),
  ];
  for (const id of ["cancelled", "completed"]) {
    s.jobs.push({
      id: "job-" + id,
      requestId: id,
      customer: { ...catalogueCustomers[0] },
      date: today,
      address: "1 Fictional Lane",
      postcode: "E1 6AN",
      type: "Delivery",
      driverId: "",
      status: id === "cancelled" ? "Cancelled" : "Completed",
    });
  }
  return s;
}
const nav = () =>
  within(screen.getByRole("navigation", { name: "Brewery navigation" }));
function renderPortal(state = fixture()) {
  const dispatch = vi.fn();
  const onOperations = vi.fn();
  const result = render(
    <BreweryPortal
      state={state}
      dispatch={dispatch}
      date={today}
      onOperations={onOperations}
    />,
  );
  return { ...result, dispatch, onOperations };
}
describe("brewery dashboard queries", () => {
  it("counts only brewery IDs once, reconciles terminal job states and never mutates shared order", () => {
    const s = fixture();
    s.requests.push({
      ...request("same-name", "New", "canal"),
      brewery: { id: "canal", name: "Alder Brewery" },
    });
    const original = s.requests.map((r) => r.id);
    const data = breweryDashboard(s, "alder", today);
    expect(data.total).toBe(6);
    expect(data.counts).toEqual({
      "Awaiting Review": 1,
      Accepted: 1,
      "Needs Changes": 1,
      Rejected: 1,
      Cancelled: 1,
      Completed: 1,
    });
    expect(Object.values(data.counts).reduce((a, b) => a + b, 0)).toBe(
      data.total,
    );
    expect(s.requests.map((r) => r.id)).toEqual(original);
  });
  it("upcoming contains only accepted future/today deliveries, excludes collections and terminal jobs, sorted by date", () => {
    const s = fixture();
    s.requests.push(
      request("past", "Accepted", undefined, "2020-01-01"),
      request("today", "Accepted"),
      { ...request("collection", "Accepted"), type: "Collection" },
    );
    expect(
      breweryDashboard(s, "alder", today).upcoming.map((r) => r.id),
    ).toEqual(["today", "accepted"]);
  });
  it("approval and operational progress remain separate, reopening returns the summary to accepted", () => {
    const s = fixture();
    const r = s.requests.find((r) => r.id === "cancelled")!;
    expect(breweryRequestStatus(r, s)).toBe("Cancelled");
    s.jobs[0].status = "Pending";
    expect(breweryRequestStatus(r, s)).toBe("Accepted");
    expect(r.status).toBe("Accepted");
    s.jobs[0].customer.id = "canal";
    s.jobs[0].status = "Cancelled";
    expect(breweryRequestStatus(r, s)).toBe("Accepted");
  });
  it("uses latest request history for recent ordering and handles empty accounts", () => {
    const s = fixture();
    s.requests[3].history.push({
      status: "Rejected",
      actor: "Operations",
      at: "2030-02-01T10:00:00Z",
    });
    expect(breweryDashboard(s, "alder", today).requests[0].id).toBe(
      "rejected",
    );
    expect(breweryDashboard(s, "meadow", today)).toMatchObject({
      requests: [],
      upcoming: [],
      total: 0,
    });
  });
});
describe("brewery dashboard interactions", () => {
  it("opens the homepage with real statistics, reconciled accessible chart and current-brewery recent rows", () => {
    renderPortal();
    expect(
      screen.getByRole("heading", { name: "Welcome, Alder Brewery" }),
    ).toBeInTheDocument();
    const stats = screen.getByRole("region", {
      name: "Brewery request statistics",
    });
    for (const label of ["Awaiting Review", "Accepted", "Needs Changes"])
      expect(
        within(stats).getByRole("article", { name: label }),
      ).toHaveTextContent("1");
    expect(
      within(stats).getByRole("article", { name: "Total Requests" }),
    ).toHaveTextContent("6");
    expect(
      screen.getByRole("img", {
        name: /6 requests. Awaiting Review: 1, Accepted: 1, Needs Changes: 1, Rejected: 1, Cancelled: 1, Completed: 1/,
      }),
    ).toBeInTheDocument();
    expect(screen.queryByText("other Demo Pub")).not.toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: "Upcoming accepted deliveries" }),
    ).toHaveTextContent("accepted Demo Pub");
    expect(screen.getByText(/need your attention/)).toBeInTheDocument();
  });
  it("switches breweries, clears detail and revision state and isolates all four views", async () => {
    const user = userEvent.setup();
    renderPortal();
    await user.click(
      screen.getByRole("button", { name: "View review Demo Pub" }),
    );
    expect(screen.getByRole("dialog")).toHaveTextContent("1 Fictional Lane");
    await user.click(
      screen.getByRole("button", { name: "Close brewery request details" }),
    );
    await user.selectOptions(
      screen.getByLabelText("Demo brewery account"),
      "canal",
    );
    expect(
      screen.getByRole("heading", { name: "Welcome, Canal Works" }),
    ).toBeInTheDocument();
    expect(screen.getByText("other Demo Pub")).toBeInTheDocument();
    expect(screen.queryByText("review Demo Pub")).not.toBeInTheDocument();
    await user.click(nav().getByRole("button", { name: "Request Delivery" }));
    expect(screen.getByLabelText("Request product 1")).toHaveTextContent(
      "Canal Session IPA",
    );
    expect(screen.getByLabelText("Request product 1")).not.toHaveTextContent(
      "Pale Ale",
    );
    await user.click(nav().getByRole("button", { name: "My Products" }));
    await user.click(screen.getByText("Manage my demo product catalogue"));
    expect(
      screen.getByRole("button", { name: "Edit Canal Session IPA" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Edit Pale Ale" }),
    ).not.toBeInTheDocument();
  });
  it("shows full details and history, restores focus, and uses existing revision workflow", async () => {
    const user = userEvent.setup();
    renderPortal();
    const view = screen.getByRole("button", { name: "View changes Demo Pub" });
    await user.click(view);
    const dialog = screen.getByRole("dialog", {
      name: "Brewery request details",
    });
    for (const text of [
      "Use side entrance",
      "Demo history note",
      "5 cases",
      "Cases — unspecified size",
    ])
      expect(dialog).toHaveTextContent(text);
    expect(dialog).toHaveTextContent("Current status: Needs Changes");
    await user.keyboard("{Escape}");
    fireEvent(dialog, new Event("cancel", { bubbles: false }));
    expect(view).toHaveFocus();
    await user.click(view);
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: /Revise request/,
      }),
    );
    expect(
      screen.getByRole("heading", { name: "Revise request" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Destination address")).toHaveValue(
      "1 Fictional Lane",
    );
    expect(
      screen.getByRole("button", { name: "Resubmit request" }),
    ).toBeInTheDocument();
  });
  it("keeps rejected, cancelled and completed records accessible in My Requests", async () => {
    const user = userEvent.setup();
    renderPortal();
    await user.click(screen.getByRole("button", { name: "View All Requests" }));
    for (const status of ["Rejected", "Cancelled", "Completed"]) {
      await user.selectOptions(screen.getByLabelText("Request status"), status);
      const region = screen.getByRole("region", { name: "My requests" });
      expect(within(region).getAllByRole("row")).toHaveLength(2);
      expect(region).toHaveTextContent(status);
    }
  });
  it("primary and quick actions navigate, responsive menu closes after selection", async () => {
    const user = userEvent.setup();
    renderPortal(createWorkspaceState([]));
    const toggle = screen.getByRole("button", { name: "Brewery menu" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    await user.click(nav().getByRole("button", { name: "My Requests" }));
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText("No requests to show")).toBeInTheDocument();
    await user.click(nav().getByRole("button", { name: "Dashboard" }));
    await user.click(
      screen.getByRole("button", { name: /Request a Delivery or Collection/ }),
    );
    expect(screen.getByLabelText("Full UK postcode")).toBeInTheDocument();
    await user.click(nav().getByRole("button", { name: "Dashboard" }));
    await user.click(
      screen.getByRole("button", { name: /Manage my products.*Add/ }),
    );
    expect(
      screen.getByRole("region", { name: "My products" }),
    ).toBeInTheDocument();
    await user.click(nav().getByRole("button", { name: "Dashboard" }));
    await user.click(
      screen.getByRole("button", { name: /Request a new delivery.*Send/ }),
    );
    expect(
      screen.getByRole("button", { name: "Submit new request" }),
    ).toBeInTheDocument();
  });
  it("submits to the shared reducer then dashboard updates after approval without duplicate request counts", async () => {
    const user = userEvent.setup();
    function Harness() {
      const [state, dispatch] = useReducer(
        workspaceReducer,
        createWorkspaceState([]),
      );
      return (
        <>
          <BreweryPortal
            state={state}
            dispatch={dispatch}
            date={today}
            onOperations={vi.fn()}
          />
          <button
            onClick={() =>
              dispatch({
                type: "reviewRequest",
                id: state.requests[0].id,
                status: "Accepted",
                at: "2030-01-01T12:00:00Z",
              })
            }
          >
            Test operations approval
          </button>
          <output aria-label="Active job count">{state.jobs.length}</output>
        </>
      );
    }
    render(<Harness />);
    await user.click(
      screen.getByRole("button", { name: /Request a Delivery or Collection/ }),
    );
    await user.type(
      screen.getByLabelText("Destination address"),
      "New Fixture Pub",
    );
    await user.type(screen.getByLabelText("Full UK postcode"), "E1 6AN");
    await user.click(
      screen.getByRole("button", { name: "Submit new request" }),
    );
    expect(
      screen.getByRole("region", { name: "My requests" }),
    ).toHaveTextContent("New Fixture Pub");
    expect(screen.getByLabelText("Active job count")).toHaveTextContent("0");
    await user.click(nav().getByRole("button", { name: "Dashboard" }));
    expect(
      screen.getByRole("region", { name: "Recent requests" }),
    ).toHaveTextContent("New Fixture Pub");
    expect(
      screen.getByRole("article", { name: "Awaiting Review" }),
    ).toHaveTextContent("1");
    await user.click(
      screen.getByRole("button", { name: "Test operations approval" }),
    );
    expect(screen.getByRole("article", { name: "Accepted" })).toHaveTextContent(
      "1",
    );
    expect(
      screen.getByRole("article", { name: "Awaiting Review" }),
    ).toHaveTextContent("0");
    expect(
      screen.getByRole("article", { name: "Total Requests" }),
    ).toHaveTextContent("1");
    expect(screen.getByLabelText("Active job count")).toHaveTextContent("1");
  });
  it("upcoming entries open the matching request", async () => {
    const user = userEvent.setup();
    renderPortal();
    await user.click(
      within(
        screen.getByRole("region", { name: "Upcoming accepted deliveries" }),
      ).getByRole("button", { name: /2099-02-02 accepted Demo Pub/ }),
    );
    expect(screen.getByRole("dialog")).toHaveTextContent("2099-02-02");
  });
});
