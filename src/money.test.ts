import { expect, it } from "vitest";
import { initialJobs, summarize } from "./data";
it("sums customer charges in integer pence across job types", () => {
  const jobs = [
    {
      ...initialJobs[0],
      id: "pence-delivery",
      type: "Delivery" as const,
      charge: 0.1,
    },
    {
      ...initialJobs[0],
      id: "pence-collection",
      type: "Collection" as const,
      charge: 0.2,
    },
  ];
  expect(summarize(jobs)).toMatchObject({
    delivery: 0.1,
    collection: 0.2,
    estimated: 0.3,
  });
});
