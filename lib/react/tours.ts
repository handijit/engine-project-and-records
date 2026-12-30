import { tourTargets } from "@handijitcom/app-kit/react";
import type { GuidedTour, GuidedTourStep } from "@handijitcom/app-kit/react";
import type { MenuItemId } from "@handijitcom/engine-project-and-records";

import { MENU, SETTINGS_ITEM } from "./menu";
import type { Route } from "./routes";

const { action, button, listRow, menu, nextStep, tab } = tourTargets;

/**
 * The first main contract of the list on view, never of one left in a tab behind it: a subcontract
 * has no subcontracts of its own.
 */
const mainContract = (): Element | null =>
  [...(listRow()?.closest("tbody")?.rows ?? [])].find((row) =>
    row.textContent.includes("Ana sözleşme")
  ) ?? null;

/** What the general tour says of each item of the sidebar. */
const STOPS: Readonly<Record<MenuItemId, string>> = {
  today: "Günün işi burada: ne bekliyor, sırada ne var.",
  contracts:
    "Ana sözleşmeler ve taşeronlar; kalemleri, kesintileri ve iş programı sözleşmenin sayfasındadır.",
  measurements:
    "Şantiyede ölçtüğünüz işi burada yazarsınız; onaylanan ataşman yeşil deftere girer.",
  payments:
    "Dönemin son gününü seçersiniz; tutar, fiyat farkı ve kesintiler hesaplanır, onaylayıp basarsınız.",
  estimates:
    "İşin pozlarını ve metrajını burada yazarsınız; yaklaşık maliyet kendiliğinden hesaplanır.",
  items:
    "Birim fiyat listelerini Excel’den alırsınız; yeni birim fiyat ve endeksler de burada.",
  reports: "Raporları istediğiniz tarihlerle görür, yazdırırsınız.",
};

/** The general tour: the whole sidebar in the program's order, then what stands under it. */
const generalTour = (items: readonly MenuItemId[]): GuidedTour<Route> => ({
  id: "general",
  title: "Programı tanıyın",
  summary: "Bölümler ve günlük işin sırası.",
  steps: [
    ...items.map((id): GuidedTourStep<Route> => ({
      id,
      target: menu(MENU[id].label),
      title: MENU[id].label,
      content: STOPS[id],
      placement: "right",
      route: MENU[id].route,
    })),
    {
      id: "settings",
      target: menu("Ayarlar"),
      title: "Ayarlar",
      content:
        "Firma bilgileriniz, belge numaraları, dosyadan aktarma, yedekleme ve lisans buradadır.",
      placement: "right",
      route: SETTINGS_ITEM.route,
    },
    {
      id: "help",
      target: menu("Yardım"),
      title: "Yardım",
      content: "Konular ve bu turlar Yardım’dadır. F1 tuşu da açar.",
      placement: "right",
      route: { view: "today" },
    },
  ],
});

