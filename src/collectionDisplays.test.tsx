import { expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { AssignmentJobDetails } from "./AssignmentJobs";
import { RouteManifest } from "./RouteManifest";
import { CargoDetails } from "./CargoDetails";
import { createWorkspaceState, workspaceReducer } from "./workspaceState";
import type { Route } from "./routeModels";
it.each([false, true])(
  "preserves collection description, notes and optional products in assignment and manifest displays (products=%s)",
  (products) => {
    const description = "8 empty 30L kegs at the back entrance.";
    const date = "2035-03-14";
    let state = workspaceReducer(createWorkspaceState([]), {
      type: "submitRequest",
      input: {
        id: "collection",
        breweryId: "alder",
        type: "Collection",
        date,
        at: "2035-03-01T12:00:00Z",
        address: "1 Fictional Lane",
        postcode: "W2 6BD",
        collectionDescription: description,
        notes: "Ring bell first",
        lines: products
          ? [
              {
                id: "line",
                productId: "alder-pale-packaged",
                optionId: "alder-pale-packaged",
                quantity: 5,
              },
            ]
          : [],
      },
    });
    state = workspaceReducer(state, {
      type: "reviewRequest",
      id: "collection",
      status: "Accepted",
      at: "2035-03-01T13:00:00Z",
    });
    const job = state.jobs[0];
    const route: Route = {
      id: "route",
      name: "Demo Collection",
      date,
      driverId: "d1",
      stops: [{ id: "stop", jobId: job.id }],
      status: "Draft",
      color: "#d8b266",
      changedSinceDispatch: false,
    };
    render(
      <>
        <section aria-label="Assignment details">
          <AssignmentJobDetails job={job} />
        </section>
        <section aria-label="Job cargo details">
          <CargoDetails job={job} />
        </section>
        <RouteManifest route={route} jobs={[job]} onClose={() => {}} />
      </>,
    );
    for (const region of [
      screen.getByRole("region", { name: "Assignment details" }),
      screen.getByRole("region", { name: "Job cargo details" }),
      screen.getByRole("dialog"),
    ]) {
      expect(region).toHaveTextContent(description);
      expect(region).toHaveTextContent("Ring bell first");
      expect(region).not.toHaveTextContent("Product not supplied");
      if (products) expect(region).toHaveTextContent("Pale Ale");
    }
    const manifest = screen.getByRole("dialog");
    expect(within(manifest).getByRole("table")).toHaveTextContent(
      products ? "5 cases" : "Not structured — see description",
    );
  },
);
