import { it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RouteManifest } from "./RouteManifest";
import { initialJobs } from "./data";
import type { Route } from "./routeModels";
it("presents ordered product-level cargo and packaging read-only without assigning or confirming work", async () => {
  const job = {
    ...initialJobs[0],
    notes: "Fictional goods",
    items: [
      {
        id: "a",
        productId: "citrus-lemonade",
        quantity: 4,
        unit: "cases" as const,
      },
      {
        id: "b",
        description: "Sample return crates",
        quantity: 2,
        unit: "boxes" as const,
        weight: { kg: 10, verified: true },
      },
    ],
  };
  const route: Route = {
    id: "r",
    name: "Afternoon demo",
    date: job.date,
    driverId: "d1",
    status: "Draft",
    color: "gold",
    changedSinceDispatch: false,
    stops: [{ id: "s", jobId: job.id }],
  };
  const close = vi.fn();
  render(<RouteManifest route={route} jobs={[job]} onClose={close} />);
  const dialog = screen.getByRole("dialog");
  expect(dialog).toHaveTextContent("Alex Morgan");
  expect(dialog).toHaveTextContent(route.date);
  const table = screen.getByRole("table", { name: "Route product manifest" });
  expect(table).toHaveTextContent("Lemonade");
  expect(table).toHaveTextContent("275ml");
  expect(table).toHaveTextContent("4 cases");
  expect(table).toHaveTextContent("Sample return crates");
  expect(table).toHaveTextContent("Unknown");
  expect(dialog).toHaveTextContent("Partially known · 10 kg known");
  expect(within(dialog).queryByRole("checkbox")).not.toBeInTheDocument();
  expect(within(dialog).queryByRole("textbox")).not.toBeInTheDocument();
  await userEvent.click(
    screen.getByRole("button", { name: "Close loading manifest" }),
  );
  expect(close).toHaveBeenCalledOnce();
  expect(route.stops).toEqual([{ id: "s", jobId: job.id }]);
});
