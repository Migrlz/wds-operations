export type CargoUnit = "cases" | "boxes" | "kegs" | "pallets" | "units";
export type CargoContents = "Unspecified" | "Full" | "Empty";
export interface Packaging {
  format: "Packaged" | "Bottles" | "Cans" | "Keg" | "Unspecified";
  size?: string;
  verification: "Confirmed" | "Unverified" | "Unspecified";
}
export interface Product {
  id: string;
  customerId: string;
  name: string;
  category: "Beer" | "Soft drink" | "Goods";
  packaging: Packaging;
  specificationNote?: string;
  source?: string;
}
export interface JobLineItem {
  id: string;
  productId?: string;
  description?: string;
  quantity: number;
  unit: CargoUnit;
  packaging?: Packaging;
  contents?: CargoContents;
  weight?: { kg: number; verified: boolean }; // Total weight of this entire line, not per item.
  notes?: string;
}
