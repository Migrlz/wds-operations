import { beforeEach, afterEach, it, expect, vi } from "vitest";
import { render, screen, within, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
vi.mock("./PostcodeMap", () => ({
  PostcodeMap: ({ jobs }: { jobs: { id: string }[] }) => (
    <section aria-label="Map scope">{jobs.length} jobs</section>
  ),
}));
import App from "./App";
const future = "2035-03-14";
beforeEach(() => {
  window.location.hash = "";
});
afterEach(() => {
  window.location.hash = "";
});
async function internalJob(user: ReturnType<typeof userEvent.setup>) {
  await user.click(
    screen.getByRole("button", { name: "Add Delivery / Collection" }),
  );
  await user.type(screen.getByLabelText("Customer"), "Alder Brewery");
  await user.type(
    screen.getByLabelText("Address / Area"),
    "Future Internal Demo Pub, 1 Fictional Lane",
  );
  await user.type(screen.getByLabelText("Postcode"), "W2 6BD");
  fireEvent.change(screen.getByLabelText("Requested date"), {
    target: { value: future },
  });
  await user.type(screen.getByLabelText("Estimated customer charge (£)"), "85");
  await user.type(
    screen.getByLabelText("Notes (optional)"),
    "Internal demo: use side entrance",
  );
  await user.click(screen.getByText("Products & Load (optional)"));
  await user.click(screen.getByRole("button", { name: "Add product line" }));
  await user.selectOptions(
    screen.getByLabelText("Product 1"),
    "alder-pale-packaged",
  );
  fireEvent.change(screen.getByLabelText("Quantity 1"), {
    target: { value: "5" },
  });
  await user.click(screen.getByRole("button", { name: "Add job" }));
}
it("internal future jobs save to All Deliveries rather than Accepted, with an explicit success shortcut", async () => {
  render(<App />);
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Deliveries" }));
  await user.click(screen.getByRole("button", { name: "Accepted" }));
  await internalJob(user);
  expect(screen.getByRole("button", { name: "Accepted" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(
    screen.getByRole("region", { name: "Accepted" }),
  ).not.toHaveTextContent("Future Internal Demo Pub");
  await user.click(screen.getByRole("button", { name: "All Deliveries" }));
  expect(
    screen.getByRole("region", { name: "All Deliveries" }),
  ).toHaveTextContent("Future Internal Demo Pub");
  expect(
    screen.getByRole("button", { name: "View in All Deliveries" }),
  ).toBeInTheDocument();
});
it("internal future products and notes reach the Dashboard and existing driver assignment without approval", async () => {
  render(<App />);
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Deliveries" }));
  await internalJob(user);
  await user.click(
    screen.getByRole("button", { name: "View in All Deliveries" }),
  );
  const details = screen.getByRole("dialog", { name: "Job details" });
  expect(details).toHaveTextContent(future);
  expect(details).toHaveTextContent("5 cases");
  expect(details).toHaveTextContent("Pale Ale");
  expect(details).toHaveTextContent("Internal demo: use side entrance");
  await user.click(screen.getByRole("button", { name: "Close job details" }));
  await user.click(screen.getByRole("button", { name: "Dashboard" }));
  expect(screen.getByLabelText("Dashboard date")).toHaveValue(future);
  expect(screen.getByRole("region", { name: "Map scope" })).toHaveTextContent(
    "1 jobs",
  );
  expect(screen.getByRole("table")).toHaveTextContent(
    "Future Internal Demo Pub",
  );
  expect(
    screen.getByText("£85.00", { selector: ".estimate strong" }),
  ).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Routes & Zones" }));
  expect(screen.getByLabelText("Planning date")).toHaveValue(future);
  expect(
    screen.getByRole("region", { name: "Planning progress" }),
  ).toHaveTextContent("1 jobs need assignment");
  await user.selectOptions(screen.getByLabelText("Route driver"), "d1");
  await user.click(screen.getByRole("button", { name: "Select W2" }));
  expect(
    screen.getByRole("region", { name: "Assignment preview" }),
  ).toHaveTextContent("Pale Ale");
  await user.click(screen.getByRole("button", { name: "Deliveries" }));
  await user.click(screen.getByRole("button", { name: "All Deliveries" }));
  expect(
    screen.getByRole("region", { name: "All Deliveries" }),
  ).toHaveTextContent("Future Internal Demo Pub");
  await user.click(screen.getByRole("button", { name: "Accepted" }));
  expect(
    screen.getByRole("region", { name: "Accepted" }),
  ).not.toHaveTextContent("Future Internal Demo Pub");
  await user.click(screen.getByRole("button", { name: "All Deliveries" }));
  expect(
    within(
      screen.getByRole("table", { name: "Operational deliveries" }),
    ).getAllByRole("row"),
  ).toHaveLength(14);
});
it("explicit View in All Deliveries clears hiding filters without silently switching tabs on save", async () => {
  render(<App />);
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Deliveries" }));
  await user.click(screen.getByRole("button", { name: "All Deliveries" }));
  await user.type(
    screen.getByLabelText("Search deliveries"),
    "No matching customer",
  );
  fireEvent.change(screen.getByLabelText("Filter scheduled date"), {
    target: { value: "2030-01-01" },
  });
  await user.selectOptions(
    screen.getByLabelText("Filter operational status"),
    "Completed",
  );
  await internalJob(user);
  expect(screen.getByLabelText("Search deliveries")).toHaveValue(
    "No matching customer",
  );
  expect(
    screen.getByRole("region", { name: "All Deliveries" }),
  ).not.toHaveTextContent("Future Internal Demo Pub");
  await user.click(
    screen.getByRole("button", { name: "View in All Deliveries" }),
  );
  expect(screen.getByLabelText("Search deliveries")).toHaveValue("");
  expect(screen.getByLabelText("Filter scheduled date")).toHaveValue("");
  expect(screen.getByLabelText("Filter operational status")).toHaveValue("");
  expect(
    screen.getByRole("region", { name: "All Deliveries" }),
  ).toHaveTextContent("Future Internal Demo Pub");
});
it("search, date, type and operational status filters keep cancelled history discoverable", async () => {
  render(<App />);
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Deliveries" }));
  await user.click(screen.getByRole("button", { name: "All Deliveries" }));
  expect(
    screen.getByRole("region", { name: "All Deliveries" }),
  ).toHaveTextContent("Cancelled");
  await user.selectOptions(
    screen.getByLabelText("Filter operational status"),
    "Cancelled",
  );
  expect(
    within(
      screen.getByRole("table", { name: "Operational deliveries" }),
    ).getAllByRole("row"),
  ).toHaveLength(2);
  await user.type(screen.getByLabelText("Search deliveries"), "ec1a1ab");
  expect(
    screen.getByRole("region", { name: "All Deliveries" }),
  ).toHaveTextContent("Cancelled");
  await user.click(screen.getByRole("button", { name: "Clear filters" }));
  await user.selectOptions(
    screen.getByLabelText("Filter delivery type"),
    "Collection",
  );
  expect(
    screen.getByRole("region", { name: "All Deliveries" }),
  ).not.toHaveTextContent("14 Example Lane");
  await user.selectOptions(
    screen.getByLabelText("Filter job source"),
    "brewery",
  );
  expect(
    screen.getByRole("region", { name: "All Deliveries" }),
  ).toHaveTextContent("No matching records");
});
it("creating an internal job preserves an in-progress brewery review note and the explicit shortcut does not lose it", async () => {
  render(<App />);
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Brewery Portal" }));
  await user.click(screen.getByRole("button", { name: "Request Delivery" }));
  await user.type(
    screen.getByLabelText("Pub / restaurant name (optional)"),
    "Review Draft Pub",
  );
  await user.type(
    screen.getByLabelText("Destination address"),
    "2 Fictional Review Lane",
  );
  await user.type(screen.getByLabelText("Full UK postcode"), "E1 6AN");
  await user.click(screen.getByRole("button", { name: "Submit new request" }));
  await user.click(screen.getByText("Internal operations demo"));
  await user.click(screen.getByRole("button", { name: "Deliveries" }));
  await user.click(
    screen.getByRole("button", { name: "Review Review Draft Pub Alder Brewery" }),
  );
  await user.type(
    screen.getByLabelText("Review note"),
    "Review note in progress",
  );
  await internalJob(user);
  expect(screen.getByLabelText("Review note")).toHaveValue(
    "Review note in progress",
  );
  expect(screen.getByRole("button", { name: "New Requests" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await user.click(
    screen.getByRole("button", { name: "View in All Deliveries" }),
  );
  await user.click(screen.getByRole("button", { name: "Close job details" }));
  await user.click(screen.getByRole("button", { name: "New Requests" }));
  await user.click(
    screen.getByRole("button", { name: "Review Review Draft Pub Alder Brewery" }),
  );
  expect(screen.getByLabelText("Review note")).toHaveValue(
    "Review note in progress",
  );
});
it("row-level Accept creates one operational job and preserves brewery products and instructions", async () => {
  render(<App />);
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Brewery Portal" }));
  await user.click(screen.getByRole("button", { name: "Request Delivery" }));
  await user.type(
    screen.getByLabelText("Pub / restaurant name (optional)"),
    "Quick Accept Demo Pub",
  );
  await user.type(
    screen.getByLabelText("Destination address"),
    "3 Fictional Pub Lane",
  );
  await user.type(screen.getByLabelText("Full UK postcode"), "NW10 7AA");
  await user.type(
    screen.getByLabelText("Delivery / collection instructions (optional)"),
    "Open after 3 PM",
  );
  fireEvent.change(screen.getByLabelText("Request quantity 1"), {
    target: { value: "5" },
  });
  await user.click(screen.getByRole("button", { name: "Submit new request" }));
  await user.click(screen.getByText("Internal operations demo"));
  await user.click(screen.getByRole("button", { name: "Deliveries" }));
  await user.dblClick(
    screen.getByRole("button", {
      name: "Accept Quick Accept Demo Pub Alder Brewery",
    }),
  );
  expect(
    screen.getByRole("dialog", { name: "Review request" }),
  ).toHaveTextContent("Accepted");
  expect(screen.getByRole("dialog")).toHaveTextContent("Open after 3 PM");
  await user.click(
    screen.getByRole("button", { name: "Close request review" }),
  );
  await user.click(screen.getByRole("button", { name: "All Deliveries" }));
  expect(
    within(
      screen.getByRole("table", { name: "Operational deliveries" }),
    ).getAllByRole("row"),
  ).toHaveLength(14);
  expect(
    screen.getByRole("region", { name: "All Deliveries" }),
  ).toHaveTextContent("5 cases × Pale Ale");
  await user.selectOptions(
    screen.getByLabelText("Filter job source"),
    "brewery",
  );
  expect(
    within(
      screen.getByRole("table", { name: "Operational deliveries" }),
    ).getAllByRole("row"),
  ).toHaveLength(2);
  expect(
    screen.getByRole("region", { name: "All Deliveries" }),
  ).toHaveTextContent("Quick Accept Demo Pub");
});
