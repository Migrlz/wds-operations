import { beforeEach, it, expect, vi } from "vitest";
import { useReducer, useState } from "react";
import { render, screen, within, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
vi.mock("./PostcodeMap", () => ({
  PostcodeMap: ({
    onDistrictClick,
    planningGroups = [],
    visibleRouteIds = [],
  }: {
    onDistrictClick?: (d: string) => void;
    planningGroups?: string[];
    visibleRouteIds?: string[];
  }) => (
    <section aria-label="Map scope">
      <button onClick={() => onDistrictClick?.("E1")}>Map E1</button>
      <button onClick={() => onDistrictClick?.("WC1V")}>Map WC1V</button>
      <output aria-label="Selected map areas">
        {planningGroups.join(",")}
      </output>
      <span>{visibleRouteIds.length} visible assignments</span>
    </section>
  ),
}));
import App from "./App";
import { RoutePlanner } from "./RoutePlanner";
import { initialJobs, type Job } from "./data";
import { operationsReducer } from "./operations";
import type { OperationsState } from "./routeModels";
const date = initialJobs[0].date;
const delivery: Job = {
  ...initialJobs[0],
  id: "a",
  status: "Pending",
  driverId: "",
  notes: "Use the side entrance",
  items: [
    { id: "p1", productId: "alder-pale-packaged", quantity: 4, unit: "cases" },
    {
      id: "p2",
      description: "Return trays",
      quantity: 2,
      unit: "boxes",
      notes: "Keep dry",
    },
  ],
};
const collection: Job = {
  ...initialJobs[4],
  id: "b",
  postcode: "E1 5AB",
  address: "2 Fictional Collection Lane",
  notes: "Collect empty containers",
};
const second: Job = {
  ...initialJobs[3],
  id: "c",
  status: "Pending",
  driverId: "",
};
function Fixture({ jobs = [delivery, collection, second] }: { jobs?: Job[] }) {
  const [state, dispatch] = useReducer(operationsReducer, {
    jobs,
    routes: [],
    offRoute: [],
    message: "",
  } as OperationsState);
  const [groups, setGroups] = useState<string[]>([]);
  const [selected, setSelected] = useState("");
  return (
    <>
      <RoutePlanner
        state={state}
        dispatch={dispatch}
        date={date}
        onDateChange={() => {}}
        groups={groups}
        onGroupsChange={setGroups}
        selectedRouteId={selected}
        onSelectRoute={setSelected}
        confirm={(confirmation) => confirmation.onConfirm("")}
        onCancel={(job) =>
          dispatch({
            type: "cancel",
            jobId: job.id,
            reason: "Demo cancellation",
            at: "2026-10-26T12:00:00Z",
          })
        }
        onReopen={(job) => dispatch({ type: "reopen", jobId: job.id })}
      />
      <output aria-label="Saved state">{JSON.stringify(state)}</output>
      <button
        onClick={() =>
          dispatch({
            type: "addJob",
            job: {
              ...second,
              id: "late",
              customer: { id: "late", name: "Late sample" },
              postcode: "NW10 7AA",
            },
          })
        }
      >
        Add late sample
      </button>
    </>
  );
}
const tile = (g: string) => screen.getByRole("button", { name: "Select " + g });
const preview = () =>
  screen.getByRole("region", { name: "Assignment preview" });
const routes = () => screen.getByRole("region", { name: "Today's Routes" });
const saved = (): OperationsState =>
  JSON.parse(screen.getByLabelText("Saved state").textContent!);
const saveButton = () =>
  screen.getByRole("button", { name: "Save Driver Assignment" });
async function setup(jobs?: Job[]) {
  render(<Fixture jobs={jobs} />);
  const user = userEvent.setup();
  return user;
}
async function driver(user: ReturnType<typeof userEvent.setup>, id = "d1") {
  await user.selectOptions(screen.getByLabelText("Route driver"), id);
}
async function saveE1(user: ReturnType<typeof userEvent.setup>) {
  await driver(user);
  await user.click(tile("E1"));
  await user.click(saveButton());
}
const rowButton = () =>
  within(routes()).getByRole("button", { name: /London route 1/ });
beforeEach(() => {
  window.location.hash = "";
});
it("requires a driver before tile, individual or map assignment and removes the old controls", async () => {
  const user = await setup();
  expect(tile("E1")).toBeDisabled();
  expect(saveButton()).toBeDisabled();
  await user.click(screen.getByRole("button", { name: "Map E1" }));
  expect(preview()).not.toHaveTextContent("Alder Brewery");
  await user.click(screen.getByRole("button", { name: "Show jobs in E1" }));
  expect(
    screen.getByRole("checkbox", { name: /Include Alder Brewery/ }),
  ).toBeDisabled();
  expect(
    screen.queryByRole("button", { name: "Generate Route" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: /Add all/ }),
  ).not.toBeInTheDocument();
  await driver(user);
  await user.click(tile("E1"));
  expect(preview()).toHaveTextContent("Alder Brewery");
  expect(saveButton()).toBeEnabled();
  expect(saved().routes).toEqual([]);
});
it("a postcode adds all eligible deliveries and collections, preserving full postcodes and excluding cancelled, completed and other dates", async () => {
  const user = await setup([
    delivery,
    collection,
    { ...delivery, id: "cancelled", status: "Cancelled" },
    { ...delivery, id: "done", status: "Completed" },
    { ...delivery, id: "tomorrow", date: "2035-01-01" },
  ]);
  await driver(user);
  await user.click(tile("E1"));
  const group = within(preview()).getByRole("region", {
    name: "E1 assignment jobs",
  });
  expect(group).toHaveTextContent("2 jobs");
  expect(group).toHaveTextContent("E1 6AN");
  expect(group).toHaveTextContent("E1 5AB");
  expect(group).toHaveTextContent("Delivery");
  expect(group).toHaveTextContent("Collection");
  expect(
    within(preview()).getAllByRole("button", { name: /from assignment/ }),
  ).toHaveLength(2);
  await user.click(saveButton());
  expect(saved().routes[0].stops.map((s) => s.jobId)).toEqual(["a", "b"]);
});
it("groups the preview by real outward district and displays every product line and notes indicator", async () => {
  const user = await setup();
  await driver(user);
  await user.click(tile("E1"));
  await user.click(tile("N1"));
  expect(
    within(preview()).getByRole("region", { name: "N1 assignment jobs" }),
  ).toHaveTextContent("Foundry Brewing");
  expect(preview()).toHaveTextContent("4 × Pale Ale");
  expect(preview()).toHaveTextContent("2 × Return trays");
  await user.click(within(preview()).getAllByText("Notes / instructions")[0]);
  expect(preview()).toHaveTextContent("Use the side entrance");
  expect(preview()).toHaveTextContent("Keep dry");
});
it("X removal returns an unsaved job to its normal postcode controls and allows adding it again", async () => {
  const user = await setup();
  await driver(user);
  await user.click(tile("E1"));
  await user.click(
    within(preview()).getByRole("button", {
      name: "Remove Alder Brewery E1 6AN from assignment",
    }),
  );
  expect(preview()).not.toHaveTextContent("Alder Brewery");
  expect(tile("E1")).toHaveTextContent("1 available");
  const include = screen.getByRole("checkbox", {
    name: "Include Alder Brewery E1 6AN",
  });
  expect(include).not.toBeChecked();
  expect(include).toBeEnabled();
  expect(saved().jobs[0].status).toBe("Pending");
  expect(saved().routes).toEqual([]);
  await user.click(include);
  expect(preview()).toHaveTextContent("Alder Brewery");
  expect(
    screen.queryByRole("button", { name: /Restore/ }),
  ).not.toBeInTheDocument();
  expect(screen.queryByText("Removed Jobs")).not.toBeInTheDocument();
});
it("toggles a selected postcode off and on through map and tiles without duplication", async () => {
  const user = await setup();
  await driver(user);
  await user.click(screen.getByRole("button", { name: "Map E1" }));
  expect(tile("E1")).toHaveAttribute("aria-pressed", "true");
  await user.click(tile("E1"));
  expect(preview()).not.toHaveTextContent("Alder Brewery");
  await user.click(tile("E1"));
  await user.click(saveButton());
  expect(saved().routes[0].stops).toHaveLength(2);
});
it("saves one assignment with a stable route row and clears the draft", async () => {
  const user = await setup();
  await driver(user);
  await user.click(tile("E1"));
  await user.dblClick(saveButton());
  expect(saved().routes).toHaveLength(1);
  expect(routes()).toHaveTextContent("Alex Morgan");
  expect(routes()).toHaveTextContent("E1");
  expect(preview()).not.toHaveTextContent("Alder Brewery");
  expect(saveButton()).toBeDisabled();
  expect(
    screen.queryByRole("button", { name: "Select E1" }),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole("region", { name: "Planning progress" }),
  ).toHaveTextContent("0 collections waiting");
});
it("clicking a route row expands and collapses inline without editing or navigation", async () => {
  const user = await setup();
  await saveE1(user);
  const button = rowButton();
  const before = JSON.stringify(saved());
  if (button.getAttribute("aria-expanded") === "true") await user.click(button);
  expect(button).toHaveAttribute("aria-expanded", "false");
  expect(
    within(routes()).queryByRole("button", { name: "Edit Assignment" }),
  ).not.toBeInTheDocument();
  await user.click(within(routes()).getAllByRole("row")[1]);
  expect(button).toHaveAttribute("aria-expanded", "true");
  expect(
    within(routes()).getByRole("region", { name: "London route 1 details" }),
  ).toHaveTextContent("2 Fictional Collection Lane");
  expect(preview()).not.toHaveTextContent("Alder Brewery");
  expect(JSON.stringify(saved())).toBe(before);
  expect(window.location.hash).not.toBe("#drivers");
  await user.click(button);
  expect(button).toHaveAttribute("aria-expanded", "false");
});
it("map visibility is independent of inline expansion and saved membership", async () => {
  const user = await setup();
  await saveE1(user);
  const before = saved().routes;
  const expanded = rowButton().getAttribute("aria-expanded");
  const checkbox = within(routes()).getByRole("checkbox", {
    name: "Show London route 1 on map",
  });
  expect(checkbox).toBeChecked();
  await user.click(checkbox);
  expect(checkbox).not.toBeChecked();
  expect(rowButton()).toHaveAttribute("aria-expanded", expanded!);
  expect(saved().routes).toEqual(before);
});
async function edit(user: ReturnType<typeof userEvent.setup>) {
  if (rowButton().getAttribute("aria-expanded") !== "true")
    await user.click(rowButton());
  await user.click(
    within(routes()).getByRole("button", { name: "Edit Assignment" }),
  );
}
it("Edit Assignment stages removal and driver changes and saves the same route", async () => {
  const user = await setup();
  await saveE1(user);
  const original = saved().routes[0];
  await edit(user);
  await user.click(
    within(preview()).getByRole("button", {
      name: "Remove Alder Brewery E1 6AN from assignment",
    }),
  );
  expect(
    screen.getByRole("region", { name: "E1 available jobs" }),
  ).toHaveTextContent("Removal pending save");
  expect(saved().routes[0]).toEqual(original);
  expect(tile("E1")).toHaveTextContent("0 unassigned");
  await driver(user, "d2");
  await user.click(screen.getByRole("button", { name: "Save Changes" }));
  expect(saved().routes).toHaveLength(1);
  expect(saved().routes[0]).toMatchObject({ id: original.id, driverId: "d2" });
  expect(saved().routes[0].stops.map((s) => s.jobId)).toEqual(["b"]);
  expect(saved().jobs.find((j) => j.id === "a")).toMatchObject({
    status: "Pending",
    charge: 85,
    items: delivery.items,
  });
  expect(tile("E1")).toHaveTextContent("1 unassigned");
});
it("Cancel Editing preserves the original assignment, driver, order, products and charge", async () => {
  const user = await setup();
  await saveE1(user);
  const original = saved().routes[0];
  await edit(user);
  await driver(user, "d2");
  await user.click(
    within(preview()).getByRole("button", {
      name: "Remove Alder Brewery E1 6AN from assignment",
    }),
  );
  await user.click(screen.getByRole("button", { name: "Cancel Editing" }));
  expect(saved().routes[0]).toEqual(original);
  expect(saved().jobs[0].items).toEqual(delivery.items);
  expect(saved().jobs[0].charge).toBe(85);
  expect(preview()).not.toHaveTextContent("Alder Brewery");
});
it("can save removal of the final job without cancelling it", async () => {
  const user = await setup([delivery]);
  await saveE1(user);
  await edit(user);
  await user.click(
    within(preview()).getByRole("button", {
      name: "Remove Alder Brewery E1 6AN from assignment",
    }),
  );
  await user.click(screen.getByRole("button", { name: "Save Changes" }));
  expect(saved().routes).toHaveLength(1);
  expect(saved().routes[0].stops).toHaveLength(0);
  expect(saved().jobs[0].status).toBe("Pending");
  expect(tile("E1")).toHaveTextContent("1 available");
});
it("keeps partially assigned postcodes visible with exact remaining counts", async () => {
  const user = await setup();
  await driver(user);
  await user.click(tile("E1"));
  await user.click(
    within(preview()).getByRole("button", {
      name: "Remove Meadow Brewery E1 5AB from assignment",
    }),
  );
  await user.click(saveButton());
  expect(tile("E1")).toHaveTextContent("1 unassigned");
  expect(tile("E1")).toHaveTextContent("Partially assigned");
  await user.click(tile("E1"));
  expect(preview()).toHaveTextContent("Meadow Brewery");
  expect(preview()).not.toHaveTextContent("Alder Brewery");
});
it("does not let another driver select jobs on an active saved assignment", async () => {
  const user = await setup();
  await saveE1(user);
  await driver(user, "d2");
  await user.click(screen.getByRole("checkbox", { name: "Show Assigned" }));
  await user.click(tile("E1"));
  expect(preview()).not.toHaveTextContent("Alder Brewery");
  const include = screen.getByRole("checkbox", {
    name: "Include Alder Brewery E1 6AN",
  });
  expect(include).toBeDisabled();
  expect(saveButton()).toBeDisabled();
  expect(saved().routes).toHaveLength(1);
});
it("keeps off-route collections in the separate advanced option and excludes them from new assignments", async () => {
  const user = await setup();
  await user.click(screen.getByText("Advanced · Off-route collections"));
  await user.selectOptions(
    screen.getByLabelText("Off-route driver for Meadow Brewery E1 5AB"),
    "d2",
  );
  expect(saved().offRoute).toHaveLength(1);
  await driver(user);
  await user.click(tile("E1"));
  expect(preview()).toHaveTextContent("Alder Brewery");
  expect(preview()).not.toHaveTextContent("Meadow Brewery");
  expect(
    screen.getByRole("checkbox", { name: "Include Meadow Brewery E1 5AB" }),
  ).toBeDisabled();
});
it("retains product-level loading manifests from inline route details", async () => {
  const user = await setup();
  await saveE1(user);
  if (rowButton().getAttribute("aria-expanded") !== "true")
    await user.click(rowButton());
  await user.click(
    within(routes()).getByRole("button", { name: "Loading Manifest" }),
  );
  const dialog = screen.getByRole("dialog");
  expect(dialog).toHaveTextContent("Pale Ale");
  expect(dialog).toHaveTextContent("Return trays");
  expect(dialog).toHaveTextContent("Collection");
  expect(dialog).toHaveTextContent("Unknown");
  await user.click(
    screen.getByRole("button", { name: "Close loading manifest" }),
  );
  expect(saved().routes[0].stops).toHaveLength(2);
});
it("new jobs wait without changing saved routes until explicitly added and saved", async () => {
  const user = await setup();
  await saveE1(user);
  const original = saved().routes[0];
  await user.click(screen.getByRole("button", { name: "Add late sample" }));
  expect(tile("NW10")).toHaveTextContent("1 unassigned");
  expect(saved().routes[0]).toEqual(original);
  await edit(user);
  await user.click(tile("NW10"));
  expect(preview()).toHaveTextContent("Late sample");
  expect(saved().routes[0]).toEqual(original);
  await user.click(screen.getByRole("button", { name: "Save Changes" }));
  expect(saved().routes[0].id).toBe(original.id);
  expect(saved().routes[0].stops.map((s) => s.jobId)).toEqual([
    "a",
    "b",
    "late",
  ]);
  expect(saved().routes[0].stops[0].id).toBe(original.stops[0].id);
});
it("searches empty and parent postcode areas and preserves true district groups in the preview", async () => {
  const user = await setup([
    { ...delivery, postcode: "WC1V 6AB" },
    { ...collection, postcode: "WC1A 1AA" },
  ]);
  await driver(user);
  await user.type(screen.getByLabelText("Postcode search"), "WC1");
  await user.click(screen.getByRole("button", { name: "Map WC1V" }));
  expect(tile("WC1")).toHaveAttribute("aria-pressed", "true");
  expect(
    within(preview()).getByRole("region", { name: "WC1V assignment jobs" }),
  ).toBeInTheDocument();
  expect(
    within(preview()).getByRole("region", { name: "WC1A assignment jobs" }),
  ).toBeInTheDocument();
  await user.clear(screen.getByLabelText("Postcode search"));
  await user.type(screen.getByLabelText("Postcode search"), "NW10");
  await user.click(tile("NW10"));
  expect(
    screen.getByText("No eligible jobs in this postcode."),
  ).toBeInTheDocument();
});
it("keeps individual exclusions across tabs and offers ordinary addition again", async () => {
  const user = await setup();
  await driver(user);
  await user.click(tile("E1"));
  await user.click(
    within(preview()).getByRole("button", {
      name: "Remove Alder Brewery E1 6AN from assignment",
    }),
  );
  await user.click(screen.getByRole("button", { name: "London map" }));
  await user.click(
    screen.getByRole("button", { name: /Assignment preview \(/ }),
  );
  expect(preview()).not.toHaveTextContent("Alder Brewery");
  await user.click(screen.getByRole("button", { name: "Postcodes" }));
  await user.click(
    screen.getByRole("checkbox", { name: "Include Alder Brewery E1 6AN" }),
  );
  expect(preview()).toHaveTextContent("Alder Brewery");
});
it("keeps optional manual order controls local and preserves that order on save", async () => {
  const user = await setup();
  await driver(user);
  await user.click(tile("E1"));
  await user.click(within(preview()).getByText("Load totals & advanced order"));
  await user.click(screen.getByRole("button", { name: "Move Meadow Brewery up" }));
  expect(saved().routes).toEqual([]);
  await user.click(saveButton());
  expect(saved().routes[0].stops.map((s) => s.jobId)).toEqual(["b", "a"]);
});
it("filters waiting work without changing saved assignments and Show Assigned reveals covered areas", async () => {
  const user = await setup();
  await saveE1(user);
  const before = saved().routes;
  await user.click(
    screen.getByRole("button", { name: "Review remaining work" }),
  );
  expect(tile("N1")).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Select E1" }),
  ).not.toBeInTheDocument();
  await user.click(
    screen.getByRole("button", { name: "Review remaining work" }),
  );
  await user.click(screen.getByRole("checkbox", { name: "Show Assigned" }));
  expect(tile("E1")).toHaveTextContent("Fully assigned");
  expect(saved().routes).toEqual(before);
});
it("cancelled jobs remain unselectable and can be shown and explicitly reopened", async () => {
  const user = await setup([{ ...delivery, status: "Cancelled" }]);
  await driver(user);
  expect(
    screen.queryByRole("button", { name: "Select E1" }),
  ).not.toBeInTheDocument();
  await user.click(screen.getByRole("checkbox", { name: "Show Cancelled" }));
  await user.click(screen.getByRole("button", { name: "Show jobs in E1" }));
  expect(
    screen.getByRole("checkbox", { name: "Include Alder Brewery E1 6AN" }),
  ).toBeDisabled();
  await user.click(screen.getByRole("button", { name: "Reopen job" }));
  expect(saved().jobs[0].status).toBe("Pending");
  expect(preview()).not.toHaveTextContent("Alder Brewery");
  await user.click(tile("E1"));
  expect(preview()).toHaveTextContent("Alder Brewery");
});
it("flags dispatched edits and preserves cancellation confirmation, history and charge recalculation in App", async () => {
  render(<App />);
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Routes & Zones" }));
  await driver(user);
  await user.click(tile("E1"));
  await user.click(saveButton());
  if (rowButton().getAttribute("aria-expanded") !== "true")
    await user.click(rowButton());
  await user.selectOptions(
    screen.getByLabelText("Status for London route 1"),
    "Dispatched",
  );
  expect(screen.getByRole("dialog")).toHaveTextContent(
    "No driver instructions",
  );
  await user.click(screen.getByRole("button", { name: "Mark Dispatched" }));
  await edit(user);
  await user.click(screen.getByRole("button", { name: "Show jobs in E1" }));
  await user.click(
    within(screen.getByRole("region", { name: "E1 available jobs" })).getByRole(
      "button",
      { name: "Cancel job" },
    ),
  );
  await user.type(
    screen.getByRole("textbox", { name: /reason/i }),
    "Demo cancellation",
  );
  await user.click(
    within(screen.getByRole("dialog")).getByRole("button", {
      name: "Cancel job",
    }),
  );
  expect(routes()).toHaveTextContent("Redispatch required");
  await user.click(screen.getByRole("button", { name: "Dashboard" }));
  expect(screen.getByRole("table")).toHaveTextContent("Demo cancellation");
  expect(screen.getByText("£700.00")).toBeInTheDocument();
});
it("dashboard map navigation preserves date and inspection area but still requires driver-first selection", async () => {
  render(<App />);
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Map E1" }));
  expect(tile("E1")).toBeDisabled();
  expect(preview()).not.toHaveTextContent("Alder Brewery");
  await driver(user);
  expect(tile("E1")).toHaveAttribute("aria-pressed", "false");
  await user.click(tile("E1"));
  expect(preview()).toHaveTextContent("Alder Brewery");
});
it("date changes discard unsaved edits while retaining assignments on their original day", async () => {
  render(<App />);
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Routes & Zones" }));
  await driver(user);
  await user.click(tile("E1"));
  await user.click(saveButton());
  const current = (screen.getByLabelText("Planning date") as HTMLInputElement)
    .value;
  fireEvent.change(screen.getByLabelText("Planning date"), {
    target: { value: "2035-01-01" },
  });
  expect(routes()).not.toHaveTextContent("London route 1");
  expect(
    screen.getByRole("region", { name: "Planning progress" }),
  ).toHaveTextContent("0 jobs need assignment");
  fireEvent.change(screen.getByLabelText("Planning date"), {
    target: { value: current },
  });
  expect(routes()).toHaveTextContent("London route 1");
  expect(tile("N1")).toBeDisabled();
});
it("cancelling a preview job removes its draft selection and reopening does not silently add it again", async () => {
  const user = await setup([delivery]);
  await driver(user);
  await user.click(tile("E1"));
  await user.click(
    within(screen.getByRole("region", { name: "E1 available jobs" })).getByRole(
      "button",
      { name: "Cancel job" },
    ),
  );
  expect(preview()).not.toHaveTextContent("Alder Brewery");
  expect(saveButton()).toBeDisabled();
  await user.click(screen.getByRole("checkbox", { name: "Show Cancelled" }));
  await user.click(screen.getByRole("button", { name: "Reopen job" }));
  expect(preview()).not.toHaveTextContent("Alder Brewery");
  expect(
    screen.getByRole("checkbox", { name: "Include Alder Brewery E1 6AN" }),
  ).not.toBeChecked();
  expect(saved().jobs[0]).toMatchObject({
    status: "Pending",
    items: delivery.items,
    charge: 85,
  });
});
it("clears W2 area intent and map selection when its last preview job is removed, then selects normally again", async () => {
  const w2 = { ...delivery, postcode: "W2 6BD" };
  const user = await setup([w2, second]);
  await driver(user);
  await user.click(tile("W2"));
  await user.click(tile("N1"));
  expect(screen.getByLabelText("Selected map areas")).toHaveTextContent(
    "W2,N1",
  );
  await user.click(
    within(preview()).getByRole("button", {
      name: "Remove Alder Brewery W2 6BD from assignment",
    }),
  );
  expect(tile("W2")).toHaveAttribute("aria-pressed", "false");
  expect(tile("W2")).not.toHaveClass("chosen");
  expect(tile("W2")).toHaveTextContent("1 available · 0 in preview");
  expect(tile("W2")).toHaveTextContent("Waiting");
  expect(screen.getByLabelText("Selected map areas")).toHaveTextContent(/^N1$/);
  expect(tile("N1")).toHaveAttribute("aria-pressed", "true");
  expect(saved().routes).toEqual([]);
  expect(saved().jobs[0]).toEqual(w2);
  await user.click(tile("W2"));
  expect(tile("W2")).toHaveAttribute("aria-pressed", "true");
  expect(preview()).toHaveTextContent("Alder Brewery");
  expect(
    screen.getByRole("checkbox", { name: "Include Alder Brewery W2 6BD" }),
  ).toBeChecked();
});
it("keeps a partially selected postcode highlighted until its final delivery or collection is removed", async () => {
  const user = await setup();
  await driver(user);
  await user.click(tile("E1"));
  await user.click(
    within(preview()).getByRole("button", {
      name: "Remove Alder Brewery E1 6AN from assignment",
    }),
  );
  expect(tile("E1")).toHaveAttribute("aria-pressed", "true");
  expect(tile("E1")).toHaveClass("chosen");
  expect(tile("E1")).toHaveTextContent("1 available · 1 in preview");
  expect(screen.getByLabelText("Selected map areas")).toHaveTextContent(/^E1$/);
  expect(preview()).toHaveTextContent("Meadow Brewery");
  await user.click(
    screen.getByRole("checkbox", { name: "Include Meadow Brewery E1 5AB" }),
  );
  expect(tile("E1")).toHaveAttribute("aria-pressed", "false");
  expect(tile("E1")).toHaveTextContent("2 available · 0 in preview");
  expect(screen.getByLabelText("Selected map areas")).toBeEmptyDOMElement();
  expect(saved().jobs.map((job) => job.status)).toEqual([
    "Pending",
    "Pending",
    "Pending",
  ]);
  await user.click(tile("E1"));
  expect(
    within(preview()).getAllByRole("button", { name: /from assignment/ }),
  ).toHaveLength(2);
});
it("keeps WC1 selected while a job in another real WC1 subdivision remains", async () => {
  const user = await setup([
    { ...delivery, postcode: "WC1V 6AB" },
    { ...collection, postcode: "WC1A 1AA" },
  ]);
  await driver(user);
  await user.click(tile("WC1"));
  await user.click(
    within(preview()).getByRole("button", {
      name: "Remove Alder Brewery WC1V 6AB from assignment",
    }),
  );
  expect(tile("WC1")).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByLabelText("Selected map areas")).toHaveTextContent(
    /^WC1$/,
  );
  await user.click(
    within(preview()).getByRole("button", {
      name: "Remove Meadow Brewery WC1A 1AA from assignment",
    }),
  );
  expect(tile("WC1")).toHaveAttribute("aria-pressed", "false");
  expect(screen.getByLabelText("Selected map areas")).toBeEmptyDOMElement();
});
it("clears the last postcode in an edit draft without releasing saved jobs before Save Changes", async () => {
  const user = await setup([delivery]);
  await saveE1(user);
  const original = saved();
  await edit(user);
  await user.click(
    within(preview()).getByRole("button", {
      name: "Remove Alder Brewery E1 6AN from assignment",
    }),
  );
  expect(tile("E1")).toHaveAttribute("aria-pressed", "false");
  expect(screen.getByLabelText("Selected map areas")).toBeEmptyDOMElement();
  expect(tile("E1")).toHaveTextContent("0 unassigned");
  expect(saved()).toEqual(original);
  await user.click(screen.getByRole("button", { name: "Cancel Editing" }));
  expect(saved()).toEqual(original);
  await edit(user);
  await user.click(
    within(preview()).getByRole("button", {
      name: "Remove Alder Brewery E1 6AN from assignment",
    }),
  );
  await user.click(screen.getByRole("button", { name: "Save Changes" }));
  expect(tile("E1")).toHaveAttribute("aria-pressed", "false");
  expect(tile("E1")).toHaveTextContent("1 available · 0 in preview");
  expect(saved().routes[0].stops).toEqual([]);
  expect(saved().jobs[0]).toMatchObject({
    status: "Pending",
    items: delivery.items,
    charge: delivery.charge,
  });
});
