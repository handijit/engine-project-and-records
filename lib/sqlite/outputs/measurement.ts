import { toNumber } from "@handijitcom/decimal";
import type { RecordServiceRow } from "@handijitcom/engine-kit";
import {
  isShared,
  MEASUREMENT_STATES,
  MEASUREMENT_TARGET,
} from "@handijitcom/engine-project-and-records";
import type { LedgerLine } from "@handijitcom/engine-project-and-records";

import { needContract } from "../contract";
import { ledgerOf } from "../ledger";
import type { ConstructionWorld } from "../world";
import { fileOf, headOf, nameOf, signsOf } from "./signs";
import { GREEN_BOOK, MEASUREMENT_SHEET } from "./templates-measurement";

/** A record's photo as main hands it in (`params.images`), read where the files are. */
type PrintedImage = { readonly title: string; readonly image: string };

/** The measurement's own paper: its measures, its sketches and its signatures. */
const registerMeasurementOutput = (
  world: ConstructionWorld,
  need: (id: string) => RecordServiceRow
): void => {
  const { outputs, quantities } = world;
  outputs.register({
    code: "measurement-sheet",
    layouts: { A4: MEASUREMENT_SHEET },
    title: (id) =>
      `${nameOf("measurement-sheet")} ${need(id)["code"] as string}`,
    fileName: (id, _params, printed) =>
      fileOf(nameOf("measurement-sheet"), printed, need(id)["code"] as string),
    data: (id, company, { images }) => {
      const row = need(id);
      const contract = needContract(world, row["contract"] as string);
      const photos = (images as readonly PrintedImage[] | undefined) ?? [];
      return {
        company,
        document: headOf(
          "measurement-sheet",
          photos.length > 0 ? "Krokili " : ""
        ),
        ...row,
        contract,
        subcontract: row["subcontract_name"],
        state: MEASUREMENT_STATES.find(({ value }) => value === row["status"])
          ?.label,
        qtyLabel:
          row["is_shared"] === true
            ? "Bugüne kadar gerçekleşen"
            : "Ataşmanın miktarı",
        measures: quantities.lines(MEASUREMENT_TARGET, id).map((measure) => ({
          ...measure,
          description:
            measure.formula === ""
              ? measure.description
              : `${measure.description} (${measure.formula})`,
          place: [measure.sheet, measure.floor, measure.axis]
            .filter((part) => part !== "")
            .join(", "),
          less: measure.is_deduction ? measure.qty : null,
          more: measure.is_deduction ? null : measure.qty,
        })),
        photos,
        // Drawn by hand when none is attached; a percent of the work has none.
        hasSketchBox: photos.length === 0 && row["is_shared"] !== true,
        signs: signsOf(contract),
      };
    },
  });
};

/** The green ledger's paper until a day: the lines something was made of, with their measurements. */
const registerLedgerOutput = (world: ConstructionWorld): void => {
  const { clock, outputs } = world;
  const linesOf = (
    id: string,
    until: unknown
  ): readonly (LedgerLine & {
    readonly is_shared: boolean;
    readonly planned: number;
  })[] => {
    const contract = needContract(world, id);
    return ledgerOf(
      world,
      id,
      typeof until === "string" ? until : clock.today()
    )
      .filter(({ cum, measurements }) => cum !== 0 || measurements.length > 0)
      .map((line) => ({
        ...line,
        is_shared: isShared(contract, line),
        planned: isShared(contract, line) ? 1_000_000 : line.contract_qty,
      }));
  };
  outputs.register({
    code: "green-book",
    layouts: { "A4-landscape": GREEN_BOOK },
    title: (id) =>
      `${nameOf("green-book")} ${needContract(world, id)["code"] as string}`,
    // The ledger grows: a later day's is not saved over an earlier one's.
    fileName: (id, _params, printed) =>
      fileOf(
        nameOf("green-book"),
        printed,
        `${needContract(world, id)["code"] as string} ${printed["until"] as string}`
      ),
    data: (id, company, { until }) => {
      const contract = needContract(world, id);
      const lines = linesOf(id, until);
      return {
        company,
        document: headOf("green-book"),
        contract,
        until: until ?? clock.today(),
        signs: signsOf(contract),
        // What no payment has yet is not final: the paper says so.
        hasUnpaid: lines.some(({ period }) => period !== 0),
        lines: lines.map((line) => ({
          ...line,
          entries: line.measurements.map((entry) => ({
            ...entry,
            before: entry.is_paid ? entry.part : null,
            now: entry.is_paid ? null : entry.part,
            // A percent is all that was made until its day; beside it, what it added.
            until: line.is_shared ? entry.qty : null,
          })),
        })),
      };
    },
    excel: (id, { until }) => ({
      tables: [
        {
          name: "Yeşil defter",
          columns: [
            { header: "İş grubu" },
            { header: "Poz no" },
            { header: "Tanım" },
            { header: "Birim" },
            { header: "Sözleşmede" },
            { header: "Önceki" },
            { header: "Bu dönem" },
            { header: "Toplam" },
          ],
          rows: linesOf(id, until).map((line) => [
            line.group_name,
            line.code,
            line.description,
            line.is_shared ? "%" : line.unit,
            ...[line.planned, line.prev, line.period, line.cum].map((qty) =>
              toNumber(qty, 4)
            ),
          ]),
        },
      ],
    }),
  });
};

export { registerLedgerOutput, registerMeasurementOutput };
