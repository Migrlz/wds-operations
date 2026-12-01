import { beforeEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
vi.mock("./PostcodeMap", () => ({
  PostcodeMap: ({ jobs }: { jobs: { id: string }[] }) => (
    <section aria-label="Map scope">{jobs.length} jobs</section>
  ),
}));
import App from "./App";
beforeEach(() => {
  window.location.hash = "";
});
it("diagnoses collection visibility across approval sections, dates and explicit filters", async () => {
  render(<App />);
  const user = userEvent.setup({ delay: null });
  await user.click(screen.getByRole("button", { name: "Brewery Portal" }));
  await user.click(screen.getByRole("button", { name: "Request Delivery" }));
  await user.selectOptions(screen.getByLabelText("Request type"), "Collection");
  await user.type(
    screen.getByLabelText("What needs collecting?"),
    "8 empty 30L kegs at the back entrance.",
  );
  await user.type(
    screen.getByLabelText("Pub / restaurant name (optional)"),
    "Visibility Collection Demo Pub",
  );
  await user.type(
    screen.getByLabelText("Destination address"),
    "1 Fictional Collection Lane",
  );
  await user.type(screen.getByLabelText("Full UK postcode"), "W2 6BD");
  fireEvent.change(screen.getByLabelText("Requested date"), {
    target: { value: "2035-03-14" },
  });
  await user.click(screen.getByRole("button", { name: "Submit new request" }));
  expect(screen.getByRole("region", { name: "My requests" })).toHaveTextContent(
    "Visibility Collection Demo Pub",
  );
  await user.click(screen.getByText("Internal operations demo"));
  await user.click(screen.getByRole("button", { name: "Deliveries" }));
  const section = () => screen.getByRole("region", { name: "New Requests" });
  expect(section()).toHaveTextContent("Visibility Collection Demo Pub");
  expect(section()).toHaveTextContent("Collection");
  expect(section()).toHaveTextContent("2035-03-14");
  await user.selectOptions(
    screen.getByLabelText("Filter delivery type"),
    "Delivery",
  );
  expect(section()).not.toHaveTextContent("Visibility Collection Demo Pub");
  await user.click(screen.getByRole("button", { name: "Clear filters" }));
  fireEvent.change(screen.getByLabelText("Filter scheduled date"), {
    target: { value: "2035-03-15" },
  });
  expect(section()).not.toHaveTextContent("Visibility Collection Demo Pub");
  await user.click(screen.getByRole("button", { name: "Clear filters" }));
  await user.click(screen.getByRole("button", { name: "Accepted" }));
  expect(
    screen.getByRole("region", { name: "Accepted" }),
  ).not.toHaveTextContent("Visibility Collection Demo Pub");
  await user.click(screen.getByRole("button", { name: "All Deliveries" }));
  expect(
    screen.getByRole("region", { name: "All Deliveries" }),
  ).not.toHaveTextContent("Visibility Collection Demo Pub");
  await user.click(
    within(
      screen.getByRole("navigation", { name: "Main navigation" }),
    ).getByRole("button", { name: "Dashboard" }),
  );
  expect(screen.getByRole("region", { name: "Map scope" })).toHaveTextContent(
    "12 jobs",
  );
});

const description = "8 empty 30L kegs at the back entrance.";
const optionalProducts =
  "Include products, quantities and packaging (optional)";
function operationsButton(name: string) {
  const nav = screen.queryByRole("navigation", { name: "Main navigation" });
  if (nav) return within(nav).getByRole("button", { name });
  const summary = screen.getByText("Internal operations demo");
  if (!summary.parentElement?.hasAttribute("open")) fireEvent.click(summary);
  return within(
    screen.getByRole("navigation", { name: "Internal demo navigation" }),
  ).getByRole("button", {
    name: name === "Dashboard" ? "Operations Dashboard" : name,
  });
}
async function newCollection(
  user: ReturnType<typeof userEvent.setup>,
  name = "Description Collection Demo Pub",
) {
  await user.click(operationsButton("Brewery Portal"));
  await user.click(screen.getByRole("button", { name: "Request Delivery" }));
  await user.selectOptions(screen.getByLabelText("Request type"), "Collection");
  await user.type(
    screen.getByLabelText("Pub / restaurant name (optional)"),
    name,
  );
  await user.type(
    screen.getByLabelText("Destination address"),
    "2 Fictional Collection Lane",
  );
  await user.type(screen.getByLabelText("Full UK postcode"), "W2 6BD");
  fireEvent.change(screen.getByLabelText("Requested date"), {
    target: { value: "2035-03-14" },
  });
  await user.type(screen.getByLabelText("What needs collecting?"), description);
  await user.type(
    screen.getByLabelText("Delivery / collection instructions (optional)"),
    "Ring the bell before collecting.",
  );
}
const counter = (n: number) =>
  screen.getByRole("button", {
    name: `New Brewery Requests: ${n}. View New Requests`,
  });
it("shows a description-only collection on the brewery dashboard and Will's counter, then accepts once into existing assignment and manifest flows", async () => {
  render(<App />);
  const user = userEvent.setup({ delay: null });
  expect(counter(0)).toHaveTextContent("No requests awaiting review");
  await newCollection(user);
  expect(screen.queryByLabelText("Request product 1")).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Submit new request" }));
  expect(screen.getByText("Request received for review")).toBeInTheDocument();
  expect(screen.getByRole("region", { name: "My requests" })).toHaveTextContent(
    description,
  );
  await user.click(
    within(
      screen.getByRole("navigation", { name: "Brewery navigation" }),
    ).getByRole("button", { name: "Dashboard" }),
  );
  expect(
    screen.getByRole("article", { name: "Awaiting Review" }),
  ).toHaveTextContent("1");
  expect(
    screen.getByRole("region", { name: "Recent requests" }),
  ).toHaveTextContent("Collection");
  expect(
    screen.getByRole("region", { name: "Recent requests" }),
  ).toHaveTextContent(description);
  await user.click(operationsButton("Dashboard"));
  expect(counter(1)).toBeInTheDocument();
  expect(screen.getByRole("region", { name: "Map scope" })).toHaveTextContent(
    "12 jobs",
  );
  expect(screen.getByText("£785.00")).toBeInTheDocument();
  await user.click(operationsButton("Routes & Zones"));
  fireEvent.change(screen.getByLabelText("Planning date"), {
    target: { value: "2035-03-14" },
  });
  expect(
    screen.getByRole("region", { name: "Planning progress" }),
  ).toHaveTextContent("0 jobs need assignment");
  await user.click(operationsButton("Dashboard"));
  expect(counter(1)).toBeInTheDocument();
  await user.click(counter(1));
  expect(screen.getByRole("button", { name: "New Requests" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(screen.getByLabelText("Filter scheduled date")).toHaveValue("");
  expect(screen.getByLabelText("Filter delivery type")).toHaveValue("");
  const inbox = screen.getByRole("region", { name: "New Requests" });
  expect(inbox).toHaveTextContent(description);
  expect(inbox).toHaveTextContent("2035-03-14");
  expect(inbox).toHaveTextContent("Instructions / notes");
  await user.click(
    screen.getByRole("button", {
      name: "Review Description Collection Demo Pub Alder Brewery",
    }),
  );
  expect(screen.getByRole("dialog")).toHaveTextContent(description);
  expect(screen.getByRole("dialog")).toHaveTextContent("Ring the bell");
  await user.dblClick(screen.getByRole("button", { name: "Accept Request" }));
  expect(screen.getByRole("dialog")).toHaveTextContent(
    "Current charge: Not set",
  );
  expect(screen.getByRole("dialog")).toHaveTextContent(description);
  await user.click(
    screen.getByRole("button", { name: "Close request review" }),
  );
  await user.click(screen.getByRole("button", { name: "All Deliveries" }));
  const all = screen.getByRole("region", { name: "All Deliveries" });
  expect(within(all).getAllByRole("row")).toHaveLength(14);
  expect(all).toHaveTextContent(description);
  await user.click(operationsButton("Dashboard"));
  expect(counter(0)).toBeInTheDocument();
  expect(screen.getByRole("region", { name: "Map scope" })).toHaveTextContent(
    "1 jobs",
  );
  expect(screen.getByRole("table")).toHaveTextContent(description);
  await user.click(operationsButton("Routes & Zones"));
  await user.selectOptions(screen.getByLabelText("Route driver"), "d1");
  await user.click(screen.getByRole("button", { name: "Select W2" }));
  const preview = screen.getByRole("region", { name: "Assignment preview" });
  expect(preview).toHaveTextContent(description);
  expect(preview).not.toHaveTextContent("Product not supplied");
  await user.click(
    screen.getByRole("button", { name: "Save Driver Assignment" }),
  );
  const assignments = screen.getByRole("region", { name: "Today's Routes" });
  const row = within(assignments).getByRole("button", {
    name: /London route 1/,
  });
  if (row.getAttribute("aria-expanded") !== "true") await user.click(row);
  await user.click(
    within(assignments).getByRole("button", { name: "Loading Manifest" }),
  );
  const manifest = screen.getByRole("dialog");
  expect(manifest).toHaveTextContent(description);
  expect(manifest).not.toHaveTextContent("Product not supplied");
  expect(manifest).toHaveTextContent("Unknown");
  expect(manifest).toHaveTextContent("Not structured — see description");
});
it("validates collection descriptions and supports optional products, full line removal and switching back to delivery", async () => {
  render(<App />);
  const user = userEvent.setup({ delay: null });
  await newCollection(user);
  await user.clear(screen.getByLabelText("What needs collecting?"));
  await user.click(screen.getByRole("button", { name: "Submit new request" }));
  expect(screen.getByRole("alert")).toHaveTextContent(
    "Describe what needs collecting",
  );
  await user.type(screen.getByLabelText("What needs collecting?"), "kegs");
  await user.click(screen.getByRole("button", { name: "Submit new request" }));
  expect(screen.getByRole("alert")).toHaveTextContent("at least 10");
  await user.click(screen.getByRole("checkbox", { name: optionalProducts }));
  await user.click(
    screen.getByRole("button", { name: "Remove request line 1" }),
  );
  expect(screen.queryByLabelText("Request product 1")).not.toBeInTheDocument();
  await user.selectOptions(screen.getByLabelText("Request type"), "Delivery");
  expect(
    screen.queryByLabelText("What needs collecting?"),
  ).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Submit new request" }));
  expect(screen.getByRole("alert")).toHaveTextContent("at least one product");
  await user.click(screen.getByRole("button", { name: "Add product line" }));
  await user.selectOptions(screen.getByLabelText("Request type"), "Collection");
  await user.clear(screen.getByLabelText("What needs collecting?"));
  await user.type(screen.getByLabelText("What needs collecting?"), description);
  fireEvent.change(screen.getByLabelText("Request quantity 1"), {
    target: { value: "5" },
  });
  await user.click(screen.getByRole("button", { name: "Submit new request" }));
  expect(screen.getByRole("region", { name: "My requests" })).toHaveTextContent(
    description,
  );
  expect(screen.getByRole("region", { name: "My requests" })).toHaveTextContent(
    "5 × Pale Ale",
  );
  await user.click(operationsButton("Deliveries"));
  await user.click(
    screen.getByRole("button", {
      name: "Review Description Collection Demo Pub Alder Brewery",
    }),
  );
  expect(screen.getByRole("dialog")).toHaveTextContent(description);
  expect(screen.getByRole("dialog")).toHaveTextContent("5 cases");
});
it("the dashboard shortcut clears prior management filters and changes/rejection/resubmission update the pending count", async () => {
  render(<App />);
  const user = userEvent.setup({ delay: null });
  await newCollection(user);
  await user.click(screen.getByRole("button", { name: "Submit new request" }));
  await user.click(operationsButton("Deliveries"));
  await user.selectOptions(
    screen.getByLabelText("Filter delivery type"),
    "Delivery",
  );
  fireEvent.change(screen.getByLabelText("Filter scheduled date"), {
    target: { value: "2035-03-15" },
  });
  expect(
    screen.getByRole("region", { name: "New Requests" }),
  ).not.toHaveTextContent(description);
  await user.click(screen.getByRole("button", { name: "Accepted" }));
  await user.click(operationsButton("Dashboard"));
  await user.click(counter(1));
  expect(
    screen.getByRole("region", { name: "New Requests" }),
  ).toHaveTextContent(description);
  await user.click(
    screen.getByRole("button", {
      name: "Review Description Collection Demo Pub Alder Brewery",
    }),
  );
  await user.type(
    screen.getByLabelText("Review note"),
    "Confirm access for collection",
  );
  await user.click(screen.getByRole("button", { name: "Request Changes" }));
  await user.click(
    screen.getByRole("button", { name: "Close request review" }),
  );
  await user.click(operationsButton("Dashboard"));
  expect(counter(0)).toBeInTheDocument();
  await user.click(operationsButton("Brewery Portal"));
  await user.click(screen.getByRole("button", { name: "Revise request" }));
  expect(screen.getByLabelText("What needs collecting?")).toHaveValue(
    description,
  );
  expect(screen.queryByLabelText("Request product 1")).not.toBeInTheDocument();
  await user.type(
    screen.getByLabelText("What needs collecting?"),
    " Access confirmed.",
  );
  await user.click(screen.getByRole("button", { name: "Resubmit request" }));
  await user.click(operationsButton("Dashboard"));
  expect(counter(1)).toBeInTheDocument();
  await user.click(counter(1));
  await user.click(
    screen.getByRole("button", {
      name: "Review Description Collection Demo Pub Alder Brewery",
    }),
  );
  await user.type(
    screen.getByLabelText("Review note"),
    "Demo collection unavailable",
  );
  await user.click(screen.getByRole("button", { name: "Reject Request" }));
  await user.click(
    screen.getByRole("button", { name: "Close request review" }),
  );
  await user.click(operationsButton("Dashboard"));
  expect(counter(0)).toBeInTheDocument();
  expect(screen.getByRole("region", { name: "Map scope" })).toHaveTextContent(
    "12 jobs",
  );
});
