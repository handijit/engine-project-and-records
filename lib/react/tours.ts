import { tourTargets } from "@handijitcom/app-kit/react";
import type { GuidedTour } from "@handijitcom/app-kit/react";

import type { Route } from "./routes";

const { menu } = tourTargets;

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
];

export { TOURS };
