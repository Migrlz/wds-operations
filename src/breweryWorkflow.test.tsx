import { beforeEach, afterEach, it, expect, vi } from "vitest";
import { render, screen, within, fireEvent } from "@testing-library/react";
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
afterEach(() => {
  window.location.hash = "";
});
async function portal() {
  render(<App />);
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Brewery Portal" }));
  await user.click(screen.getByRole("button", { name: "Request Delivery" }));
  return user;
}
async function fill(
  user: ReturnType<typeof userEvent.setup>,
  name = "Fictional Test Pub",
) {
  await user.type(
    screen.getByLabelText("Pub / restaurant name (optional)"),
    name,
  );
  await user.type(
    screen.getByLabelText("Destination address"),
    "1 Fictional Lane",
  );
  await user.type(screen.getByLabelText("Full UK postcode"), "E1 6AN");
  await user.type(
    screen.getByLabelText("Delivery / collection instructions (optional)"),
    "Use side entrance",
  );
}
async function submit(user: ReturnType<typeof userEvent.setup>) {
  await fill(user);
  await user.click(screen.getByRole("button", { name: "Submit new request" }));
}
async function review(user: ReturnType<typeof userEvent.setup>) {
  await user.click(operationsButton("Deliveries"));
  await user.click(
    screen.getByRole("button", { name: /Review Fictional Test Pub/ }),
  );
}
it("switches demo brewery accounts with isolated products and no operations entry button in the portal", async () => {
  const user = await portal();
  expect(screen.getByText(/Demo functionality only/)).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Add Delivery / Collection" }),
  ).not.toBeInTheDocument();
  await user.selectOptions(
    screen.getByLabelText("Demo brewery account"),
    "citrus",
  );
  const product = screen.getByLabelText("Request product 1");
  expect(product).toHaveTextContent("Lemonade");
  expect(product).toHaveTextContent("Citrus Crush");
  expect(product).not.toHaveTextContent("Pale Ale");
  await user.selectOptions(product, "citrus-citrus");
  expect(screen.getByLabelText("Request packaging 1")).toHaveTextContent(
    "275ml",
  );
  await user.selectOptions(
    screen.getByLabelText("Demo brewery account"),
    "canal",
  );
  expect(screen.getByLabelText("Request product 1")).toHaveTextContent(
    "Canal Session IPA",
  );
  expect(screen.getByLabelText("Request product 1")).not.toHaveTextContent(
    "Lemonade",
  );
});
it("creates a multiple-product request with packaging and notes, then acceptance creates one unpriced job", async () => {
  const user = await portal();
  await user.selectOptions(
    screen.getByLabelText("Demo brewery account"),
    "canal",
  );
  await fill(user);
  fireEvent.change(screen.getByLabelText("Request quantity 1"), {
    target: { value: "4" },
  });
  await user.click(screen.getByRole("button", { name: "Add product line" }));
  await user.selectOptions(
    screen.getByLabelText("Request packaging 2"),
    "canal-easy-keg",
  );
  fireEvent.change(screen.getByLabelText("Request quantity 2"), {
    target: { value: "2" },
  });
  await user.click(screen.getByRole("button", { name: "Submit new request" }));
  expect(screen.getByRole("region", { name: "My requests" })).toHaveTextContent(
    "Fictional Test Pub",
  );
  expect(screen.getByRole("region", { name: "My requests" })).toHaveTextContent(
    "Instructions / notes",
  );
  await user.click(operationsButton("Dashboard"));
  expect(screen.getByRole("region", { name: "Map scope" })).toHaveTextContent(
    "12 jobs",
  );
  expect(screen.getByText("£785.00")).toBeInTheDocument();
  await review(user);
  const dialog = screen.getByRole("dialog", { name: "Review request" });
  expect(dialog).toHaveTextContent("Use side entrance");
  expect(dialog).toHaveTextContent("4 cases");
  expect(dialog).toHaveTextContent("2 kegs");
  await user.click(
    within(dialog).getByRole("button", { name: "Accept Request" }),
  );
  expect(dialog).toHaveTextContent("Accepted");
  expect(dialog).toHaveTextContent("Current charge: Not set");
  expect(
    within(dialog).queryByRole("button", { name: "Accept Request" }),
  ).not.toBeInTheDocument();
  await user.click(
    screen.getByRole("button", { name: "Close request review" }),
  );
  await user.click(operationsButton("Dashboard"));
  expect(screen.getByRole("region", { name: "Map scope" })).toHaveTextContent(
    "13 jobs",
  );
  expect(screen.getByRole("table")).toHaveTextContent("Fictional Test Pub");
  expect(screen.getByRole("table")).toHaveTextContent("Not set");
  expect(screen.getByText("£785.00")).toBeInTheDocument();
  expect(
    screen.getByText(/1 active jobs have charges not set/),
  ).toBeInTheDocument();
});
it("keeps unaccepted work out of driver assignment, while acceptance makes it available unchanged", async () => {
  const user = await portal();
  await submit(user);
  await user.click(operationsButton("Routes & Zones"));
  expect(
    screen.getByRole("region", { name: "Planning progress" }),
  ).toHaveTextContent("6 jobs need assignment");
  await review(user);
  await user.click(screen.getByRole("button", { name: "Accept Request" }));
  await user.click(
    screen.getByRole("button", { name: "Close request review" }),
  );
  await user.click(operationsButton("Routes & Zones"));
  expect(
    screen.getByRole("region", { name: "Planning progress" }),
  ).toHaveTextContent("7 jobs need assignment");
  await user.selectOptions(screen.getByLabelText("Route driver"), "d1");
  await user.click(screen.getByRole("button", { name: "Select E1" }));
  expect(
    screen.getByRole("region", { name: "Assignment preview" }),
  ).toHaveTextContent("Fictional Test Pub");
});
it("validates full postcodes and permits optional destination name, multiple line removal and collections", async () => {
  const user = await portal();
  await user.type(
    screen.getByLabelText("Destination address"),
    "2 Fictional Lane",
  );
  await user.type(screen.getByLabelText("Full UK postcode"), "E1");
  await user.click(screen.getByRole("button", { name: "Submit new request" }));
  expect(screen.getByRole("alert")).toHaveTextContent("valid full UK postcode");
  await user.clear(screen.getByLabelText("Full UK postcode"));
  await user.type(screen.getByLabelText("Full UK postcode"), "W2 6BD");
  await user.selectOptions(screen.getByLabelText("Request type"), "Collection");
  await user.click(
    screen.getByRole("checkbox", {
      name: "Include products, quantities and packaging (optional)",
    }),
  );
  await user.click(screen.getByRole("button", { name: "Add product line" }));
  await user.click(
    screen.getByRole("button", { name: "Remove request line 2" }),
  );
  await user.click(screen.getByRole("button", { name: "Submit new request" }));
  expect(screen.getByRole("region", { name: "My requests" })).toHaveTextContent(
    "Collection",
  );
  expect(screen.getByRole("region", { name: "My requests" })).toHaveTextContent(
    "2 Fictional Lane",
  );
});
it("requests changes with a note, allows brewery revision, and records rejection without notification claims", async () => {
  const user = await portal();
  await submit(user);
  await review(user);
  await user.click(screen.getByRole("button", { name: "Request Changes" }));
  expect(screen.getByRole("alert")).toHaveTextContent("Enter a review note");
  await user.type(
    screen.getByLabelText("Review note"),
    "Please confirm access",
  );
  await user.click(screen.getByRole("button", { name: "Request Changes" }));
  expect(screen.getByRole("dialog")).toHaveTextContent("Changes requested");
  await user.click(
    screen.getByRole("button", { name: "Close request review" }),
  );
  await user.click(screen.getByRole("button", { name: "Brewery Portal" }));
  await user.click(screen.getByRole("button", { name: "Revise request" }));
  await user.type(
    screen.getByLabelText("Delivery / collection instructions (optional)"),
    " Confirmed access.",
  );
  await user.click(screen.getByRole("button", { name: "Resubmit request" }));
  await review(user);
  expect(screen.getByRole("dialog")).toHaveTextContent("Please confirm access");
  await user.type(
    screen.getByLabelText("Review note"),
    "Demo cannot be serviced",
  );
  await user.click(screen.getByRole("button", { name: "Reject Request" }));
  expect(screen.getByRole("dialog")).toHaveTextContent("Rejected");
  expect(screen.getByRole("dialog")).toHaveTextContent(
    "Demo cannot be serviced",
  );
  await user.click(
    screen.getByRole("button", { name: "Close request review" }),
  );
  await user.click(screen.getByRole("button", { name: "All Deliveries" }));
  expect(
    screen.getByRole("region", { name: "All Deliveries" }),
  ).not.toHaveTextContent("Rejected");
  await user.click(screen.getByRole("button", { name: "New Requests" }));
  await user.selectOptions(
    screen.getByLabelText("Filter request status"),
    "Rejected",
  );
  expect(
    screen.getByRole("region", { name: "New Requests" }),
  ).toHaveTextContent("Rejected");
});
it("Will can search, review accepted work and enter a charge without duplicating records", async () => {
  const user = await portal();
  await submit(user);
  await review(user);
  await user.click(screen.getByRole("button", { name: "Accept Request" }));
  await user.type(screen.getByLabelText("Customer charge (£)"), "95");
  await user.click(
    screen.getByRole("button", { name: "Save customer charge" }),
  );
  expect(screen.getByRole("dialog")).toHaveTextContent(
    "Current charge: £95.00",
  );
  await user.click(
    screen.getByRole("button", { name: "Close request review" }),
  );
  await user.click(screen.getByRole("button", { name: "Accepted" }));
  await user.type(screen.getByLabelText("Search deliveries"), "e16an");
  expect(screen.getByRole("region", { name: "Accepted" })).toHaveTextContent(
    "Fictional Test Pub",
  );
  await user.clear(screen.getByLabelText("Search deliveries"));
  await user.type(screen.getByLabelText("Search deliveries"), "No such pub");
  expect(
    screen.getByRole("region", { name: "Accepted" }),
  ).not.toHaveTextContent("Fictional Test Pub");
  await user.click(operationsButton("Dashboard"));
  expect(screen.getByText("£880.00")).toBeInTheDocument();
});
it("breweries can maintain their own demo products and packaging options without exposing them to other accounts", async () => {
  const user = await portal();
  await user.selectOptions(
    screen.getByLabelText("Demo brewery account"),
    "citrus",
  );
  await user.click(screen.getByRole("button", { name: "My Products" }));
  await user.click(screen.getByText("Manage my demo product catalogue"));
  await user.click(screen.getByRole("button", { name: "Add product" }));
  await user.type(screen.getByLabelText("Product name"), "User demo soda");
  await user.type(
    screen.getByLabelText("Packaging label 1"),
    "User supplied cases",
  );
  await user.selectOptions(
    screen.getByLabelText("Catalogue format 1"),
    "Bottles",
  );
  await user.click(
    screen.getByRole("button", { name: "Add packaging option" }),
  );
  await user.type(
    screen.getByLabelText("Packaging label 2"),
    "Loose demo bottles",
  );
  await user.selectOptions(
    screen.getByLabelText("Catalogue cargo unit 2"),
    "units",
  );
  await user.click(
    screen.getByRole("button", { name: "Save catalogue product" }),
  );
  await user.click(screen.getByRole("button", { name: "Request Delivery" }));
  expect(screen.getByLabelText("Request product 1")).toHaveTextContent(
    "User demo soda",
  );
  const option = within(screen.getByLabelText("Request product 1")).getByRole(
    "option",
    { name: "User demo soda" },
  );
  await user.selectOptions(screen.getByLabelText("Request product 1"), option);
  expect(screen.getByLabelText("Request packaging 1")).toHaveTextContent(
    "Loose demo bottles",
  );
  await user.selectOptions(
    screen.getByLabelText("Demo brewery account"),
    "alder",
  );
  expect(screen.getByLabelText("Request product 1")).not.toHaveTextContent(
    "User demo soda",
  );
});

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
