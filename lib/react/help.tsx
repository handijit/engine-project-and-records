import type { HelpArticle } from "@handijitcom/app-kit/react";

import type { Route } from "./routes";

/** The help panel's articles (TASARIM section 11): one per main task, the open screen's first. */
const HELP: readonly HelpArticle<Route>[] = [
  {
    id: "price-list",
    title: "Birim fiyat listesini içe almak",
    summary: "Poz ve fiyatlar > Fiyat listeleri: listeyi ekle, dosyayı seç.",
    body: (
      <p>
        Fiyat listeleri sekmesinde kurumu ve yılı yazıp listeyi ekleyin, sonra
        satırındaki “Listeyi içe al” düğmesine basın. Dosyada poz no, tanım,
        birim ve birim fiyat sütunları olmalı. Kurum listesinin pozları sonradan
        değiştirilemez; yanlış dosya aldıysanız “Geri al” deyin.
      </p>
    ),
    keywords: ["poz", "birim fiyat", "excel", "rayiç"],
    screens: ["items"],
    route: { view: "items", tab: "lists" },
  },
  {
    id: "new-price",
    title: "Yeni birim fiyat yapmak",
    summary: "Listede olmayan iş için fiyatı yazın ya da analizle hesaplatın.",
    body: (
      <p>
        Yeni birim fiyatlar sekmesinde pozu yazın. Analize eklediğiniz poz ve
        rayiçlerin tutarı kuruşa yuvarlanıp toplanır, üstüne kâr ve genel gider
        eklenir. Analiz yazmazsanız anlaşılan fiyatı kendiniz yazarsınız.
      </p>
    ),
    keywords: ["analiz", "kâr", "genel gider"],
    screens: ["items"],
    route: { view: "items", tab: "new" },
  },
  {
    id: "estimate",
    title: "Keşif ve metraj yapmak",
    summary: "Pozu yazın, metrajını açıp ölçüleri girin; tutar hesaplanır.",
    body: (
      <>
        <p>
          Keşifler ekranında yeni bir keşif açıp fiyat listesini seçin. Izgarada
          iş grubunu ve poz numarasını yazın; tanım, birim ve fiyat listeden
          gelir. Miktarı doğrudan yazabilir ya da “Metraj” ile ölçü ölçü
          girebilirsiniz.
        </p>
        <p>
          Metrajda boş bıraktığınız ölçü hesaba girmez. Kendi formülünüzü ADET,
          BOY, EN ve YÜKSEKLİK adlarıyla yazabilirsiniz: ADET * (BOY + EN) *
          YÜKSEKLİK. Kapı ve pencere gibi boşlukları düşüm yapın. Ctrl+D üst
          satırdaki değeri kopyalar.
        </p>
      </>
    ),
    keywords: ["keşif", "metraj", "formül", "düşüm", "yaklaşık maliyet"],
    screens: ["estimates"],
    route: { view: "estimates" },
  },
  {
    id: "revision",
    title: "Keşfi revize etmek ve yeniden fiyatlamak",
    summary: "Revizyon aç: eskisi saklanır. Yeniden fiyatla: yeni listeyle.",
    body: (
      <p>
        Keşfin “Diğer işlemler” menüsünde “Revizyon aç” keşfin bir kopyasını
        açar, öncekini değişmeden saklar. “Yeniden fiyatla” aynı işi seçtiğiniz
        listenin fiyatlarıyla yapar ve o listede olmayan pozları söyler. İki
        revizyonun farkı Revizyonlar sekmesindedir.
      </p>
    ),
    keywords: ["revizyon", "fark", "fiyat güncelleme"],
    screens: ["estimates"],
    route: { view: "estimates" },
  },
  {
    id: "backup",
    title: "Yedek almak ve geri yüklemek",
    summary: "Ayarlar > Yedekleme: otomatik yedek, şimdi yedek al, geri yükle.",
    body: (
      <p>
        Program her gün bir kez ve kapanırken yedek alır. Ayarlar &gt;
        Yedekleme&apos;den hemen yedek alabilir, bir USB belleği ikinci klasör
        seçebilir ve eski bir yedeği geri yükleyebilirsiniz.
      </p>
    ),
    keywords: ["yedek", "geri yükle", "usb"],
    screens: ["settings"],
    route: { view: "settings", section: "backup" },
  },
];

export { HELP };
