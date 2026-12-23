import {
  sayError,
  useEngine,
  useLoad,
} from "@handijitcom/app-kit/program-react";
import {
  LeaveQuestion,
  Page as Screen,
  PatternState,
  TableCard,
  useNavigation,
  WriteButton,
} from "@handijitcom/app-kit/react";
import type { SheetLine } from "@handijitcom/engine-project-and-records";
import { Button, toast, UIVariant } from "@handijitcom/ui";
import type { ReactElement } from "react";
import { useState } from "react";

import { qtyText, useLanding } from "../kit";
import {
  errorsOf,
  linesOf,
  newRow,
  rowsOf,
  TakeOffSheet,
  totalOf,
} from "../parts/take-off";
import type { TakeOffLine, TakeOffRow } from "../parts/take-off";
import type { Route } from "../routes";

type Line = SheetLine & { readonly estimate: string };
type Estimate = {
  readonly id: string;
  readonly code: string;
  readonly revision: number;
  readonly name: string;
  readonly status: string;
};

/** Metraj: the measures of one work of an estimate. */
const TakeOffPage = ({ line }: { readonly line: string }): ReactElement => {
  const { call } = useEngine();
  const navigation = useNavigation<Route>();
  const land = useLanding();
  const [typed, setTyped] = useState<readonly TakeOffRow[] | null>(null);
  const [isSaving, setSaving] = useState(false);
  const owner = { type: "construction.estimate_line", id: line };
  const load = useLoad(async () => {
    const [row, lines] = await Promise.all([
      call<Line>("estimate.line:get", line),
      call<readonly TakeOffLine[]>("quantity.get", owner),
    ]);
    return {
      row,
      rows: rowsOf(lines),
      estimate: await call<Estimate>("estimate.estimate:get", row.estimate),
    };
  }, [line]);
  const { row, rows: kept = [], estimate } = load.data ?? {};
  const isDraft = estimate?.status === "draft";
  const rows = typed ?? (kept.length === 0 && isDraft ? [newRow([])] : kept);
  const isWrong = Object.keys(errorsOf(rows)).length > 0;
  const back = (): void => {
    if (estimate !== undefined)
      navigation.navigate({ view: "estimate", id: estimate.id });
  };
  const save = async (): Promise<void> => {
    setSaving(true);
    try {
      await call("quantity.save", { owner, lines: linesOf(rows) });
      setTyped(null);
      toast.success("Metraj kaydedildi.");
      land({ view: "estimate", id: (row as Line).estimate });
    } catch (cause) {
      toast.error(sayError(cause));
    } finally {
      setSaving(false);
    }
  };
  return (
    <Screen
      title={row === undefined ? "Metraj" : `Metraj · ${row.code}`}
      {...(row === undefined || estimate === undefined
        ? {}
        : {
            subtitle: `${row.description} · ${row.group_name} · ${estimate.code}, ${String(estimate.revision)}. revizyon ${estimate.name}`,
          })}
      layout="scroll"
      testId="take-off"
      actions={
        <>
          <Button type="button" variant={UIVariant.SECONDARY} onClick={back}>
            Keşfe dön
          </Button>
          {isDraft && (
            <WriteButton
              type="button"
              variant={UIVariant.PRIMARY}
              disabled={typed === null || isWrong}
              isLoading={isSaving}
              onClick={() => void save()}
            >
              Kaydet
            </WriteButton>
          )}
        </>
      }
    >
      <LeaveQuestion isDirty={typed !== null && !isSaving} />
      <PatternState
        isLoading={load.isLoading && load.data === null}
        error={load.error}
        onRetry={load.reload}
      >
        {row !== undefined && (
          <TableCard
            footer={
              isDraft
                ? `Toplam ${qtyText(totalOf(rows))} ${row.unit}`
                : "Bu keşif değiştirilemez; metraj yalnız okunur."
            }
          >
            <TakeOffSheet
              rows={rows}
              onChange={(change) => setTyped((all) => change(all ?? rows))}
              unit={row.unit}
              isReadOnly={!isDraft}
            />
          </TableCard>
        )}
      </PatternState>
    </Screen>
  );
};

export { TakeOffPage };
