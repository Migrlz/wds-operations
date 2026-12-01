import { useEffect, useRef, useState } from "react";
import { Plus, X } from "lucide-react";
import { drivers, statuses } from "./data";
import type { Job } from "./data";
import { normalizePostcode } from "./jobQueries";
import {
  catalogueCustomers,
  catalogueCustomer,
  productsForCustomer,
  productCatalogue,
  productLabel,
  productForLine,
  packagingText,
} from "./catalogue";
import { cargoUnits } from "./cargo";
import type {
  JobLineItem,
  CargoUnit,
  CargoContents,
  Packaging,
} from "./productModels";
import "./job-entry.css";
export function AddJob({
  date,
  onClose,
  onSave,
}: {
  date: string;
  onClose: () => void;
  onSave: (job: Job) => void | Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [jobId] = useState(() => crypto.randomUUID());
  const [customer, setCustomer] = useState("");
  const [lines, setLines] = useState<JobLineItem[]>([]);
  useEffect(() => {
    const previous = document.activeElement;
    const node = dialog.current;
    node?.showModal();
    return () => {
      node?.close();
      if (previous instanceof HTMLElement && previous.isConnected)
        previous.focus();
    };
  }, []);
  const update = (id: string, change: Partial<JobLineItem>) =>
    setLines((items) =>
      items.map((item) => (item.id === id ? { ...item, ...change } : item)),
    );
  const products = productsForCustomer(customer);
  return (
    <dialog
      className="job-entry"
      ref={dialog}
      aria-labelledby="dialog-title"
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="dialog-heading">
        <div>
          <span className="eyebrow">LOCAL DEMO · QUICK ENTRY</span>
          <h2 id="dialog-title">Add Delivery / Collection</h2>
        </div>
        <button
          className="icon-button"
          aria-label="Close dialog"
          onClick={onClose}
        >
          <X />
        </button>
      </div>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          const get = (key: string) => String(form.get(key) ?? "").trim();
          const postcode = normalizePostcode(get("postcode"));
          if (!postcode) {
            setError("Enter a valid full UK postcode, for example E1 6AN.");
            return;
          }
          const customerRecord = catalogueCustomer(customer);
          const driverId = get("driverId");
          const rawStatus = get("status");
          const status = (
            rawStatus === "Auto"
              ? driverId
                ? "Assigned"
                : "Pending"
              : rawStatus
          ) as Job["status"];
          if (!customer.trim() || !get("address") || !get("date")) {
            setError("Enter a customer, address and requested date.");
            return;
          }
          if (status === "Assigned" && !driverId) {
            setError("Select a driver for an assigned job.");
            return;
          }
          for (const line of lines) {
            const product = productForLine(line);
            if (
              (line.productId &&
                (!product || product.customerId !== customerRecord?.id)) ||
              (!line.productId && !line.description?.trim())
            ) {
              setError(
                "Choose a product for the current brewery, or enter an unlisted product description.",
              );
              return;
            }
            if (
              !Number.isInteger(line.quantity) ||
              line.quantity <= 0 ||
              !cargoUnits.includes(line.unit)
            ) {
              setError(
                "Each product line needs a positive whole quantity and cargo unit.",
              );
              return;
            }
            if (
              line.weight &&
              (!Number.isFinite(line.weight.kg) || line.weight.kg < 0)
            ) {
              setError("Line weights must be non-negative numbers.");
              return;
            }
          }
          const charge = Number(get("charge"));
          if (!Number.isFinite(charge) || charge < 0) {
            setError("Enter a non-negative customer charge.");
            return;
          }
          const legacyQuantity = get("quantity")
            ? Number(get("quantity"))
            : undefined;
          if (
            !lines.length &&
            legacyQuantity !== undefined &&
            (!Number.isInteger(legacyQuantity) || legacyQuantity <= 0)
          ) {
            setError(
              "Load quantity must be a positive whole number, or left blank.",
            );
            return;
          }
          if (saving) return;
          setSaving(true);
          try {
            await onSave({
              id: jobId,
              date: get("date"),
              customer: {
                id: customerRecord?.id ?? crypto.randomUUID(),
                name: customer.trim(),
              },
              address: get("address"),
              postcode,
              type: get("type") as Job["type"],
              driverId,
              charge,
              status,
              notes: get("notes") || undefined,
              ...(lines.length
                ? {
                    items: lines.map((l) => ({
                      ...l,
                      description: l.description?.trim() || undefined,
                      notes: l.notes?.trim() || undefined,
                    })),
                  }
                : legacyQuantity !== undefined
                  ? {
                      quantity: legacyQuantity,
                      load: get("load") as Job["load"],
                    }
                  : {}),
            });
          } finally {
            setSaving(false);
          }
        }}
      >
        <div className="form-grid">
          <label>
            Customer / brewery
            <input
              aria-label="Customer"
              name="customer"
              value={customer}
              onChange={(e) => setCustomer(e.target.value)}
              list="catalogue-customers"
              required
              maxLength={100}
              autoFocus
            />
            <datalist id="catalogue-customers">
              {catalogueCustomers.map((c) => (
                <option key={c.id} value={c.name} />
              ))}
            </datalist>
          </label>
          <label>
            Delivery or collection
            <select aria-label="Job type" name="type">
              <option>Delivery</option>
              <option>Collection</option>
            </select>
          </label>
          <label className="full">
            Address
            <input
              aria-label="Address / Area"
              name="address"
              required
              maxLength={180}
              autoComplete="street-address"
            />
          </label>
          <label>
            Full UK postcode
            <input
              aria-label="Postcode"
              name="postcode"
              required
              maxLength={10}
              placeholder="E1 6AN"
              autoComplete="postal-code"
            />
          </label>
          <label>
            Requested date
            <input
              aria-label="Requested date"
              name="date"
              type="date"
              required
              defaultValue={date}
            />
          </label>
          <label>
            Customer charge (£)
            <input
              aria-label="Estimated customer charge (£)"
              name="charge"
              type="number"
              min="0"
              max="1000000"
              step="0.01"
              required
              placeholder="0.00"
            />
          </label>
          <label>
            Assigned driver (optional)
            <select aria-label="Driver" name="driverId">
              <option value="">Unassigned</option>
              {drivers.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
          <label className="full">
            Notes (optional)
            <textarea name="notes" maxLength={1000} rows={2} />
          </label>
        </div>
        <details className="products-load">
          <summary>Products &amp; Load (optional)</summary>
          <p className="panel-note">
            Register an urgent job without cargo details. Unknown loads and
            weights stay unknown. Catalogue examples do not establish WDS
            orders.
          </p>
          <button
            type="button"
            className="gold-button"
            onClick={() =>
              setLines((items) => [
                ...items,
                {
                  id: crypto.randomUUID(),
                  quantity: 1,
                  unit: "cases",
                  contents: "Unspecified",
                },
              ])
            }
          >
            <Plus size={16} />
            Add product line
          </button>
          {lines.map((line, index) => {
            const product = productForLine(line);
            return (
              <fieldset className="product-line" key={line.id}>
                <legend>Product line {index + 1}</legend>
                <div className="form-grid">
                  <label className="full">
                    Product
                    <select
                      aria-label={"Product " + (index + 1)}
                      value={line.productId ?? ""}
                      onChange={(e) => {
                        const selected = productCatalogue.find(
                          (p) => p.id === e.target.value,
                        );
                        update(line.id, {
                          productId: selected?.id,
                          description: undefined,
                          packaging: selected
                            ? { ...selected.packaging }
                            : undefined,
                          unit:
                            selected?.packaging.format === "Keg"
                              ? "kegs"
                              : "cases",
                        });
                      }}
                    >
                      <option value="">
                        Unlisted product / custom description
                      </option>
                      {product &&
                        !products.some((p) => p.id === product.id) && (
                          <option value={product.id} disabled>
                            {productLabel(product)} · different brewery
                          </option>
                        )}
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {productLabel(p)}
                        </option>
                      ))}
                    </select>
                  </label>
                  {!line.productId && (
                    <label className="full">
                      Custom description
                      <input
                        aria-label={"Custom description " + (index + 1)}
                        value={line.description ?? ""}
                        onChange={(e) =>
                          update(line.id, { description: e.target.value })
                        }
                        required
                        maxLength={180}
                      />
                    </label>
                  )}
                  <label>
                    Quantity
                    <input
                      aria-label={"Quantity " + (index + 1)}
                      type="number"
                      required
                      min="1"
                      max="100000"
                      step="1"
                      value={line.quantity || ""}
                      onChange={(e) =>
                        update(line.id, { quantity: Number(e.target.value) })
                      }
                    />
                  </label>
                  <label>
                    Cargo unit
                    <select
                      aria-label={"Cargo unit " + (index + 1)}
                      value={line.unit}
                      onChange={(e) =>
                        update(line.id, { unit: e.target.value as CargoUnit })
                      }
                    >
                      {cargoUnits.map((unit) => (
                        <option key={unit} value={unit}>
                          {unit === "units" ? "Individual units" : unit}
                        </option>
                      ))}
                    </select>
                  </label>
                  {(line.unit === "kegs" || line.unit === "pallets") && (
                    <label>
                      Contents
                      <select
                        aria-label={"Contents " + (index + 1)}
                        value={line.contents ?? "Unspecified"}
                        onChange={(e) =>
                          update(line.id, {
                            contents: e.target.value as CargoContents,
                          })
                        }
                      >
                        {["Unspecified", "Full", "Empty"].map((v) => (
                          <option key={v}>{v}</option>
                        ))}
                      </select>
                    </label>
                  )}
                  {!line.productId && (
                    <>
                      <label>
                        Packaging format
                        <select
                          aria-label={"Packaging format " + (index + 1)}
                          value={line.packaging?.format ?? "Unspecified"}
                          onChange={(e) =>
                            update(line.id, {
                              packaging: {
                                format: e.target.value as Packaging["format"],
                                verification: "Unspecified",
                              },
                            })
                          }
                        >
                          {[
                            "Unspecified",
                            "Packaged",
                            "Bottles",
                            "Cans",
                            "Keg",
                          ].map((v) => (
                            <option key={v}>{v}</option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Package size (unverified, optional)
                        <input
                          aria-label={"Package size " + (index + 1)}
                          value={line.packaging?.size ?? ""}
                          maxLength={60}
                          onChange={(e) =>
                            update(line.id, {
                              packaging: {
                                format: line.packaging?.format ?? "Unspecified",
                                size: e.target.value || undefined,
                                verification: e.target.value
                                  ? "Unverified"
                                  : "Unspecified",
                              },
                            })
                          }
                        />
                      </label>
                    </>
                  )}
                  <label>
                    Entire line weight (kg, optional)
                    <input
                      aria-label={"Line weight kg " + (index + 1)}
                      type="number"
                      min="0"
                      max="10000000"
                      step="0.01"
                      value={line.weight?.kg ?? ""}
                      onChange={(e) =>
                        update(line.id, {
                          weight:
                            e.target.value === ""
                              ? undefined
                              : {
                                  kg: Number(e.target.value),
                                  verified: line.weight?.verified ?? false,
                                },
                        })
                      }
                    />
                  </label>
                  <label className="weight-verification">
                    <input
                      aria-label={"Verified line weight " + (index + 1)}
                      type="checkbox"
                      disabled={!line.weight}
                      checked={line.weight?.verified ?? false}
                      onChange={(e) =>
                        line.weight &&
                        update(line.id, {
                          weight: {
                            ...line.weight,
                            verified: e.target.checked,
                          },
                        })
                      }
                    />
                    I verified this total line weight
                  </label>
                  <label className="full">
                    Line notes (optional)
                    <input
                      aria-label={"Line notes " + (index + 1)}
                      maxLength={500}
                      value={line.notes ?? ""}
                      onChange={(e) =>
                        update(line.id, { notes: e.target.value })
                      }
                    />
                  </label>
                </div>
                {product && (
                  <p className="product-specification">
                    {packagingText(line.packaging)}
                    {product.specificationNote
                      ? " · " + product.specificationNote
                      : ""}
                  </p>
                )}
                <button
                  type="button"
                  onClick={() =>
                    setLines((items) => items.filter((l) => l.id !== line.id))
                  }
                  aria-label={"Remove product line " + (index + 1)}
                >
                  Remove line
                </button>
              </fieldset>
            );
          })}
          <details className="legacy-load">
            <summary>Unlisted aggregate load</summary>
            <p>
              Use this when only a total quantity is available. Product lines,
              when present, replace this aggregate.
            </p>
            <div className="form-grid">
              <label>
                Load quantity (optional)
                <input
                  aria-label="Load quantity"
                  name="quantity"
                  type="number"
                  min="1"
                  max="100000"
                  step="1"
                  disabled={!!lines.length}
                />
              </label>
              <label>
                Load type
                <select
                  aria-label="Load type"
                  name="load"
                  disabled={!!lines.length}
                >
                  <option>Cases</option>
                  <option>Kegs</option>
                  <option>Pallets</option>
                </select>
              </label>
            </div>
          </details>
        </details>
        <details className="advanced-job">
          <summary>Advanced job status</summary>
          <label>
            Status
            <select name="status">
              <option value="Auto">
                Automatic · Pending, or Assigned with driver
              </option>
              {statuses.map((status) => (
                <option key={status}>{status}</option>
              ))}
            </select>
          </label>
        </details>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <p className="panel-note">
          Fictional demo orders only. No fixed dispatch time or driver
          notifications. Saving shows the requested date if different. Saved
          jobs persist in the local development database.
        </p>
        <div className="dialog-actions">
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="gold-button" type="submit" disabled={saving}>
            <Plus size={17} />
            Add job
          </button>
        </div>
      </form>
    </dialog>
  );
}
