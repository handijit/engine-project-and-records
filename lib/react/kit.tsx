import { totalText } from "@handijitcom/app-kit";
import type { FieldRenderer } from "@handijitcom/app-kit/records";
import { useEngine, useLoad } from "@handijitcom/app-kit/program-react";
import { Select } from "@handijitcom/ui";
import type { ReactElement } from "react";

/** A record list's page as `<record>:list` answers it. */
type Page<Row> = {
  readonly rows: readonly Row[];
  readonly total: number;
  /** The count of a search stopped at its limit: there are more than `total`. */
  readonly isTotalCapped?: boolean;
};
type Named = { readonly id: string; readonly name: string };

/** The most rows a list draws; past it the search narrows. */
const LIST_LIMIT = 200;

/** The count under a list: how many there are, and how many of them are drawn. */
const countText = (page: Page<unknown> | null, noun: string): string | null => {
  if (page === null) return null;
  const all = `${totalText(page)} ${noun}`;
  return page.rows.length < page.total
    ? `${all}, ilk ${String(page.rows.length)} satır; gerisi için arayın`
    : all;
};

/** A price in lira with as many decimals as it was given, at least two: `3.925,80`. */
const priceText = (price4: number): string =>
  (price4 / 10_000).toLocaleString("tr", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  });
/** An index's value or a coefficient, as its publisher writes it. */
const ratioText = (ratio6: number): string =>
  (ratio6 / 1_000_000).toLocaleString("tr", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 6,
  });

/** A choice out of a small list; a word the list no longer has stays the record's. */
const NameSelect = ({
  channel,
  control,
  label,
  value,
  onChange,
}: {
  readonly channel: string;
  readonly control: Parameters<FieldRenderer>[0]["control"];
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
}): ReactElement => {
  const { call } = useEngine();
  const names = useLoad(
    () => call<Page<Named>>(`${channel}:list`, { limit: LIST_LIMIT }),
    [channel]
  );
  const known = (names.data?.rows ?? []).map(({ name }) => name);
  const shown =
    value === "" || known.includes(value) ? known : [value, ...known];
  return (
    <Select
      {...control}
      label={label}
      value={value}
      onChange={onChange}
      options={[
        { value: "", label: "Seçin" },
        ...shown.map((name) => ({ value: name, label: name })),
      ]}
    />
  );
};

/** Draws a text field of a record as a choice out of a small list. */
const nameField =
  (channel: string): FieldRenderer =>
  ({ control, label, onChange, value }) => (
    <NameSelect
      channel={channel}
      control={control}
      label={label}
      value={typeof value === "string" ? value : ""}
      onChange={onChange}
    />
  );
const UNIT_EDITOR = { unit: nameField("pricebook.unit") };
const SOURCE_EDITOR = { source: nameField("pricebook.source") };

export type { Named, Page };
export {
  countText,
  LIST_LIMIT,
  priceText,
  ratioText,
  SOURCE_EDITOR,
  UNIT_EDITOR,
};
