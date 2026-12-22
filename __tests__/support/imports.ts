/** A cell as a person types it and as Excel keeps it. */
type Cell = { readonly text: string; readonly value: string | number | Date };
const word = (text: string): Cell => ({ text, value: text });
const amount = (value: number): Cell => ({
  text: value.toLocaleString("tr", { maximumFractionDigits: 6 }),
  value,
});
const month = (text: string, day: string): Cell => ({
  text,
  value: new Date(`${day}T00:00Z`),
});

type ImportFile = {
  /** The kind as "Ne aktarılacak?" names it. */
  readonly label: string;
  readonly channel: string;
  readonly headers: readonly string[];
  readonly row: readonly Cell[];
  /** Some of the row as it is kept. */
  readonly kept: Readonly<Record<string, unknown>>;
};

/** A file of every kind the import takes, its columns named as offices name them. */
const IMPORT_FILES: readonly ImportFile[] = [
  {
    label: "Pozlar",
    channel: "pricebook.item",
    headers: [
      "Fiyat listesi",
      "Poz No",
      "Tanımı",
      "Ölçü Birimi",
      "Birim Fiyatı",
    ],
    row: [
      word("Deneme Kurumu 2026"),
      word("15.150.1005"),
      word("C30/37 beton dökülmesi"),
      word("m3"),
      amount(3925.8),
    ],
    kept: { code: "15.150.1005", unit: "m³", unit_price: 39_258_000 },
  },
  {
    label: "Endeksler",
    channel: "pricebook.index-value",
    headers: ["Endeks adı", "Ay", "Endeks değeri"],
    row: [
      word("Yurt İçi Üretici Fiyat Endeksi"),
      month("11.2026", "2026-11-01"),
      amount(4215.18),
    ],
    kept: { month: "11.2026", value: 4_215_180_000 },
  },
  {
    label: "Keşif pozları",
    channel: "estimate.line",
    headers: ["Keşif No", "İş Grubu", "Poz No", "Miktarı"],
    row: [
      word("KŞF-000001"),
      word("duvar işleri"),
      word("D.1"),
      amount(1234.5),
    ],
    kept: { group_name: "Duvar işleri", code: "D.1", qty: 12_345_000 },
  },
  {
    label: "Firmalar",
    channel: "party.account",
    headers: ["Firma Adı", "Tür", "Vergi No", "Telefon"],
    row: [
      word("Kaya Yapı Ltd. Şti."),
      word("Taşeron"),
      word("1234567890"),
      word("0532 111 22 33"),
    ],
    kept: { name: "Kaya Yapı Ltd. Şti.", kind: "subcontractor" },
  },
  {
    label: "Sözleşme kalemleri",
    channel: "contract.line",
    headers: [
      "Sözleşme No",
      "İş Grubu",
      "Sıra No",
      "Yapılacak İşin Adı",
      "Ölçü Birimi",
      "Miktarı",
      "Teklif Birim Fiyatı",
    ],
    row: [
      word("SZL-000001"),
      word("duvar işleri"),
      word("D.1"),
      word("Tuğla duvar yapılması"),
      word("m2"),
      amount(1234.5),
      amount(812.4),
    ],
    // 1.234,5 × 812,40
    kept: { unit: "m²", contract_qty: 12_345_000, amount: 100_290_780 },
  },
];

export type { ImportFile };
export { IMPORT_FILES };
