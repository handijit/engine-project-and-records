import type { OutputName } from "@handijitcom/doc-template/sqlite";
import type { RecordServiceRow } from "@handijitcom/engine-kit";
import { OUTPUT_NAMES } from "@handijitcom/engine-project-and-records";

const nameOf = (code: string): string => OUTPUT_NAMES[code] as string;
const upper = (text: string): string => text.toLocaleUpperCase("tr-TR");
/** What a paper is called beside the letterhead. */
const headOf = (
  code: string,
  before = ""
): { readonly title: string; readonly subtitle: string } => ({
  title: upper(`${before}${nameOf(code)}`),
  subtitle: "",
});

/** A contract's paper as a file: the job's name as it was printed, the paper, its number. */
const fileOf = (
  document: string,
  printed: Readonly<Record<string, unknown>>,
  detail: string
): OutputName => ({
  of: (printed["contract"] as { readonly name: string }).name,
  document,
  detail,
});

/** Who signs a contract's papers. */
const signsOf = (
  contract: RecordServiceRow
): readonly { readonly title: string; readonly name: unknown }[] =>
  [
    ["Düzenleyen", "prepared_by"],
    ["Kontrol eden", "checked_by"],
    ["Onaylayan", "approved_by"],
  ].map(([title, field]) => ({
    title: title as string,
    name: contract[field as string],
  }));

/** A paper's signatures. */
const SIGNS = `<div class="hd-signs">
{{#each signs as sign}}
<div><div class="hd-sign__title">{{sign.title}}</div><div class="hd-sign__caption">{{sign.name | default:"Ad ve imza"}}</div></div>
{{/each}}
</div>`;

export { fileOf, headOf, nameOf, SIGNS, signsOf, upper };
