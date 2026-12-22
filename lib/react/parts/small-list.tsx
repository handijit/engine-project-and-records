import {
  RecordListSettings,
  sayError,
  useEngine,
} from "@handijitcom/app-kit/program-react";
import type { RecordListSettingsProps } from "@handijitcom/app-kit/program-react";
import { WriteButton } from "@handijitcom/app-kit/react";
import { ConfirmDialog, toast, UISize, UIVariant } from "@handijitcom/ui";
import type { ReactElement, ReactNode } from "react";
import { useState } from "react";

type ListedRow = { readonly id: string; readonly version: number };

/** "Sil" at the end of a row: asked first, and what it is refused for is said. */
const RemoveButton = ({
  channel,
  row,
  name,
  onRemoved,
}: {
  /** The record's channel (`pricebook.item`). */
  readonly channel: string;
  readonly row: ListedRow;
  /** What the question calls it. */
  readonly name: string;
  readonly onRemoved: () => void;
}): ReactElement => {
  const { call } = useEngine();
  const [isAsking, setAsking] = useState(false);
  return (
    // The row under it opens on a click, the dialog's own among them.
    <span role="presentation" onClick={(event) => event.stopPropagation()}>
      <WriteButton
        type="button"
        variant={UIVariant.SECONDARY}
        size={UISize.XSMALL}
        onClick={() => setAsking(true)}
      >
        Sil
      </WriteButton>
      {isAsking && (
        <ConfirmDialog
          isOpen
          variant="destructive"
          title={`${name} silinsin mi?`}
          description="Sildikten hemen sonra çıkan iletiden geri alabilirsiniz."
          confirmLabel="Sil"
          onClose={() => setAsking(false)}
          onConfirm={async () => {
            try {
              const { id, version } = await call<ListedRow>(
                `${channel}:remove`,
                { id: row.id, version: row.version }
              );
              toast.success("Silindi.", {
                action: {
                  label: "Geri al",
                  onClick: () => {
                    void call(`${channel}:restore`, { id, version }).then(
                      onRemoved,
                      (cause: unknown) => {
                        toast.error(sayError(cause));
                      }
                    );
                  },
                },
              });
              onRemoved();
            } catch (cause) {
              toast.error(sayError(cause));
            }
          }}
        />
      )}
    </span>
  );
};

/** A record's short list as a tab: its rows open its dialog, and each can be removed. */
const SmallList = <Row extends ListedRow>({
  channel,
  nameOf,
  rowActions,
  columns,
  ...list
}: RecordListSettingsProps<Row> & {
  readonly channel: string;
  readonly nameOf: (row: Row) => string;
  /** What stands before "Sil". */
  readonly rowActions?: (row: Row) => ReactNode;
}): ReactElement => {
  const [round, setRound] = useState(0);
  return (
    <RecordListSettings<Row>
      key={round}
      {...list}
      columns={[
        ...columns,
        {
          key: "actions",
          srLabel: "İşlemler",
          isPrintHidden: true,
          render: (row) => (
            <span className="construction-row-actions">
              {rowActions?.(row)}
              <RemoveButton
                channel={channel}
                row={row}
                name={nameOf(row)}
                onRemoved={() => setRound((value) => value + 1)}
              />
            </span>
          ),
        },
      ]}
    />
  );
};

export { RemoveButton, SmallList };
