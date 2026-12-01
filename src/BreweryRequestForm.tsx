import { useState } from "react";
import { Plus, X } from "lucide-react";
import { requestInputError } from "./workspaceState";
import type {
  DeliveryRequest,
  RequestInput,
  WorkspaceState,
} from "./requestModels";
export function BreweryRequestForm({
  breweryId,
  state,
  date,
  revision,
  onSubmit,
  onCancel,
}: {
  breweryId: string;
  state: WorkspaceState;
  date: string;
  revision?: DeliveryRequest;
  onSubmit: (input: RequestInput) => void | Promise<boolean | void>;
  onCancel: () => void;
}) {
  const products = state.breweryProducts.filter(
      (p) => p.customerId === breweryId && !p.archived,
    ),
    [id] = useState(() => revision?.id ?? crypto.randomUUID());
  const createLine = () => ({
    id: crypto.randomUUID(),
    productId: products[0]?.id ?? "",
    optionId: products[0]?.options[0]?.id ?? "",
    quantity: 1,
  });
  const [lines, setLines] = useState<RequestInput["lines"]>(() =>
    revision
      ? revision.items.map((item) => {
          const product = products.find((p) => p.id === item.productId),
            option = product?.options.find((o) => o.id === item.optionId);
          return {
            id: item.id,
            productId: product?.id ?? "",
            optionId: option?.id ?? "",
            quantity: item.quantity,
          };
        })
      : [createLine()],
  );
  const [type, setType] = useState<RequestInput["type"]>(
    revision?.type ?? "Delivery",
  );
  const [includeProducts, setIncludeProducts] = useState(
    revision?.type === "Collection" && !!revision.items.length,
  );
  const useProducts = type === "Delivery" || includeProducts;
  const [expectedVersion] = useState(revision?.version);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const update = (id: string, change: Partial<RequestInput["lines"][number]>) =>
    setLines((items) =>
      items.map((item) => (item.id === id ? { ...item, ...change } : item)),
    );
  return (
    <section className="panel request-entry">
      <h2>
        {revision ? "Revise request" : "New delivery / collection request"}
      </h2>
      <p className="request-muted">
        {type === "Collection"
          ? "Describe what needs collecting. Catalogue products are optional."
          : "Choose products and packaging from your brewery catalogue."}{" "}
        No charges or driver assignments are required.
      </p>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget),
            value = (name: string) => String(form.get(name) ?? "").trim();
          const input: RequestInput = {
            id,
            expectedVersion,
            breweryId,
            type: value("type") as RequestInput["type"],
            destinationName: value("destinationName"),
            address: value("address"),
            postcode: value("postcode"),
            date: value("date"),
            notes: value("notes"),
            collectionDescription:
              type === "Collection"
                ? value("collectionDescription")
                : undefined,
            lines: useProducts ? lines : [],
            at: new Date().toISOString(),
          };
          const issue = requestInputError(input, state.breweryProducts);
          if (issue) {
            setError(issue);
            return;
          }
          if (saving) return;
          setSaving(true);
          try {
            const saved = await onSubmit(input);
            if (saved === false)
              setError(
                "Request submission could not be confirmed. Review the latest records before retrying; your draft is retained.",
              );
          } finally {
            setSaving(false);
          }
        }}
      >
        <div className="request-form-grid">
          <label>
            Request type
            <select
              name="type"
              value={type}
              onChange={(e) => {
                setType(e.target.value as RequestInput["type"]);
                setError("");
              }}
            >
              <option>Delivery</option>
              <option>Collection</option>
            </select>
          </label>
          <label>
            Requested date
            <input
              name="date"
              type="date"
              required
              defaultValue={revision?.date ?? date}
            />
          </label>
          <label className="request-full">
            Pub / restaurant name (optional)
            <input
              name="destinationName"
              maxLength={160}
              defaultValue={revision?.destinationName}
            />
          </label>
          <label className="request-full">
            Destination address
            <input
              name="address"
              required
              maxLength={220}
              defaultValue={revision?.address}
              autoComplete="street-address"
            />
          </label>
          <label className="request-full">
            Full UK postcode
            <input
              name="postcode"
              required
              maxLength={10}
              placeholder="E1 6AN"
              defaultValue={revision?.postcode}
              autoComplete="postal-code"
            />
          </label>
        </div>
        {type === "Collection" && (
          <section className="collection-request-entry">
            <label>
              What needs collecting?
              <textarea
                name="collectionDescription"
                rows={3}
                maxLength={2000}
                defaultValue={revision?.collectionDescription}
                placeholder="8 empty 30L kegs at the back entrance."
                aria-describedby="collection-description-help"
              />
            </label>
            <p id="collection-description-help" className="request-muted">
              Without product lines, describe the items and collection location
              in at least 10 characters. No catalogue product is required.
            </p>
            <label className="collection-products-toggle">
              <input
                type="checkbox"
                checked={includeProducts}
                onChange={(e) => {
                  setIncludeProducts(e.target.checked);
                  setError("");
                }}
              />
              Include products, quantities and packaging (optional)
            </label>
          </section>
        )}
        {useProducts && (
          <fieldset className="request-products">
            <legend>Products & quantities</legend>
            {lines.map((line, index) => {
              const product = products.find((p) => p.id === line.productId);
              return (
                <div className="request-product-line" key={line.id}>
                  <label>
                    Product
                    <select
                      aria-label={"Request product " + (index + 1)}
                      value={line.productId}
                      onChange={(e) => {
                        const product = products.find(
                          (p) => p.id === e.target.value,
                        );
                        update(line.id, {
                          productId: e.target.value,
                          optionId: product?.options[0]?.id ?? "",
                        });
                      }}
                      required
                    >
                      <option value="">Choose product…</option>
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Quantity
                    <input
                      aria-label={"Request quantity " + (index + 1)}
                      type="number"
                      required
                      min={1}
                      max={100000}
                      step={1}
                      value={line.quantity || ""}
                      onChange={(e) =>
                        update(line.id, { quantity: Number(e.target.value) })
                      }
                    />
                  </label>
                  <label>
                    Packaging
                    <select
                      aria-label={"Request packaging " + (index + 1)}
                      required
                      value={line.optionId}
                      onChange={(e) =>
                        update(line.id, { optionId: e.target.value })
                      }
                    >
                      <option value="">Choose packaging…</option>
                      {product?.options.map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    className="request-remove"
                    aria-label={"Remove request line " + (index + 1)}
                    disabled={type === "Delivery" && lines.length === 1}
                    onClick={() =>
                      setLines((items) =>
                        items.filter((item) => item.id !== line.id),
                      )
                    }
                  >
                    <X size={17} />
                  </button>
                </div>
              );
            })}
            <button
              type="button"
              onClick={() => setLines((items) => [...items, createLine()])}
            >
              <Plus size={16} /> Add product line
            </button>
          </fieldset>
        )}
        <label>
          Delivery / collection instructions (optional)
          <textarea
            name="notes"
            rows={3}
            maxLength={2000}
            placeholder="For example: use side entrance or open after 3 PM"
            defaultValue={revision?.notes}
          />
        </label>
        {error && (
          <p className="request-error" role="alert">
            {error}
          </p>
        )}
        <div className="request-actions">
          <button type="submit" className="gold-button" disabled={saving}>
            {revision ? "Resubmit request" : "Submit new request"}
          </button>
          {revision && (
            <button type="button" onClick={onCancel}>
              Cancel revision
            </button>
          )}
        </div>
        <p className="request-muted">
          This is a demo request. It does not book an accepted delivery or
          notify anyone.
        </p>
      </form>
    </section>
  );
}
