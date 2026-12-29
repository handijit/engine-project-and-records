import { useEngine, useLoad } from "@handijitcom/app-kit/program-react";
import {
  LeaveQuestion,
  Page as Screen,
  PatternState,
  TableCard,
  WriteButton,
} from "@handijitcom/app-kit/react";
import type { SheetLine } from "@handijitcom/engine-project-and-records";
import { UIVariant } from "@handijitcom/ui";
import type { ReactElement } from "react";

import { qtyText, useLanding } from "../kit";
import { useKeptMeasures } from "../parts/kept-measures";
import { TakeOffSheet, totalOf } from "../parts/take-off";
import type { TakeOffLine } from "../parts/take-off";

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
  const land = useLanding();
  const owner = { type: "construction.estimate_line", id: line };
  const load = useLoad(async () => {
    const [row, lines] = await Promise.all([
      call<Line>("estimate.line:get", line),
      call<readonly TakeOffLine[]>("quantity.get", owner),
    ]);
    return {
      row,
      kept: lines,
      estimate: await call<Estimate>("estimate.estimate:get", row.estimate),
    };
  }, [line]);
  const { row, kept = [], estimate } = load.data ?? {};
  const isDraft = estimate?.status === "draft";
  const { change, isUnkept, rows, settle } = useKeptMeasures({
    owner,
    kept,
    isOpen: isDraft,
  });
  /** Back to the estimate, which shows what was typed last. */
  const back = async ({ estimate: id }: Line): Promise<void> => {
    await settle();
    land({ view: "estimate", id }, "replace");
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
        row !== undefined && (
          <WriteButton
            isWrite={false}
            type="button"
            variant={UIVariant.PRIMARY}
            onClick={() => back(row)}
          >
            Keşfe dön
          </WriteButton>
        )
      }
    >
      <LeaveQuestion isDirty={isUnkept} />
      <PatternState
        isLoading={load.isLoading && load.data === null}
        error={load.error}
        onRetry={load.reload}
      >
        {row !== undefined && (
          <TableCard
            footer={
              isDraft
                ? `Toplam ${qtyText(totalOf(rows))} ${row.unit} · ${
                    isUnkept
                      ? "Eksik satır tamamlanınca kaydedilir."
                      : "Değişiklikler hemen kaydedilir."
                  }`
                : "Bu keşif değiştirilemez; metraj yalnız okunur."
            }
          >
            <TakeOffSheet
              rows={rows}
              onChange={change}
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
