/** What waits on Bugün, by what it is about. */
type TodayGroup =
  | "approval"
  | "draft"
  | "due"
  | "late"
  | "objection"
  | "returned"
  | "review"
  | "unpaid"
  | "unreceived";

type TodayItem = {
  readonly group: TodayGroup;
  /** The record it opens: a payment, a contract or a measurement. */
  readonly id: string;
  readonly title: string;
  readonly text: string;
  readonly tone: "danger" | "warning" | "info";
  /** The money it is about, kuruş. */
  readonly amount?: number;
};

/** `dashboard.today`: the counts of the boxes, and what waits, the most pressing first. */
type Today = {
  readonly day: string;
  readonly figures: Readonly<
    Record<"approval" | "due" | "returned" | "review" | "unreceived", number>
  >;
  readonly items: readonly TodayItem[];
};

export type { Today, TodayGroup, TodayItem };
