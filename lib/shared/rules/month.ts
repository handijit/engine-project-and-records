import { foldTurkish } from "@handijitcom/tr";

const MONTHS = [
  "ocak",
  "şubat",
  "mart",
  "nisan",
  "mayıs",
  "haziran",
  "temmuz",
  "ağustos",
  "eylül",
  "ekim",
  "kasım",
  "aralık",
].map((name) => foldTurkish(name));

const monthOf = (year: string, month: number): string | null =>
  month >= 1 && month <= 12
    ? `${year}-${String(month).padStart(2, "0")}`
    : null;

/**
 * A month as `YYYY-MM`, read from what offices write: `11.2026`, `11/2026`, `2026-11`,
 * `Kasım 2026`, or a day of it (`01.11.2026`, `2026-11-01`). Null for anything else.
 */
const readMonth = (text: string): string | null => {
  const plain = text.trim();
  const numbered = /^(?:\d{1,2}[./-])?(\d{1,2})[./-](\d{4})$/u.exec(plain);
  if (numbered !== null)
    return monthOf(numbered[2] as string, Number(numbered[1]));
  const iso = /^(\d{4})[./-](\d{1,2})(?:[./-]\d{1,2})?(?:T.*)?$/u.exec(plain);
  if (iso !== null) return monthOf(iso[1] as string, Number(iso[2]));
  const named = /^(\p{L}+)\s+(\d{4})$/u.exec(plain);
  return named === null
    ? null
    : monthOf(
        named[2] as string,
        MONTHS.indexOf(foldTurkish(named[1] as string)) + 1
      );
};

/** `2026-11` as it is written in a list: `11.2026`. */
const monthText = (month: string): string =>
  `${month.slice(5)}.${month.slice(0, 4)}`;

export { monthText, readMonth };
