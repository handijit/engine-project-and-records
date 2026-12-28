import { toNumber } from "@handijitcom/decimal";
import type { RecordServiceRow } from "@handijitcom/engine-kit";
import {
  OUTPUT_NAMES,
  PRICE_LIST,
} from "@handijitcom/engine-project-and-records";
import type { EstimateSheet } from "@handijitcom/engine-project-and-records";

import type { ConstructionWorld } from "../world";
import {
  BID_SCHEDULE,
  ESTIMATE_SUMMARY,
  QUANTITY_SHEET,
} from "./templates-estimate";

/** What the papers read of an estimate, given by the module that keeps it. */
type Estimates = {
  readonly need: (id: string) => RecordServiceRow;
  readonly sheet: (id: string) => EstimateSheet;
};

/** The papers of an estimate: its summary with the costs, the take-off, the bidders' schedule. */
const registerEstimateOutputs = (
  { clock, outputs, quantities, record }: ConstructionWorld,
  { need, sheet }: Estimates
): void => {
  const name = (code: string): string => OUTPUT_NAMES[code] as string;
  const named = (code: string) => ({
    title: (id: string): string =>
      `${name(code)} ${need(id)["reference"] as string}`,
    fileName: (id: string) => ({
      of: need(id)["name"] as string,
      document: name(code),
      detail: need(id)["reference"] as string,
    }),
  });
  const head = (code: string, id: string) => {
    const estimate = need(id);
    const list = estimate["price_list"] as string | null;
    return {
      document: { title: name(code).toLocaleUpperCase("tr-TR"), subtitle: "" },
      name: estimate["name"],
      code: estimate["code"],
      revision: String(estimate["revision"]),
      today: clock.today(),
      priceList:
        list === null
          ? null
          : (record(PRICE_LIST.id).get(list) as RecordServiceRow)["title"],
    };
  };
  outputs.register({
    code: "estimate-summary",
    layouts: { A4: ESTIMATE_SUMMARY },
    ...named("estimate-summary"),
    data: (id, company) => {
      const { groups, lines, total } = sheet(id);
      return {
        company,
        ...head("estimate-summary", id),
        total,
        groups: groups.map((group, index) => ({
          ...group,
          number: String(index + 1),
          lines: lines.filter(({ group_name }) => group_name === group.name),
        })),
      };
    },
    excel: (id) => ({
      tables: [
        {
          name: "Yaklaşık maliyet",
          columns: [
            { header: "İş grubu" },
            { header: "Poz no" },
            { header: "Tanım" },
            { header: "Birim" },
            { header: "Miktar" },
            { header: "Birim fiyat" },
            { header: "Tutar" },
          ],
          rows: sheet(id).lines.map((line) => [
            line.group_name,
            line.code,
            line.description,
            line.unit,
            toNumber(line.qty, 4),
            toNumber(line.unit_price, 4),
            toNumber(line.amount, 2),
          ]),
        },
      ],
    }),
  });
  outputs.register({
    code: "quantity-sheet",
    layouts: { "A4-landscape": QUANTITY_SHEET },
    ...named("quantity-sheet"),
    data: (id, company) => ({
      company,
      ...head("quantity-sheet", id),
      lines: sheet(id).lines.map((line) => ({
        ...line,
        measures: quantities
          .lines("construction.estimate_line", line.id)
          .map((measure) => ({
            ...measure,
            less: measure.is_deduction ? measure.qty : null,
            more: measure.is_deduction ? null : measure.qty,
          })),
      })),
    }),
  });
  outputs.register({
    code: "bid-schedule",
    layouts: { A4: BID_SCHEDULE },
    ...named("bid-schedule"),
    // For the bidders the prices are left blank; the firm's own bid has them.
    data: (id, company, { isPriced }) => {
      const { lines, total } = sheet(id);
      return {
        company,
        ...head("bid-schedule", id),
        isPriced: isPriced === true,
        bidTotal: isPriced === true ? total : null,
        lines: lines.map((line, index) => ({
          ...line,
          number: String(index + 1),
          price: isPriced === true ? line.unit_price : null,
          total: isPriced === true ? line.amount : null,
        })),
      };
    },
  });
};

export type { Estimates };
export { registerEstimateOutputs };
