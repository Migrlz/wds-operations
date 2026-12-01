import { useState } from "react";
import type { BreweryPackaging, BreweryProduct } from "./requestModels";
import type { WorkspaceDispatch } from "./workspaceState";
import { cargoUnits } from "./cargo";
import type { CargoUnit, Packaging, Product } from "./productModels";
const blankOption = (): BreweryPackaging => ({
  id: crypto.randomUUID(),
  label: "",
  unit: "cases",
  packaging: { format: "Unspecified", verification: "Unspecified" },
});
export function CatalogueEditor({
  breweryId,
  products,
  dispatch,
}: {
  breweryId: string;
  products: BreweryProduct[];
  dispatch: WorkspaceDispatch;
}) {
  const [editing, setEditing] = useState<BreweryProduct | null>(null);
  const [saved, setSaved] = useState(false);
  const own = products.filter((p) => p.customerId === breweryId && !p.archived);
  const updateOption = (id: string, update: Partial<BreweryPackaging>) =>
    setEditing(
      (p) =>
        p && {
          ...p,
          options: p.options.map((o) =>
            o.id === id ? { ...o, ...update } : o,
          ),
        },
    );
  return (
    <details className="brewery-catalogue panel">
      <summary>Manage my demo product catalogue</summary>
      <p>
        Changes apply only to this brewery's demo request catalogue and persist
        in the local development database. Existing requests keep their product
        snapshots. User-entered sizes are unverified; no stock, prices or
        weights are inferred.
      </p>
      <div className="catalogue-product-list">
        {own.map((product) => (
          <button
            key={product.id}
            onClick={() => {
              setEditing(structuredClone(product));
              setSaved(false);
            }}
          >
            Edit {product.name}
          </button>
        ))}
        <button
          className="gold-button"
          onClick={() => {
            setEditing({
              id: crypto.randomUUID(),
              customerId: breweryId,
              name: "",
              category: breweryId === "citrus" ? "Soft drink" : "Goods",
              options: [blankOption()],
            });
            setSaved(false);
          }}
        >
          Add product
        </button>
      </div>
      {editing && (
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            if (
              !editing.name.trim() ||
              !editing.options.length ||
              editing.options.some((o) => !o.label.trim())
            )
              return;
            const saved = await dispatch({
              type: "saveBreweryProduct",
              breweryId,
              product: editing,
            });
            if (saved === false) return;
            setEditing(null);
            setSaved(true);
          }}
        >
          <h3>
            {own.some((p) => p.id === editing.id)
              ? "Edit product"
              : "New product"}
          </h3>
          <div className="request-form-grid">
            <label>
              Product name
              <input
                required
                maxLength={100}
                value={editing.name}
                onChange={(e) =>
                  setEditing({ ...editing, name: e.target.value })
                }
              />
            </label>
            <label>
              Product category
              <select
                value={editing.category}
                onChange={(e) =>
                  setEditing({
                    ...editing,
                    category: e.target.value as Product["category"],
                  })
                }
              >
                {["Beer", "Soft drink", "Goods"].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
          </div>
          {editing.options.map((option, index) => (
            <fieldset key={option.id}>
              <legend>Packaging option {index + 1}</legend>
              <div className="request-form-grid">
                <label>
                  Packaging label
                  <input
                    aria-label={"Packaging label " + (index + 1)}
                    required
                    maxLength={120}
                    value={option.label}
                    placeholder="Describe your packaging"
                    onChange={(e) =>
                      updateOption(option.id, { label: e.target.value })
                    }
                  />
                </label>
                <label>
                  Cargo unit
                  <select
                    aria-label={"Catalogue cargo unit " + (index + 1)}
                    value={option.unit}
                    onChange={(e) =>
                      updateOption(option.id, {
                        unit: e.target.value as CargoUnit,
                      })
                    }
                  >
                    {cargoUnits.map((u) => (
                      <option key={u} value={u}>
                        {u === "units" ? "Individual units" : u}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Format
                  <select
                    aria-label={"Catalogue format " + (index + 1)}
                    value={option.packaging.format}
                    onChange={(e) =>
                      updateOption(option.id, {
                        packaging: {
                          ...option.packaging,
                          format: e.target.value as Packaging["format"],
                        },
                      })
                    }
                  >
                    {["Unspecified", "Packaged", "Bottles", "Cans", "Keg"].map(
                      (f) => (
                        <option key={f}>{f}</option>
                      ),
                    )}
                  </select>
                </label>
                <label>
                  Package size (optional, unverified)
                  <input
                    aria-label={"Catalogue size " + (index + 1)}
                    maxLength={60}
                    value={option.packaging.size ?? ""}
                    onChange={(e) =>
                      updateOption(option.id, {
                        packaging: {
                          ...option.packaging,
                          size: e.target.value || undefined,
                        },
                      })
                    }
                  />
                </label>
              </div>
              <button
                type="button"
                disabled={editing.options.length === 1}
                onClick={() =>
                  setEditing({
                    ...editing,
                    options: editing.options.filter((o) => o.id !== option.id),
                  })
                }
              >
                Remove packaging option {index + 1}
              </button>
            </fieldset>
          ))}
          <div className="request-actions">
            <button
              type="button"
              onClick={() =>
                setEditing({
                  ...editing,
                  options: [...editing.options, blankOption()],
                })
              }
            >
              Add packaging option
            </button>
            <button className="gold-button" type="submit">
              Save catalogue product
            </button>
            <button type="button" onClick={() => setEditing(null)}>
              Cancel product editing
            </button>
            {own.some((p) => p.id === editing.id) && (
              <button
                type="button"
                onClick={async () => {
                  const saved = await dispatch({
                    type: "archiveBreweryProduct",
                    breweryId,
                    id: editing.id,
                    expectedVersion: editing.version,
                  });
                  if (saved === false) return;
                  setEditing(null);
                  setSaved(true);
                }}
              >
                Archive product
              </button>
            )}
          </div>
        </form>
      )}
      {saved && <p role="status">Demo catalogue updated.</p>}
    </details>
  );
}
