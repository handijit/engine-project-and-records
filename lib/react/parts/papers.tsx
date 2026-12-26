import { useEngine } from "@handijitcom/app-kit/program-react";
import { TableCard, WriteButton } from "@handijitcom/app-kit/react";
import { DataTable, UISize, UIVariant } from "@handijitcom/ui";
import type { ReactElement } from "react";

/** A printout of a record, as its Belgeler tab lists it. */
type Paper = {
  readonly key: string;
  readonly name: string;
  readonly about: string;
  readonly output: string;
  readonly params?: Readonly<Record<string, unknown>>;
  readonly hasExcel?: boolean;
};
/** Belgeler: a record's papers, each printed or taken as an Excel file. */
const Papers = ({
  papers,
  record,
}: {
  readonly papers: readonly Paper[];
  readonly record: string;
}): ReactElement => {
  const { excel, print } = useEngine();
  return (
    <TableCard>
      <DataTable<Paper>
        label="Belgeler"
        rows={[...papers]}
        getRowKey={(row) => row.key}
        columns={[
          {
            key: "name",
            readOnly: "page",
            label: "Belge",
            isAlwaysVisible: true,
            render: (row) => row.name,
          },
          {
            key: "about",
            readOnly: "page",
            label: "İçinde",
            render: (row) => row.about,
          },
          {
            key: "actions",
            srLabel: "İşlemler",
            isAlwaysVisible: true,
            render: ({ hasExcel, name, output, params }) => (
              <span className="construction-row-actions">
                {hasExcel === true && (
                  <WriteButton
                    isWrite={false}
                    type="button"
                    variant={UIVariant.SECONDARY}
                    size={UISize.XSMALL}
                    onClick={() => excel({ output, record })}
                  >
                    Excel’e aktar
                  </WriteButton>
                )}
                <WriteButton
                  isWrite={false}
                  type="button"
                  variant={UIVariant.SECONDARY}
                  size={UISize.XSMALL}
                  aria-label={`${name}: yazdır`}
                  onClick={() =>
                    print({
                      output,
                      record,
                      ...(params === undefined ? {} : { params }),
                    })
                  }
                >
                  Yazdır
                </WriteButton>
              </span>
            ),
          },
        ]}
      />
    </TableCard>
  );
};

export type { Paper };
export { Papers };
