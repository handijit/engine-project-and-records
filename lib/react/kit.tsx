import {
  formatMoney,
  ProgramRefusalError,
  totalText,
} from "@handijitcom/app-kit";
import { useNavigation, useOnScreen } from "@handijitcom/app-kit/react";
import type { FieldRenderer } from "@handijitcom/app-kit/records";
import {
  sayError,
  useEngine,
  useLoad,
} from "@handijitcom/app-kit/program-react";
import type { AttachmentApi } from "@handijitcom/domain-attachment";
import { Select, toast } from "@handijitcom/ui";
import { createContext, useContext } from "react";
import type { ReactElement } from "react";

import type { Route } from "./routes";

/** A record list's page as `<record>:list` answers it. */
type Page<Row> = {
  readonly rows: readonly Row[];
  readonly total: number;
  /** The count of a search stopped at its limit: there are more than `total`. */
  readonly isTotalCapped?: boolean;
};
type Named = { readonly id: string; readonly name: string };

/** The files kept beside a measurement, over main's own channel; null in a program without them. */
const AttachmentsContext = createContext<AttachmentApi | null>(null);
const useAttachmentApi = (): AttachmentApi | null =>
  useContext(AttachmentsContext);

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

/** An amount in kuruş. */
const moneyText = (kurus: number): string => formatMoney(kurus as never);
/** A quantity with as many decimals as it has. */
const qtyText = (qty4: number | null): string =>
  qty4 === null
    ? ""
    : (qty4 / 10_000).toLocaleString("tr", { maximumFractionDigits: 4 });

/** A share as a percent, `%3` or `%0,948`. */
const rateText = (ratio6: number | null): string =>
  ratio6 === null ? "Elle" : `%${qtyText(ratio6)}`;

const labelIn = (
  options: readonly { readonly value: string; readonly label: string }[],
  value: string
): string => options.find((option) => option.value === value)?.label ?? "";

/** An act outside a form: what it is refused for is said in a message. */
const act = async (work: () => Promise<unknown>): Promise<void> => {
  try {
    await work();
  } catch (cause) {
    toast.error(sayError(cause));
  }
};

/** The fields a refusal names, by the first message of each. */
const refusedFields = (cause: unknown): Readonly<Record<string, string>> =>
  cause instanceof ProgramRefusalError
    ? Object.fromEntries(
        cause.fields.map(({ field, message }) => [field, message])
      )
    : {};

/** Where a screen goes once a save is answered: whoever opened another page meanwhile stays there. */
const useLanding = (): ((route: Route) => void) => {
  const navigation = useNavigation<Route>();
  const isHere = useOnScreen();
  return (route) => {
    if (isHere()) navigation.navigate(route);
  };
};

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
  act,
  AttachmentsContext,
  countText,
  labelIn,
  LIST_LIMIT,
  moneyText,
  priceText,
  qtyText,
  rateText,
  ratioText,
  refusedFields,
  SOURCE_EDITOR,
  UNIT_EDITOR,
  useAttachmentApi,
  useLanding,
};