/** One tour for each main task of the engine (program-docs `ux/`). */
const TASKS: readonly GuidedTour<Route>[] = [
  {
    id: "contract",
    title: "Sözleşme açın",
    summary: "Kalemleri dosyadan alın, kesintilere bakın.",
    steps: [
      {
        id: "new",
        target: action("Yeni sözleşme"),
        title: "Yeni sözleşme",
        content:
          "İşin adını, işvereni, imza tarihini ve bedeli yazarsınız. Teklif cetveliniz Excel’deyse kalemler için onu seçin.",
        route: { view: "contracts" },
      },
      {
        id: "deductions",
        target: tab("Özet"),
        title: "Kesintilere bakın",
        content:
          "Oranlar şablondan öneri olarak gelir. Sözleşmenizle karşılaştırın; ilk hakedişi onaylarken bir kez sorulur.",
        route: { view: "contracts" },
        open: listRow,
      },
      {
        id: "schedule",
        target: tab("İş programı"),
        title: "İş programı",
        content:
          "Aylık planı yazarsanız işin ne kadar önde ya da geride olduğunu burada görürsünüz.",
        route: { view: "contracts" },
        open: listRow,
      },
    ],
  },
  {
    id: "opening",
    title: "Süren bir işi programa alın",
    summary: "Önceki hakedişlerin toplamını bir kez girin.",
    steps: [
      {
        id: "payments",
        target: tab("Hakedişler"),
        title: "Önceki hakedişler",
        content:
          "Hakedişi olmayan sözleşmede “Önceki hakedişleri gir” düğmesi çıkar. Son hakedişin numarasını ve kalemlerin kümülatifini yazar ya da Excel’den alırsınız.",
        route: { view: "contracts" },
        open: listRow,
      },
    ],
  },
  {
    id: "measurement",
    title: "Ataşman girin, onaylayın",
    summary: "Ölçüyü yazıp onaylayın, yeşil deftere alın.",
    steps: [
      {
        id: "new",
        target: action("Ataşman gir"),
        title: "Ataşman gir",
        content:
          "Kalemi ve tarihi seçersiniz; açılan sayfada ölçüleri satır satır yazar, krokiyi eklersiniz.",
        route: { view: "measurements" },
      },
      {
        id: "review",
        target: listRow,
        title: "Onay bekleyenler",
        content: "Onaylanmamış ataşmanlar bu sekmededir. Satır açılır.",
        route: { view: "measurements", tab: "waiting" },
      },
      {
        id: "approve",
        target: nextStep,
        title: "Onaylayın",
        content:
          "Onaylanan ataşman yeşil deftere girer. Ölçüyü başkası denetliyorsa Diğer işlemler’den kontrole gönderin.",
        route: { view: "measurements", tab: "waiting" },
        open: listRow,
      },
    ],
  },
  {
    id: "payment",
    title: "Hakediş hazırlayın",
    summary: "Bakın, onaylayın, raporu yazdırın.",
    steps: [
      {
        id: "new",
        target: action("Yeni hakediş"),
        title: "Yeni hakediş",
        content:
          "Sözleşmeyi ve dönemin son gününü seçin. Dönem sonuna kadar onaylı ataşmanlar kendiliğinden girer.",
        route: { view: "payments" },
      },
      {
        id: "step",
        target: nextStep,
        title: "Bakın, onaylayıp yazdırın",
        content:
          "Hakediş hesaplanmış açılır. Eksik varsa kontrol listesinde yazar ve düzeltileceği yer açılır. Onaylanan hakediş değişmez.",
        route: { view: "payments", tab: "waiting" },
        open: listRow,
      },
      {
        id: "papers",
        target: tab("Belgeler"),
        title: "Belgeler",
        content:
          "Hakediş raporu, icmal, fiyat farkı ve yapılan işler listesi buradan yazdırılır ya da Excel’e alınır.",
        route: { view: "payments", tab: "waiting" },
        open: listRow,
      },
    ],
  },
  {
    id: "ledger",
    title: "Yeşil defteri açın",
    summary: "Bir pozun bugüne kadarki ataşmanlarını görün.",
    steps: [
      {
        id: "ledger",
        target: tab("Yeşil defter"),
        title: "Yeşil defter",
        content:
          "Her pozun sözleşmedeki ve yapılan miktarı burada. Poza tıklayınca ataşmanları açılır.",
        route: { view: "contracts" },
        open: listRow,
      },
    ],
  },
  {
    id: "subcontracts",
    title: "Taşeronu izleyin",
    summary: "Taşeron sözleşmesi açın, ana işle karşılaştırın.",
    steps: [
      {
        id: "subs",
        target: tab("Taşeronlar"),
        title: "Taşeronlar",
        content:
          "Taşeron sözleşmesini ana sözleşmenin bu sekmesinden açarsınız. Altındaki tablo, taşeronlara yazılan işi ana sözleşmede yapılanla poz poz karşılaştırır.",
        route: { view: "contracts" },
        open: mainContract,
      },
    ],
  },
  {
    id: "reprice",
    title: "Keşfi yeni fiyatlarla güncelleyin",
    summary: "Yeni listeyle fiyatlayın, farkı görün.",
    steps: [
      {
        id: "more",
        target: button("Diğer işlemler"),
        title: "Yeniden fiyatla",
        content:
          "Menüden “Yeniden fiyatla” deyip yeni fiyat listesini seçin. Eski keşif revizyon olarak saklanır.",
        route: { view: "estimates" },
        open: listRow,
      },
      {
        id: "difference",
        target: tab("Revizyonlar"),
        title: "Fark",
        content:
          "İki revizyon arasında değişen miktar ve tutarlar poz poz burada yazar.",
        route: { view: "estimates" },
        open: listRow,
      },
    ],
  },
];

/**
 * The guided tours (TASARIM section 11): the general one first, which the first start offers, then
 * the tasks. A new menu item gets its line in `STOPS`, a new main task its tour.
 */
const toursOf = (
  items: readonly MenuItemId[]
): readonly GuidedTour<Route>[] => [generalTour(items), ...TASKS];

export { toursOf };
