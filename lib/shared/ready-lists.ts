/** The kinds of the small lists other records take their words from. */
type ListKind = "unit" | "work_group" | "price_source";

/** What each small list starts with; from then on they are the user's. */
const READY_LISTS: Readonly<Record<ListKind, readonly string[]>> =
  Object.freeze({
    unit: ["m", "m²", "m³", "kg", "ton", "adet", "sa", "gün", "ay", "takım"],
    work_group: [
      "Hafriyat ve zemin işleri",
      "Betonarme işleri",
      "Duvar işleri",
      "Çatı ve yalıtım işleri",
      "Sıva, şap ve kaplama işleri",
      "Doğrama ve cam işleri",
      "Boya ve badana işleri",
      "Sıhhi tesisat işleri",
      "Isıtma ve havalandırma işleri",
      "Elektrik işleri",
      "Çevre düzenleme işleri",
    ],
    price_source: [
      "Çevre, Şehircilik ve İklim Değişikliği Bakanlığı",
      "Karayolları Genel Müdürlüğü",
      "Devlet Su İşleri Genel Müdürlüğü",
      "İller Bankası",
      "Kendi fiyatlarımız",
    ],
  });

const SUPERSCRIPTS: Readonly<Record<string, string>> = { "²": "2", "³": "3" };

/** A word of a small list as it is compared: `m2` and `m²` are one unit. */
const plainWord = (text: string): string =>
  text.trim().replace(/[²³]/gu, (sign) => SUPERSCRIPTS[sign] as string);

export type { ListKind };
export { plainWord, READY_LISTS };
