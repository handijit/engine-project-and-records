import { defineRecord } from "@handijitcom/engine-kit";

/** A small list of names another record takes its word from. */
const nameList = <const Id extends string>(
  id: Id,
  channel: string,
  label: string
) =>
  defineRecord({
    id,
    module: "pricebook",
    class: "main",
    channel,
    terms: { one: id, many: `${id}.plural` },
    fields: {
      name: {
        kind: "text",
        label,
        required: true,
        maxLength: 120,
        search: true,
      },
    },
    title: "name",
    list: {
      columns: [{ field: "name" }],
      defaultSort: { field: "name", direction: "asc" },
    },
    import: false,
    export: false,
    print: false,
  });

/** Birimler: what a quantity is counted in. */
const UNIT = nameList("unit", "pricebook.unit", "Birim");
/** İş grupları: the headings an estimate and a lump-sum contract are divided by. */
const WORK_GROUP = nameList("work_group", "pricebook.work-group", "İş grubu");
/** Kurumlar: who publishes a price list. */
const PRICE_SOURCE = nameList("price_source", "pricebook.source", "Kurum");

export { PRICE_SOURCE, UNIT, WORK_GROUP };
