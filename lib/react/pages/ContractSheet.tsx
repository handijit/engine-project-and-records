import { sayError, useEngine } from "@handijitcom/app-kit/program-react";
import type { GridColumn } from "@handijitcom/app-kit/react";
import {
  LeaveQuestion,
  TableCard,
  useNavigation,
  WriteButton,
} from "@handijitcom/app-kit/react";
import type { ContractLine } from "@handijitcom/engine-project-and-records";
import {
  Button,
  TableCheckbox,
  toast,
  UISize,
  UIVariant,
} from "@handijitcom/ui";
import type { ReactElement } from "react";

import { moneyText, priceText, qtyText } from "../kit";
import { groupColumn, useGroupNames } from "../parts/groups";
import { cellText, parseCell, parsePriceCell, Sheet } from "../parts/sheet";
import { useSheetRows } from "../parts/sheet-rows";
import type { SheetRow } from "../parts/sheet-rows";
import { RemoveButton } from "../parts/small-list";
import type { Route } from "../routes";
import type { Contract } from "./ContractsPage";

type Row = SheetRow<ContractLine>;

const sayRefusal = (cause: unknown): void => {
  toast.error(sayError(cause));
};

const numberCell = (
  key: "contract_qty" | "unit_price" | "weight"
): NonNullable<GridColumn<Row>["edit"]> => ({
  text: (row) => (row[key] === 0 ? "" : cellText(row[key])),
  parse: key === "unit_price" ? parsePriceCell : parseCell,
});
const wordCell = (
  key: "code" | "description" | "unit",
  missing: string
): NonNullable<GridColumn<Row>["edit"]> => ({
  text: (row) => row[key],
  parse: (text) =>
    text.trim() === "" ? { error: missing } : { value: text.trim() },
});

