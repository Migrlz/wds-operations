import {
  catalogueCustomers,
  packagingText,
  productCatalogue,
} from "./catalogue";
import { cargoUnits } from "./cargo";
import { initialJobs, type Job } from "./data";
import { normalizePostcode } from "./jobQueries";
import { operationsReducer, type OperationsAction } from "./operations";
import type {
  BreweryProduct,
  DeliveryRequest,
  RequestInput,
  RequestStatus,
  WorkspaceState,
} from "./requestModels";
export type WorkspaceAction = (
  | OperationsAction
  | { type: "submitRequest"; input: RequestInput; resubmit?: boolean }
  | {
      type: "reviewRequest";
      id: string;
      status: Exclude<RequestStatus, "New">;
      note?: string;
      at: string;
    }
  | { type: "saveBreweryProduct"; breweryId: string; product: BreweryProduct }
  | { type: "archiveBreweryProduct"; breweryId: string; id: string }
  | { type: "setJobCharge"; jobId: string; charge?: number }
) & { expectedVersion?: number };
export type WorkspaceDispatch = (
  action: WorkspaceAction,
) => void | Promise<boolean>;
export function initialBreweryProducts(): BreweryProduct[] {
  const products: BreweryProduct[] = [];
  for (const source of productCatalogue) {
    let product = products.find(
      (p) => p.customerId === source.customerId && p.name === source.name,
    );
    if (!product) {
      product = {
        id: source.id,
        customerId: source.customerId,
        name: source.name,
        category: source.category,
        options: [],
      };
      products.push(product);
    }
    const unit = source.packaging.format === "Keg" ? "kegs" : "cases";
    product.options.push({
      id: source.id,
      unit,
      label: unit + " · " + packagingText(source.packaging),
      packaging: { ...source.packaging },
    });
  }
  return products;
}
export function createWorkspaceState(
  jobs: Job[] = initialJobs,
): WorkspaceState {
  return {
    jobs,
    routes: [],
    offRoute: [],
    message: "",
    requests: [],
    breweryProducts: initialBreweryProducts(),
  };
}
const fail = (state: WorkspaceState, message: string) => ({
  ...state,
  message,
});
export function requestInputError(
  input: RequestInput,
  products: BreweryProduct[],
): string {
  if (!catalogueCustomers.some((b) => b.id === input.breweryId))
    return "Choose a demo brewery account.";
  if (!["Delivery", "Collection"].includes(input.type) || !input.address.trim())
    return "Enter a destination address and request type.";
  if (!normalizePostcode(input.postcode))
    return "Enter a valid full UK postcode, for example E1 6AN.";
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(input.date) ||
    !Number.isFinite(Date.parse(input.date)) ||
    new Date(input.date).toISOString().slice(0, 10) !== input.date
  )
    return "Enter a valid requested date.";
  if (!input.id || !input.at)
    return "Request reference and submission time are required.";
  if (input.type === "Delivery" && !input.lines.length)
    return "Add at least one product line.";
  const description = input.collectionDescription?.trim() ?? "";
  if (
    input.type === "Collection" &&
    !input.lines.length &&
    (description.length < 10 || !/\p{L}/u.test(description))
  )
    return "Describe what needs collecting (at least 10 characters, including letters), or add product lines.";
  if (description.length > 2000)
    return "Keep the collection description to 2,000 characters or fewer.";
  if (new Set(input.lines.map((l) => l.id)).size !== input.lines.length)
    return "Product line IDs must be unique.";
  for (const line of input.lines) {
    const product = products.find(
      (p) =>
        p.id === line.productId &&
        p.customerId === input.breweryId &&
        !p.archived,
    );
    if (!product || !product.options.some((o) => o.id === line.optionId))
      return "Choose a product and packaging option from this brewery's catalogue.";
    if (
      !Number.isInteger(line.quantity) ||
      line.quantity < 1 ||
      line.quantity > 100000
    )
      return "Each quantity must be a positive whole number.";
  }
  return "";
}
export function workspaceReducer(
  state: WorkspaceState,
  action: WorkspaceAction,
): WorkspaceState {
  if (action.type === "submitRequest") {
    const input = action.input;
    const error = requestInputError(input, state.breweryProducts);
    if (error) return fail(state, error);
    const existing = state.requests.find((r) => r.id === input.id);
    if (
      action.resubmit
        ? !existing ||
          existing.status !== "Changes requested" ||
          existing.brewery.id !== input.breweryId
        : !!existing
    )
      return fail(
        state,
        "This request cannot be submitted in its current state.",
      );
    const request: DeliveryRequest = {
      id: input.id,
      brewery: { ...catalogueCustomers.find((b) => b.id === input.breweryId)! },
      type: input.type,
      destinationName: input.destinationName?.trim() || undefined,
      address: input.address.trim(),
      postcode: normalizePostcode(input.postcode)!,
      date: input.date,
      items: input.lines.map((line) => {
        const product = state.breweryProducts.find(
          (p) => p.id === line.productId,
        )!;
        const option = product.options.find((o) => o.id === line.optionId)!;
        return {
          id: line.id,
          productId: product.id,
          description: product.name,
          quantity: line.quantity,
          unit: option.unit,
          packaging: { ...option.packaging },
          optionId: option.id,
          packagingLabel: option.label,
        };
      }),
      notes: input.notes?.trim() || undefined,
      collectionDescription:
        input.type === "Collection"
          ? input.collectionDescription?.trim() || undefined
          : undefined,
      status: "New",
      history: [
        ...(existing?.history ?? []),
        {
          status: "New",
          at: input.at,
          actor: "Brewery",
          note: existing
            ? "Revised demo request submitted."
            : "Demo request submitted for review.",
        },
      ],
    };
    return {
      ...state,
      requests: existing
        ? state.requests.map((r) => (r.id === request.id ? request : r))
        : [request, ...state.requests],
      message:
        "Demo request submitted. Awaiting operations review; no active job or external message created.",
    };
  }
  if (action.type === "reviewRequest") {
    const request = state.requests.find((r) => r.id === action.id);
    const allowed =
      request &&
      (request.status === "New" ||
        (request.status === "Changes requested" &&
          action.status === "Rejected"));
    if (!allowed)
      return fail(
        state,
        "This request has already been reviewed or needs a brewery revision.",
      );
    if (action.status !== "Accepted" && !action.note?.trim())
      return fail(
        state,
        "Enter a review note before requesting changes or rejecting.",
      );
    const jobId = "request-job-" + request.id;
    if (
      action.status === "Accepted" &&
      state.jobs.some((j) => j.id === jobId || j.requestId === request.id)
    )
      return fail(state, "A job already exists for this request.");
    const updated: DeliveryRequest = {
      ...request,
      status: action.status,
      acceptedJobId: action.status === "Accepted" ? jobId : undefined,
      history: [
        ...request.history,
        {
          status: action.status,
          at: action.at,
          actor: "Operations",
          note: action.note?.trim() || undefined,
        },
      ],
    };
    const job: Job = {
      id: jobId,
      requestId: request.id,
      date: request.date,
      customer: { ...request.brewery },
      address: [request.destinationName, request.address]
        .filter(Boolean)
        .join(", "),
      postcode: request.postcode,
      type: request.type,
      items: request.items.map((l) => ({
        ...l,
        description: l.description + " — " + l.packagingLabel,
        packaging: l.packaging && { ...l.packaging },
      })),
      notes: request.notes,
      collectionDescription: request.collectionDescription,
      driverId: "",
      status: "Pending",
    };
    return {
      ...state,
      requests: state.requests.map((r) => (r.id === request.id ? updated : r)),
      jobs: action.status === "Accepted" ? [job, ...state.jobs] : state.jobs,
      message:
        action.status === "Accepted"
          ? "Request accepted as one unassigned job. Customer charge is not set. No notifications sent."
          : "Request status updated locally. No brewery notification sent.",
    };
  }
  if (action.type === "setJobCharge") {
    if (
      action.charge !== undefined &&
      (!Number.isFinite(action.charge) ||
        action.charge < 0 ||
        action.charge > 1000000)
    )
      return fail(state, "Enter a valid non-negative customer charge.");
    if (!state.jobs.some((j) => j.id === action.jobId))
      return fail(state, "Job unavailable.");
    return {
      ...state,
      jobs: state.jobs.map((j) =>
        j.id === action.jobId ? { ...j, charge: action.charge } : j,
      ),
      message: "Customer charge updated in local demo state.",
    };
  }
  if (action.type === "saveBreweryProduct") {
    const p = action.product;
    const existing = state.breweryProducts.find(
      (product) => product.id === p.id,
    );
    if (
      !catalogueCustomers.some((b) => b.id === action.breweryId) ||
      p.customerId !== action.breweryId ||
      (existing && existing.customerId !== action.breweryId) ||
      !p.id ||
      !p.name.trim() ||
      !["Beer", "Soft drink", "Goods"].includes(p.category) ||
      !p.options.length ||
      new Set(p.options.map((o) => o.id)).size !== p.options.length ||
      p.options.some(
        (o) =>
          !o.id ||
          !o.label.trim() ||
          !cargoUnits.includes(o.unit) ||
          !["Packaged", "Bottles", "Cans", "Keg", "Unspecified"].includes(
            o.packaging.format,
          ),
      )
    )
      return fail(
        state,
        "Enter a product name and valid packaging options for the current brewery.",
      );
    // Preserve source-confirmed packaging only when its specification is unchanged.
    const product: BreweryProduct = {
      ...p,
      name: p.name.trim(),
      archived: false,
      options: p.options.map((o) => {
        const original = existing?.options.find((old) => old.id === o.id);
        const unchanged =
          original &&
          original.packaging.format === o.packaging.format &&
          original.packaging.size === o.packaging.size &&
          original.label === o.label &&
          original.unit === o.unit;
        return {
          ...o,
          label: o.label.trim(),
          packaging: {
            ...o.packaging,
            verification: unchanged
              ? original.packaging.verification
              : o.packaging.size
                ? "Unverified"
                : "Unspecified",
          },
        };
      }),
    };
    return {
      ...state,
      breweryProducts: existing
        ? state.breweryProducts.map((p) => (p.id === product.id ? product : p))
        : [...state.breweryProducts, product],
      message:
        "Demo brewery catalogue saved. Existing request and job snapshots are unchanged.",
    };
  }
  if (action.type === "archiveBreweryProduct")
    return {
      ...state,
      breweryProducts: state.breweryProducts.map((p) =>
        p.id === action.id && p.customerId === action.breweryId
          ? { ...p, archived: true }
          : p,
      ),
      message:
        "Product archived from new request entry. Historical requests retain their details.",
    };
  return { ...state, ...operationsReducer(state, action) };
}
