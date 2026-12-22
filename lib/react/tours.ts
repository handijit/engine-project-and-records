import { tourTargets } from "@handijitcom/app-kit/react";
import type { GuidedTour } from "@handijitcom/app-kit/react";

import type { Route } from "./routes";

const { action, button, listRow, menu, nextStep, tab } = tourTargets;

/** The first main contract of the list: a subcontract has no subcontracts of its own. */
const mainContract = (): Element | null =>
  [...document.querySelectorAll("tbody tr")].find((row) =>
    row.textContent.includes("Ana sözleşme")
  ) ?? null;

/**
 * The guided tours (TASARIM section 11): the general one first, which the first start offers, then
 * one for each main task of the engine (program-docs `ux/`); a program's own tasks are its own. A
 * new menu item gets its step here, a new main task its tour.
 */
const TOURS: readonly GuidedTour<Route>[] = [
  {
    id: "general",
    title: "Programı tanıyın",
    summary: "Bölümler ve günlük işin sırası.",
    steps: [
      {
        id: "today",
        target: menu("Bugün"),
        title: "Bugün",
        content: "Günün işi burada: ne bekliyor, sırada ne var.",
        placement: "right",
        route: { view: "today" },
      },
      {
        id: "contracts",
        target: menu("Sözleşmeler"),
        title: "Sözleşmeler",
        content:
          "Ana sözleşmeler ve taşeronlar; kalemleri, kesintileri ve iş programı sözleşmenin sayfasındadır.",
        placement: "right",
        route: { view: "contracts" },
      },
      {
        id: "measurements",
        target: menu("Ataşmanlar"),
        title: "Ataşmanlar",
        content:
          "Şantiyede ölçtüğünüz işi burada yazarsınız; onaylanan ataşman yeşil deftere girer.",
        placement: "right",
        route: { view: "measurements" },
      },
      {
        id: "payments",
        target: menu("Hakedişler"),
        title: "Hakedişler",
        content:
          "Dönemin son gününü seçersiniz; tutar, fiyat farkı ve kesintiler hesaplanır, onaylayıp basarsınız.",
        placement: "right",
        route: { view: "payments" },
      },
      {
        id: "estimates",
        target: menu("Keşifler"),
        title: "Keşifler",
        content:
          "İşin pozlarını ve metrajını burada yazarsınız; yaklaşık maliyet kendiliğinden hesaplanır.",
        placement: "right",
        route: { view: "estimates" },
      },
      {
        id: "items",
        target: menu("Poz ve fiyatlar"),
        title: "Poz ve fiyatlar",
        content:
          "Birim fiyat listelerini Excel’den alırsınız; yeni birim fiyat ve endeksler de burada.",
        placement: "right",
        route: { view: "items" },
      },
      {
        id: "reports",
        target: menu("Raporlar"),
        title: "Raporlar",
        content: "Raporları istediğiniz tarihlerle görür, yazdırırsınız.",
        placement: "right",
        route: { view: "reports" },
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
  },
  {
    id: "contract",
    title: "Sözleşme açın",
    summary: "Kalemleri dosyadan alın, kesintileri onaylayın.",
    steps: [
      {
        id: "new",
        target: action("Yeni sözleşme"),
        title: "Yeni sözleşme",
        content:
          "Tarafları, tarihleri ve bedeli adım adım yazarsınız. Teklif cetveliniz Excel’deyse Kalemler adımında onu seçin.",
        route: { view: "contracts" },
      },
      {
        id: "deductions",
        target: tab("Özet"),
        title: "Kesintileri onaylayın",
        content:
          "Oranlar şablondan öneri olarak gelir. Sözleşmenizle karşılaştırıp onaylayın; onaylanmayan kesinti hakedişe girmez.",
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
    summary: "Ölçüyü yazın, kontrole gönderin, yeşil deftere alın.",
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
        title: "Kontrolde bekleyenler",
        content: "Kontrole gönderilen ataşmanlar bu sekmededir. Satır açılır.",
        route: { view: "measurements", tab: "in_review" },
      },
      {
        id: "approve",
        target: nextStep,
        title: "Onaylayın",
        content:
          "Onaylanan ataşman yeşil deftere girer. Yanlışsa “İade et” deyip nedenini yazın.",
        route: { view: "measurements", tab: "in_review" },
        open: listRow,
      },
    ],
  },
  {
    id: "payment",
    title: "Hakediş hazırlayın",
    summary: "Hesaplayın, onaylayın, raporu yazdırın.",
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
        title: "Hesapla, sonra onayla",
        content:
          "Eksik varsa kontrol listesinde yazar ve düzeltileceği yer açılır. Onaylanan hakediş değişmez.",
        route: { view: "payments", tab: "calculated" },
        open: listRow,
      },
      {
        id: "papers",
        target: tab("Belgeler"),
        title: "Belgeler",
        content:
          "Hakediş raporu, icmal, fiyat farkı ve yapılan işler listesi buradan yazdırılır ya da Excel’e alınır.",
        route: { view: "payments", tab: "calculated" },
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

export { TOURS };