/** A contract's lines as a spreadsheet; a change is kept at once. */
const ContractSheet = ({
  contract,
  lines,
  isReadOnly,
  onChanged,
  onReplaced,
}: {
  readonly contract: Contract;
  readonly lines: readonly ContractLine[];
  readonly isReadOnly: boolean;
  /** A row was kept: the totals beside the sheet are read again. */
  readonly onChanged: () => void;
  /** Rows went or came back: the sheet itself is read again. */
  readonly onReplaced: () => void;
}): ReactElement => {
  const { call } = useEngine();
  const navigation = useNavigation<Route>();
  const isShared = contract.kind === "lump_sum";
  // A number may be a list's, which says the rest; the number and the group are given when empty.
  const missing = ({
    code,
    description,
    unit,
  }: Pick<Row, "code" | "description" | "unit">) =>
    code !== ""
      ? []
      : [
          ...(description === ""
            ? [{ column: "description", name: "tanımını" }]
            : []),
          ...(unit === "" && !isShared
            ? [{ column: "unit", name: "birimini" }]
            : []),
        ];
  const { add, drop, errors, lacks, rows, save } = useSheetRows<ContractLine>({
    lines,
    blank: (last) => ({
      version: 0,
      group_name: last?.group_name ?? "",
      code: "",
      description: "",
      unit: "",
      contract_qty: 0,
      unit_price: 0,
      weight: 0,
      amount: 0,
      is_addition: false,
    }),
    keep: ({ id, version, ...row }, typed) => {
      const patch = Object.fromEntries(
        Object.entries(typed).map(([key, value]) => [
          key,
          value ?? (key === "description" ? null : 0),
        ])
      );
      const next = { ...row, ...patch };
      if (id !== null)
        return call<ContractLine>("contract.line:save", {
          id,
          version,
          ...patch,
        });
      if (missing(next).length > 0) return null;
      const word = (text: string): string | null => (text === "" ? null : text);
      return call<ContractLine>("contract.line:save", {
        contract: contract.id,
        group_name: word(next.group_name),
        code: word(next.code),
        description: word(next.description),
        unit: word(next.unit),
        contract_qty: next.contract_qty,
        unit_price: next.unit_price,
        weight: next.weight,
        is_addition: next.is_addition,
      });
    },
    onKept: onChanged,
    missing,
  });
  const groups = useGroupNames(rows);
  const columns: readonly GridColumn<Row>[] = [
    groupColumn<Row>(groups),
    {
      key: "code",
      label: isShared ? "No" : "Poz no",
      width: "minmax(100px, 0.8fr)",
      render: (row) => row.code,
      edit: wordCell("code", "Numarayı yazın."),
    },
    {
      key: "description",
      label: "Tanım",
      width: "minmax(130px, 2.4fr)",
      render: (row) => row.description,
      edit: wordCell("description", "Tanımı yazın."),
    },
    {
      key: "unit",
      label: "Birim",
      width: "minmax(80px, 0.6fr)",
      render: (row) => row.unit,
      edit: wordCell("unit", "Birimi yazın."),
    },
    ...(isShared
      ? ([
          {
            key: "weight",
            label: "Ödeme yüzdesi",
            width: "minmax(100px, 0.8fr)",
            align: "end",
            render: (row) =>
              row.weight === 0 ? "" : `%${qtyText(row.weight)}`,
            edit: {
              ...numberCell("weight"),
              isDisabled: (row) => row.is_addition,
            },
            total: `%${qtyText(rows.reduce((sum, { is_addition, weight }) => sum + (is_addition ? 0 : weight), 0))}`,
          },
        ] satisfies readonly GridColumn<Row>[])
      : []),
    {
      key: "contract_qty",
      label: "Miktar",
      width: "minmax(80px, 0.8fr)",
      align: "end",
      render: (row) =>
        row.contract_qty === 0 ? "" : qtyText(row.contract_qty),
      edit: {
        ...numberCell("contract_qty"),
        isDisabled: (row) => isShared && !row.is_addition,
      },
    },
    {
      key: "unit_price",
      label: "Fiyat (TL)",
      width: "minmax(90px, 0.8fr)",
      align: "end",
      render: (row) => (row.unit_price === 0 ? "" : priceText(row.unit_price)),
      edit: {
        ...numberCell("unit_price"),
        isDisabled: (row) => isShared && !row.is_addition,
      },
    },
    {
      key: "amount",
      label: "Tutar",
      width: "minmax(146px, 1fr)",
      align: "end",
      render: (row) => (row.id === null ? "" : moneyText(row.amount)),
      total: moneyText(rows.reduce((sum, { amount }) => sum + amount, 0)),
    },
    {
      key: "is_addition",
      label: "Artış",
      width: "54px",
      align: "center",
      render: (row) => (
        <TableCheckbox
          label="İş artışı"
          checked={row.is_addition}
          disabled={isReadOnly || row.id === null}
          onChange={(event) =>
            void save([
              {
                row,
                rowKey: row.key,
                columnKey: "is_addition",
                value: event.target.checked,
              },
            ]).catch(sayRefusal)
          }
        />
      ),
    },
    {
      key: "actions",
      label: "",
      width: "64px",
      render: ({ code, id, version }) =>
        id === null || isReadOnly ? null : (
          <RemoveButton
            channel="contract.line"
            row={{ id, version }}
            name={code}
            onRemoved={onReplaced}
          />
        ),
    },
  ];
  const importing = (
    <Button
      type="button"
      variant={UIVariant.SECONDARY}
      size={UISize.SMALL}
      onClick={() =>
        navigation.navigate({ view: "contract-import", id: contract.id })
      }
    >
      Teklif cetvelini içe al
    </Button>
  );
  return (
    <TableCard>
      <LeaveQuestion isDirty={lacks !== null} />
      <Sheet<Row>
        label="Sözleşme kalemleri"
        columns={columns}
        rows={rows}
        rowKey={({ key }) => key}
        errors={errors}
        isReadOnly={isReadOnly}
        onChange={save}
        onAddRow={add}
        onRemoveRow={drop}
        empty={{
          title: "Bu sözleşmede henüz kalem yok.",
          description: isShared
            ? "İş gruplarını ödeme yüzdeleriyle yazın; toplamı %100 olur."
            : "Kalemleri teklif cetvelinin Excel dosyasından alın ya da ızgaraya yazın.",
          ...(isReadOnly
            ? {}
            : {
                action: (
                  <span className="construction-row-actions">
                    {importing}
                    <WriteButton
                      type="button"
                      variant={UIVariant.PRIMARY}
                      size={UISize.SMALL}
                      onClick={add}
                    >
                      İlk kalemi yaz
                    </WriteButton>
                  </span>
                ),
              }),
        }}
        testId="contract-sheet"
      />
      {!isReadOnly && rows.length > 0 && (
        <span className="construction-sheet-foot">
          <WriteButton
            type="button"
            variant={UIVariant.SECONDARY}
            size={UISize.SMALL}
            onClick={add}
          >
            Satır ekle
          </WriteButton>
          {importing}
          <span className="construction-note">
            {lacks === null
              ? "Enter alt satıra, Tab sağa geçer; Ctrl+D üstteki hücreyi kopyalar. Değişiklikler hemen kaydedilir."
              : `Yeni satır daha kaydedilmedi; ${lacks} yazınca kaydedilir.`}
          </span>
        </span>
      )}
    </TableCard>
  );
};

export { ContractSheet };
