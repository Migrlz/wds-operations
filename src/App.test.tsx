import { beforeEach, expect, it, vi } from "vitest";
import { render, screen, within, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
vi.mock("./PostcodeMap", () => ({
  PostcodeMap: ({
    jobs,
    date,
  }: {
    jobs: {
      id: string;
    }[];
    date: string;
  }) => (
    <section aria-label="Map scope">
      {date} · {jobs.length} jobs
    </section>
  ),
}));
import App from "./App";
import { localDateKey } from "./jobQueries";
beforeEach(() =>
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  ),
);
it("keeps existing search/combined filters working and shares them with the map", async () => {
  render(<App />);
  const user = userEvent.setup();
  await user.type(
    screen.getByRole("textbox", { name: "Search jobs" }),
    "Alder Brewery",
  );
  expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(4);
  expect(screen.getByRole("region", { name: "Map scope" })).toHaveTextContent(
    "3 jobs",
  );
  await user.clear(screen.getByRole("textbox", { name: "Search jobs" }));
  await user.selectOptions(
    screen.getByRole("combobox", { name: "Filter by postcode area" }),
    "E",
  );
  await user.selectOptions(
    screen.getByRole("combobox", { name: "Filter by job type" }),
    "Collection",
  );
  await user.selectOptions(
    screen.getByRole("combobox", { name: "Filter by status" }),
    "Completed",
  );
  expect(screen.getByRole("region", { name: "Map scope" })).toHaveTextContent(
    "1 jobs",
  );
  expect(screen.getByRole("table")).toHaveTextContent("Canal Works");
  expect(screen.getByText("£785.00")).toBeInTheDocument();
});
it("adds a demo job on the selected date and updates table, map, KPI and charge totals", async () => {
  render(<App />);
  const user = userEvent.setup();
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const nextDate = localDateKey(tomorrow);
  fireEvent.change(screen.getByLabelText("Dashboard date"), {
    target: { value: nextDate },
  });
  expect(screen.getByRole("region", { name: "Map scope" })).toHaveTextContent(
    "0 jobs",
  );
  await user.click(
    screen.getByRole("button", { name: "Add Delivery / Collection" }),
  );
  await user.type(screen.getByLabelText("Customer"), "Alder Brewery");
  await user.type(
    screen.getByRole("textbox", { name: "Address / Area" }),
    "1 Example Lane",
  );
  await user.type(screen.getByRole("textbox", { name: "Postcode" }), "nw107aa");
  await user.type(
    screen.getByRole("spinbutton", { name: "Estimated customer charge (£)" }),
    "100",
  );
  await user.click(screen.getByRole("button", { name: "Add job" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(screen.getByRole("table")).toHaveTextContent("NW10 7AA");
  expect(
    screen.getByText("£100.00", { selector: ".estimate strong" }),
  ).toBeInTheDocument();
  expect(screen.getByRole("region", { name: "Map scope" })).toHaveTextContent(
    nextDate + " · 1 jobs",
  );
  fireEvent.change(screen.getByLabelText("Dashboard date"), {
    target: { value: localDateKey() },
  });
  expect(screen.getByText("£785.00")).toBeInTheDocument();
});

it("shows cancelled jobs by default and restores them after filtering without changing charges", async () => {
  render(<App />);
  const user = userEvent.setup();
  const filter = screen.getByRole("checkbox", { name: "Show cancelled jobs" });
  expect(filter).toBeChecked();
  expect(screen.getByRole("table")).toHaveTextContent("Cancelled");
  expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(
    13,
  );
  await user.click(filter);
  expect(screen.getByRole("table")).not.toHaveTextContent("Cancelled");
  expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(
    12,
  );
  expect(screen.getByText("£785.00")).toBeInTheDocument();
  await user.click(filter);
  expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(
    13,
  );
  expect(screen.getByText("£785.00")).toBeInTheDocument();
});
