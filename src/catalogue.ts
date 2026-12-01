import type { Product, JobLineItem, Packaging } from "./productModels";
export const catalogueCustomers = [
  { id: "alder", name: "Alder Brewery" },
  { id: "canal", name: "Canal Works" },
  { id: "citrus", name: "Citrus Press" },
  { id: "foundry", name: "Foundry Brewing" },
  { id: "meadow", name: "Meadow Brewery" },
];
const packaged: Packaging = { format: "Packaged", verification: "Unspecified" };
const unverifiedKeg: Packaging = { format: "Keg", verification: "Unverified" };
// These are internal record IDs, not manufacturer SKUs. No stock, price or weight is inferred.
export const productCatalogue: Product[] = [
  {
    id: "alder-pale-packaged",
    customerId: "alder",
    name: "Pale Ale",
    category: "Beer",
    packaging: packaged,
    specificationNote: "Package size unspecified.",
  },
  {
    id: "alder-pale-keg",
    customerId: "alder",
    name: "Pale Ale",
    category: "Beer",
    packaging: unverifiedKeg,
    specificationNote: "Keg specifications to verify.",
  },
  {
    id: "canal-easy-packaged",
    customerId: "canal",
    name: "Canal Session IPA",
    category: "Beer",
    packaging: { format: "Cans", size: "440ml", verification: "Unverified" },
  },
  {
    id: "canal-easy-keg",
    customerId: "canal",
    name: "Canal Session IPA",
    category: "Beer",
    packaging: { ...unverifiedKeg, size: "30L" },
    specificationNote:
      "30L is the supplied reference; verify the trade specification before operational use.",
  },
  {
    id: "foundry-disco-packaged",
    customerId: "foundry",
    name: "Foundry Pils",
    category: "Beer",
    packaging: packaged,
    specificationNote: "Package size unspecified.",
  },
  {
    id: "foundry-disco-keg",
    customerId: "foundry",
    name: "Foundry Pils",
    category: "Beer",
    packaging: { ...unverifiedKeg, size: "30L" },
    specificationNote: "30L reference; trade specification to confirm.",
  },
  {
    id: "meadow-reliance-packaged",
    customerId: "meadow",
    name: "Meadow Pale Ale",
    category: "Beer",
    packaging: { format: "Cans", size: "330ml", verification: "Unverified" },
  },
  {
    id: "meadow-reliance-keg",
    customerId: "meadow",
    name: "Meadow Pale Ale",
    category: "Beer",
    packaging: { ...unverifiedKeg, size: "30L" },
    specificationNote: "30L reference; supplier confirmation still required.",
  },
  {
    id: "citrus-lemonade",
    customerId: "citrus",
    name: "Lemonade",
    category: "Soft drink",
    packaging: { format: "Bottles", size: "275ml", verification: "Unverified" },
  },
  {
    id: "citrus-citrus",
    customerId: "citrus",
    name: "Citrus Crush",
    category: "Soft drink",
    packaging: { format: "Bottles", size: "275ml", verification: "Unverified" },
  },
];
export function catalogueCustomer(name: string) {
  return catalogueCustomers.find(
    (c) => c.name.toLowerCase() === name.trim().toLowerCase(),
  );
}
export function productsForCustomer(name: string) {
  const customer = catalogueCustomer(name);
  return productCatalogue.filter((p) => p.customerId === customer?.id);
}
export function productForLine(line: JobLineItem) {
  return productCatalogue.find((p) => p.id === line.productId);
}
export function lineName(line: JobLineItem) {
  return (
    line.description?.trim() || productForLine(line)?.name || "Unlisted goods"
  );
}
export function packagingText(packaging?: Packaging) {
  if (!packaging) return "Packaging unspecified";
  return (
    packaging.format +
    (packaging.size ? " · " + packaging.size : " · size unspecified") +
    (packaging.verification === "Unverified" ? " (unverified)" : "")
  );
}
export function productLabel(product: Product) {
  return product.name + " — " + packagingText(product.packaging);
}
