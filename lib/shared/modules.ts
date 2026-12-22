/**
 * The engine's modules (engine document section 2) in their order. A program has a module or it
 * does not, fixed when it is built; nothing in the program switches one.
 */
const MODULE_LIST = [
  "core",
  "shell",
  "sample",
  "transfer",
  "dashboard",
  "pricebook",
  "quantity",
  "estimate",
  "party",
  "contract",
  "attachments",
  "measurement",
  "ledger",
  "payment",
] as const;

type ConstructionModule = (typeof MODULE_LIST)[number];

/** The module a module needs: a program that has the first must have the second. */
const MODULE_NEEDS: Readonly<Record<string, string>> = Object.freeze({
  dashboard: "core",
  pricebook: "core",
  quantity: "core",
  estimate: "quantity",
  party: "core",
  contract: "party",
  attachments: "core",
  measurement: "contract",
  ledger: "measurement",
  payment: "ledger",
});

export type { ConstructionModule };
export { MODULE_LIST, MODULE_NEEDS };
