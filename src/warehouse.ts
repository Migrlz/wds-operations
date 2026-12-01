import type { WarehouseSettings } from "./routeModels";
// Pending business confirmation. Never infer the depot from a postcode centre.
export const warehouse: WarehouseSettings = {
  address: null,
  location: null,
  verified: false,
};
