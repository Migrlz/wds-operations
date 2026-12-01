import { it, expect, vi } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AddJob } from "./AddJob";
import { jobCargo } from "./cargo";
const date = "2026-10-22";
async function setup(customer = "Canal Works") {
  const save = vi.fn();
  render(<AddJob date={date} onSave={save} onClose={() => {}} />);
  const user = userEvent.setup();
  await user.type(screen.getByLabelText("Customer"), customer);
  await user.type(screen.getByLabelText("Address / Area"), "1 Fictional Lane");
  await user.type(screen.getByLabelText("Postcode"), "nw107aa");
  await user.type(screen.getByLabelText("Estimated customer charge (£)"), "75");
  return { user, save };
}
it("creates an urgent job on the planning date without requiring product details or assuming a load", async () => {
  const { user, save } = await setup();
  expect(screen.getByLabelText("Requested date")).toHaveValue(date);
  await user.click(screen.getByRole("button", { name: "Add job" }));
  expect(save).toHaveBeenCalledOnce();
  const job = save.mock.calls[0][0];
  expect(job).toMatchObject({
    date,
    postcode: "NW10 7AA",
    charge: 75,
    status: "Pending",
    driverId: "",
  });
  expect(job.items).toBeUndefined();
  expect(job.quantity).toBeUndefined();
  expect(job.load).toBeUndefined();
  expect(jobCargo(job).weightState).toBe("Unknown");
});
it("accepts a later requested date and optional driver without assigning a route", async () => {
  const { user, save } = await setup();
  fireEvent.change(screen.getByLabelText("Requested date"), {
    target: { value: "2026-10-23" },
  });
  await user.selectOptions(screen.getByLabelText("Driver"), "d1");
  await user.click(screen.getByRole("button", { name: "Add job" }));
  expect(save.mock.calls[0][0]).toMatchObject({
    date: "2026-10-23",
    driverId: "d1",
    status: "Assigned",
  });
});
it("filters catalogue products by brewery, saves multiple lines and custom goods, and supports line removal", async () => {
  const { user, save } = await setup();
  await user.click(screen.getByText("Products & Load (optional)"));
  await user.click(screen.getByRole("button", { name: "Add product line" }));
  const first = screen.getByLabelText("Product 1");
  expect(within(first).getAllByRole("option")).toHaveLength(3);
  expect(first).not.toHaveTextContent("Reliance");
  await user.selectOptions(first, "canal-easy-packaged");
  fireEvent.change(screen.getByLabelText("Quantity 1"), {
    target: { value: "4" },
  });
  await user.type(screen.getByLabelText("Line weight kg 1"), "20");
  await user.click(screen.getByLabelText("Verified line weight 1"));
  await user.click(screen.getByRole("button", { name: "Add product line" }));
  await user.selectOptions(
    screen.getByLabelText("Product 2"),
    "canal-easy-keg",
  );
  fireEvent.change(screen.getByLabelText("Quantity 2"), {
    target: { value: "2" },
  });
  await user.click(screen.getByRole("button", { name: "Add product line" }));
  await user.type(
    screen.getByLabelText("Custom description 3"),
    "Return crates",
  );
  await user.selectOptions(screen.getByLabelText("Cargo unit 3"), "boxes");
  await user.type(screen.getByLabelText("Line notes 3"), "Keep dry");
  await user.click(screen.getByRole("button", { name: "Add product line" }));
  await user.click(screen.getByLabelText("Remove product line 4"));
  expect(screen.getByLabelText("Load quantity")).toBeDisabled();
  await user.click(screen.getByRole("button", { name: "Add job" }));
  const job = save.mock.calls[0][0];
  expect(job.items).toHaveLength(3);
  expect(job.items[2]).toMatchObject({
    description: "Return crates",
    unit: "boxes",
    notes: "Keep dry",
  });
  expect(new Set(job.items.map((l: { id: string }) => l.id)).size).toBe(3);
  expect(jobCargo(job)).toMatchObject({
    quantities: { cases: 4, unspecifiedKegs: 2, boxes: 1 },
    knownWeightKg: 20,
    weightState: "Partially known",
  });
});
it("rejects invalid postcodes and mismatched brewery products without losing entered lines", async () => {
  const { user, save } = await setup();
  await user.clear(screen.getByLabelText("Postcode"));
  await user.type(screen.getByLabelText("Postcode"), "E1");
  await user.click(screen.getByRole("button", { name: "Add job" }));
  expect(screen.getByRole("alert")).toHaveTextContent("valid full UK postcode");
  expect(save).not.toHaveBeenCalled();
  await user.clear(screen.getByLabelText("Postcode"));
  await user.type(screen.getByLabelText("Postcode"), "E1 6AN");
  await user.click(screen.getByText("Products & Load (optional)"));
  await user.click(screen.getByRole("button", { name: "Add product line" }));
  await user.selectOptions(
    screen.getByLabelText("Product 1"),
    "canal-easy-keg",
  );
  await user.clear(screen.getByLabelText("Customer"));
  await user.type(screen.getByLabelText("Customer"), "Citrus Press");
  await user.click(screen.getByRole("button", { name: "Add job" }));
  expect(screen.getByRole("alert")).toHaveTextContent("current brewery");
  expect(save).not.toHaveBeenCalled();
  expect(screen.getByLabelText("Product 1")).toHaveValue("canal-easy-keg");
});
