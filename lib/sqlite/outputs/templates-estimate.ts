import type { TemplateDefinition } from "@handijitcom/doc-template";

/** A labelled box of the theme (`hd-field`). */
const field = (label: string, value: string, look = ""): string =>
  `<div class="hd-field${look}"><div class="hd-field__label">${label}</div><div class="hd-field__value">${value}</div></div>`;
const FULL = " hd-field--4";

/** What the head of every estimate's paper says. */
const HEAD = `{{> letterhead}}
<div class="hd-boxes">
${field("İşin adı", "{{name}}", FULL)}
${field("Keşif no", "{{code}}")}
${field("Revizyon", "{{revision}}")}
${field("Tarih", "{{today | day}}")}
${field("Fiyatlar", "KDV hariç")}
${field("Fiyat listesi", '{{priceList | default:"–"}}', FULL)}
</div>`;

const ESTIMATE_SUMMARY: TemplateDefinition = {
  key: "construction.estimate-summary",
  name: "Keşif özeti ve yaklaşık maliyet",
  kind: "report",
  paper: "A4",
  source: `${HEAD}
<div class="hd-section">01 · KEŞİF ÖZETİ</div>
<table class="hd-table">
<thead><tr><th>#</th><th>İş grubu</th><th class="num">Tutar</th></tr></thead>
<tbody>
{{#each groups as group}}
<tr><td>{{group.number}}</td><td>{{group.name}}</td><td class="num">{{group.total | money}}</td></tr>
{{/each}}
<tr><td></td><td><strong>Yaklaşık maliyet (KDV hariç)</strong></td><td class="num"><strong>{{total | money}}</strong></td></tr>
</tbody>
</table>
<div class="hd-section">02 · YAKLAŞIK MALİYET CETVELİ</div>
<table class="hd-table">
<thead><tr><th>Poz no</th><th>Tanım</th><th class="num">Miktar</th><th class="num">Birim fiyat</th><th class="num">Tutar</th></tr></thead>
<tbody>
{{#each groups as group}}
<tr><td colspan="4"><strong>{{group.name}}</strong></td><td class="num"><strong>{{group.total | money}}</strong></td></tr>
{{#each group.lines as line}}
<tr><td>{{line.code}}</td><td>{{line.description}}</td><td class="num">{{line.qty | quantity:4:line.unit}}</td><td class="num">{{line.unit_price | price}}</td><td class="num">{{line.amount | money}}</td></tr>
{{/each}}
{{/each}}
</tbody>
</table>
{{> footer}}`,
};

const QUANTITY_SHEET: TemplateDefinition = {
  key: "construction.quantity-sheet",
  name: "Metraj cetveli",
  kind: "report",
  paper: "A4-landscape",
  source: `${HEAD}
<table class="hd-table">
<thead><tr><th>Açıklama</th><th>Pafta</th><th>Kat</th><th>Aks</th><th class="num">Adet</th><th class="num">Boy</th><th class="num">En</th><th class="num">Yükseklik</th><th>Formül</th><th class="num">Azı (düşüm)</th><th class="num">Çoğu</th></tr></thead>
<tbody>
{{#each lines as line}}
<tr><td colspan="9"><strong>{{line.code}} · {{line.description}}</strong> ({{line.group_name}})</td><td></td><td class="num"><strong>{{line.qty | quantity:4:line.unit}}</strong></td></tr>
{{#each line.measures as measure}}
<tr><td>{{measure.description}}</td><td>{{measure.sheet}}</td><td>{{measure.floor}}</td><td>{{measure.axis}}</td><td class="num">{{measure.count | quantity:4}}</td><td class="num">{{measure.length | quantity:4}}</td><td class="num">{{measure.width | quantity:4}}</td><td class="num">{{measure.height | quantity:4}}</td><td>{{measure.formula}}</td><td class="num">{{measure.less | quantity:4}}</td><td class="num">{{measure.more | quantity:4}}</td></tr>
{{/each}}
{{/each}}
</tbody>
</table>
{{> footer}}`,
};

const BID_SCHEDULE: TemplateDefinition = {
  key: "construction.bid-schedule",
  name: "Birim fiyat teklif cetveli",
  kind: "form",
  paper: "A4",
  source: `${HEAD}
<table class="hd-table">
<thead><tr><th>Sıra</th><th>Poz no</th><th>İş kaleminin adı</th><th>Birim</th><th class="num">Miktar</th><th class="num">Teklif edilen birim fiyat</th><th class="num">Tutar</th></tr></thead>
<tbody>
{{#each lines as line}}
<tr><td>{{line.number}}</td><td>{{line.code}}</td><td>{{line.description}}</td><td>{{line.unit}}</td><td class="num">{{line.qty | quantity:4}}</td><td class="num">{{line.price | price}}</td><td class="num">{{line.total | money}}</td></tr>
{{/each}}
<tr><td colspan="6"><strong>Toplam (KDV hariç)</strong></td><td class="num"><strong>{{bidTotal | money}}</strong></td></tr>
</tbody>
</table>
<div class="hd-signs"><div><div class="hd-sign__title">Teklif veren</div><div class="hd-sign__caption">Ad, kaşe ve imza</div></div></div>
{{> footer}}`,
};

export { BID_SCHEDULE, ESTIMATE_SUMMARY, QUANTITY_SHEET };
