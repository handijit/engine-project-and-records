import type { HelpArticle } from "@handijitcom/app-kit/react";

import type { Route } from "./routes";

/** The help panel's articles (TASARIM section 11): one per main task, the open screen's first. */
const HELP: readonly HelpArticle<Route>[] = [
  {
    id: "words",
    title: "Hakediş sözcükleri ne demek",
    summary: "Ataşman, yeşil defter, tahakkuk, mahsup, ihtirazi kayıt, İKN.",
    body: (
      <>
        <p>
          <strong>Ataşman:</strong> yapılan işin ölçülerinin yazıldığı kâğıt.{" "}
          <strong>Yeşil defter:</strong> onaylı ataşmanların kalem kalem
          toplamı. <strong>Hakediş:</strong> bir dönemde yapılan işin karşılığı.
        </p>
        <p>
          <strong>Tahakkuk:</strong> hakedişin KDV’li tutarı, kesintiler
          düşülmeden. <strong>Mahsup:</strong> önceden alınan avansın hakedişten
          düşülmesi. <strong>İhtirazi kayıt:</strong> hakedişi itiraz hakkını
          saklayarak imzalamak. <strong>İKN:</strong> kamu ihalesinin kayıt
          numarası.
        </p>
      </>
    ),
    keywords: ["terim", "sözlük", "ataşman", "tahakkuk", "mahsup", "ikn"],
    screens: ["contracts", "measurements", "payments"],
    route: { view: "contracts" },
  },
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
          Metrajda boş bıraktığınız ölçü sonuca girmez. Kendi formülünüzü ADET,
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
    id: "contract",
    title: "Yeni sözleşme açmak",
    summary: "İş, işveren, imza tarihi, bedel ve kalemler tek ekranda.",
    body: (
      <>
        <p>
          Sözleşmeler ekranında “Yeni sözleşme” deyin. Bedel türü, süre, avans,
          teminat ve fiyat farkı “Diğer koşullar”dadır. Boş bıraktığınız taraf
          sizin firmanızdır. Kalemler bir keşiften gelebilir ya da sözleşme
          açıldıktan sonra teklif cetvelinin Excel dosyasından alınır.
        </p>
        <p>
          Taşeron sözleşmesi ana sözleşmeye bağlanır; aynı iş grubundaki aynı
          poz ana sözleşmenin kalemiyle eşleşir.
        </p>
      </>
    ),
    keywords: ["sözleşme", "taşeron", "teklif cetveli", "avans"],
    screens: ["contracts"],
    route: { view: "contracts" },
  },
  {
    id: "deductions",
    title: "Kesinti oranlarına bakmak",
    summary:
      "Şablonun oranları öneridir; ilk hakedişi onaylarken bir kez sorulur.",
    body: (
      <p>
        Yeni sözleşmeye kesintiler şablondan gelir. Sözleşmenin Özet sekmesinde
        her oranı sözleşmenizle karşılaştırın, gerekirse değiştirin; oranın
        dayanağı satırında yazar. İlk hakedişi onaylarken oranlar bir kez
        sorulur, değiştirdiğiniz oran sonraki onayda yeniden sorulur. Avans
        mahsubunun oranı sözleşmenin bilgilerinden gelir.
      </p>
    ),
    keywords: ["kesinti", "stopaj", "tevkifat", "damga vergisi", "teminat"],
    screens: ["contracts"],
    route: { view: "contracts" },
  },
  {
    id: "opening",
    title: "Önceki hakedişleri programa almak",
    summary: "Son hakedişin numarası, tutarları ve kalem kalem kümülatifler.",
    body: (
      <p>
        Devam eden bir işi programa alırken sözleşmenin Hakedişler sekmesinde
        “Önceki hakedişleri gir” deyin. Son hakedişin numarasını, iş ve fiyat
        farkı tutarını, mahsup edilen avansı ve kalemlerin kümülatifini yazın.
        Kümülatifler Excel dosyasından da gelir. Sonraki hakediş buradan devam
        eder.
      </p>
    ),
    keywords: ["kümülatif", "geçiş", "önceki hakediş"],
    screens: ["contracts"],
    route: { view: "contracts" },
  },
  {
    id: "measurement",
    title: "Ataşman girmek ve onaylamak",
    summary: "Kalemi seç, ölçüleri yaz, onayla.",
    body: (
      <>
        <p>
          Ataşmanlar ekranında “Ataşman gir” deyip sözleşmeyi, kalemi ve ölçü
          tarihini seçin. Ölçüleri satır satır yazın; kapı ve pencere gibi
          boşlukları düşüm yapın. Kroki ve fotoğrafları kendi sekmesine ekleyin;
          föyde resimler de basılır.
        </p>
        <p>
          “Onayla” ölçüleri kaydeder ve ataşmanı yeşil deftere alır. Ölçüyü
          başkası denetliyorsa Diğer işlemler’den “Kontrole gönder” deyin; uygun
          bulunmayan ataşman nedeni yazılarak iade edilir. Götürü bedelde ölçü
          yerine, işin başından beri gerçekleşen yüzdeyi yazarsınız.
        </p>
      </>
    ),
    keywords: ["ataşman", "ölçü", "kroki", "iade", "onay", "yüzde"],
    screens: ["measurements"],
    route: { view: "measurements" },
  },
  {
    id: "correction",
    title: "Hakedişe girmiş bir ölçüyü düzeltmek",
    summary: "Onayı geri alın ya da fazlasını yeni ataşmanda düşüm yazın.",
    body: (
      <p>
        Hakediş sonuncuysa onayını geri alın, ataşmanı iade edip düzeltin.
        Sonrasında hakediş açıldıysa ataşman değişmez: aynı kaleme yeni bir
        ataşman girin ve fazla ölçülen kısmı düşüm satırı olarak yazın; sonraki
        hakedişte kalemin toplamı düzelir.
      </p>
    ),
    keywords: ["düzeltme", "eksi", "fazla ölçü"],
    screens: ["measurements"],
    route: { view: "measurements" },
  },
  {
    id: "ledger",
    title: "Yeşil defteri görmek ve basmak",
    summary: "Sözleşmenin Yeşil defter sekmesi: önceki, bu dönem, toplam.",
    body: (
      <p>
        Sözleşmenin Yeşil defter sekmesinde her kalemin önceki, bu dönem ve
        toplam miktarı yazar. Kalemi açınca bu miktarın hangi ataşmanlardan
        geldiğini görürsünüz. Tarihi değiştirirseniz defter o güne kadar
        hesaplanır.
      </p>
    ),
    keywords: ["yeşil defter", "metraj icmali", "kümülatif"],
    screens: ["contracts"],
    route: { view: "contracts" },
  },
  {
    id: "payment",
    title: "Hakediş nasıl hesaplanır",
    summary: "Dönemi seç, kontrol listesine bak, onayla ve yazdır.",
    body: (
      <>
        <p>
          Hakedişler ekranında “Yeni hakediş” deyip dönemin son gününü seçin.
          Yapılan iş, o güne kadar onaylanan ataşmanların toplamıdır. Buna fiyat
          farkı eklenir, önceki hakedişler düşülür; kalan bu hakedişin
          tutarıdır. Üstüne KDV konur, kesintiler ve avans mahsubu çıkarılır.
        </p>
        <p>
          Hakediş hesaplanmış açılır; ataşman, endeks ya da sözleşme değişirse
          kendiliğinden yeniden hesaplanır. “Onayla ve yazdır” deyince önce
          sorulur, sonra rapor açılır.
        </p>
        <p>
          Kontrol listesinde “Düzeltin” yazan satır varken hakediş onaylanmaz;
          “Uyarı” yazanlara bakıp devam edebilirsiniz. Onaylanan hakediş
          değişmez. Yanlışsa sonraki hakedişi açmadan Diğer işlemler’den “Onayı
          geri al” deyin, düzeltip yeniden onaylayın.
        </p>
        <p>
          Onaylı hakedişin parası gelince Özet sekmesinde “Para geldi”, taşerona
          ödeyince “Ödedim” deyip tutarı yazın; parça parça da yazabilirsiniz.
          Kalan para hakedişte, sözleşmede ve Bugün’de görünür. Kasa ya da cari
          hesap açılmaz.
        </p>
      </>
    ),
    keywords: ["hakediş", "kdv", "ödenecek", "tahakkuk", "onay", "avans"],
    screens: ["payments"],
    route: { view: "payments" },
  },
  {
    id: "escalation",
    title: "Fiyat farkı ve yayımlanmamış endeks",
    summary: "Endeksi yazın ya da ayın farkını sonraya bırakın.",
    body: (
      <p>
        Hakedişin Fiyat farkı sekmesinde her ayın işi, Pn’i ve farkı ayrı
        satırdır. Endeks yazılmadıysa “Endeksleri yaz” deyin. Henüz
        yayımlanmadıysa ayın “Sonraya bırak” kutusunu işaretleyin; endeks
        yazılınca fark, sonraki hakedişe ayrı satır olarak girer. Basılmış
        hakediş değişmez.
      </p>
    ),
    keywords: ["fiyat farkı", "endeks", "pn", "tüik"],
    screens: ["payments"],
    route: { view: "payments" },
  },
  {
    id: "refund",
    title: "Kesileni iade etmek, bir kez kesinti yapmak",
    summary: "Hakedişin Kesintiler sekmesi: iade et ya da kesinti ekle.",
    body: (
      <p>
        “Kesileni iade et” ile önceki hakedişlerde kesilen tutarı nedenini
        yazarak geri verirsiniz; bugüne kadar kesilenden fazlası iade edilemez.
        “Kesinti ekle” yalnız bu hakedişten keser. Her hakedişten kesilecekse
        kesintiyi sözleşmeye ekleyin.
      </p>
    ),
    keywords: ["iade", "ceza", "sgk", "teminat"],
    screens: ["payments"],
    route: { view: "payments" },
  },
  {
    id: "objection",
    title: "Hakedişe itiraz etmek",
    summary: "Hakedişin İtirazlar sekmesinde yazın, dilekçeyi basın.",
    body: (
      <p>
        İtirazlar sekmesinde itiraz ettiğiniz kalemi, olması gereken tutarı ve
        gerekçesini yazın. “Dilekçeyi yazdır” dilekçeyi hazırlar. İtirazı
        hakedişi onaylamadan önce yazarsanız ihtirazi kayıt cümlesi rapora
        girer. Onaylanan rapor değişmez: sonradan yazdığınız dilekçe ayrı
        belgedir; dilerseniz cümleyi raporu imzalarken elle yazabilirsiniz.
        Basılan ya da PDF olarak kaydedilen dilekçe değişmez; “Yerine yenisini
        yaz” ile yeni dilekçe hazırlarsınız. Sonuç gelince itirazı açıp
        sonuçlandığı günü yazın.
      </p>
    ),
    keywords: ["itiraz", "dilekçe", "ihtirazi kayıt"],
    screens: ["payments"],
    route: { view: "payments" },
  },
  {
    id: "final",
    title: "Kesin hakediş ve kesin hesap cetveli",
    summary:
      "Yeni hakedişte türü “Kesin hakediş” seçin; cetvel Belgeler’dedir.",
    body: (
      <p>
        Kesin hakedişte kalan avansın tamamı mahsup edilir ve sonrasında yeni
        hakediş açılmaz. Belgeler sekmesindeki kesin hesap cetveli, her kalemin
        sözleşmedeki ve yapılan miktarını, tutarını ve farkını yazar; Excel’e de
        aktarılır.
      </p>
    ),
    keywords: ["kesin hakediş", "kesin hesap", "cetvel"],
    screens: ["payments"],
    route: { view: "payments" },
  },
  {
    id: "subcontracts",
    title: "Taşeronu ana hakedişle karşılaştırmak",
    summary: "Ana sözleşmenin Taşeronlar sekmesindeki poz karşılaştırması.",
    body: (
      <p>
        Aynı numaralı pozlarda taşeronların toplam miktarı, ana sözleşmede
        yapılanın yanında durur; fazlası kırmızı yazılır. Program engellemez.
        Taşeronun hakedişini hazırlarken aşım varsa kontrol listesi de uyarır.
      </p>
    ),
    keywords: ["taşeron", "karşılaştırma", "aşım"],
    screens: ["contracts", "payments"],
    route: { view: "contracts" },
  },
  {
    id: "schedule",
    title: "İş programını izlemek",
    summary: "Sözleşmenin İş programı sekmesinde ay ay plan ve yapılan iş.",
    body: (
      <p>
        Her aya planlanan tutarı yazın ya da dosyadan alın. Altındaki tablo,
        onaylı ataşmanlarla yapılan işi planın yanına koyar ve toplamda ne kadar
        geride ya da ileride olduğunuzu gösterir.
      </p>
    ),
    keywords: ["iş programı", "gecikme", "sapma"],
    screens: ["contracts"],
    route: { view: "contracts" },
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
