import type { TemplateDefinition } from "@handijitcom/doc-template";

import { field, FULL } from "./fields";
import { SIGNS } from "./signs";

const MEASUREMENT_SHEET: TemplateDefinition = {
  key: "construction.measurement-sheet",
  name: "Ataşman föyü",
  kind: "form",
  paper: "A4",
  source: `{{> letterhead}}
<div class="hd-boxes">
${field("İşin adı", "{{contract.name}}", FULL)}
${field("Ataşman no", "{{code}}")}
${field("Ölçü tarihi", "{{measured_on | day}}")}
${field("Poz no", "{{line_code}}")}
${field("Durum", "{{state}}")}
${field("Yapılan iş", "{{line_description}} ({{group_name}})", FULL)}
${field("İşi yapan taşeron", '{{subcontract | default:"–"}}', FULL)}
</div>
{{#if measures}}
<table class="hd-table">
<thead><tr><th>Açıklama</th><th>Yeri</th><th class="num">Adet</th><th class="num">Boy</th><th class="num">En</th><th class="num">Yükseklik</th><th class="num">Azı (düşüm)</th><th class="num">Çoğu</th></tr></thead>
<tbody>
{{#each measures as measure}}
<tr><td>{{measure.description}}</td><td>{{measure.place}}</td><td class="num">{{measure.count | quantity:4}}</td><td class="num">{{measure.length | quantity:4}}</td><td class="num">{{measure.width | quantity:4}}</td><td class="num">{{measure.height | quantity:4}}</td><td class="num">{{measure.less | quantity:4}}</td><td class="num">{{measure.more | quantity:4}}</td></tr>
{{/each}}
</tbody>
</table>
{{/if}}
<div class="hd-boxes">
${field("{{qtyLabel}}", "<strong>{{qty | quantity:4:unit}}</strong>", FULL)}
</div>
{{#if photos}}
<div class="hd-section">KROKİ VE FOTOĞRAFLAR</div>
<div class="hd-photos">
{{#each photos as photo}}
<figure class="hd-photo"><img class="hd-photo__image" src="{{photo.image | image}}"><figcaption class="hd-photo__caption">{{photo.title}}</figcaption></figure>
{{/each}}
</div>
{{/if}}
{{#if hasSketchBox}}
<div class="hd-section">KROKİ</div>
<div class="sketch">Ekli kroki yoksa buraya elle çizilir.</div>
{{/if}}
${SIGNS}
{{> footer}}`,
  css: `.sketch{height:75mm;border:.3mm solid currentColor;padding:2mm;font-size:8pt}`,
};

const GREEN_BOOK: TemplateDefinition = {
  key: "construction.green-book",
  name: "Yeşil defter (metraj icmali)",
  kind: "report",
  paper: "A4-landscape",
  source: `{{> letterhead}}
<div class="hd-boxes">
${field("İşin adı", "{{contract.name}}", FULL)}
${field("Sözleşme no", '{{contract.contract_no | default:"–"}}')}
${field("Şu tarihe kadar", "{{until | day}}")}
</div>
<table class="hd-table">
<thead><tr><th>Poz no</th><th>Tanım</th><th>Ataşman</th><th>Tarih</th><th class="num">Sözleşmede</th><th class="num">Önceki</th><th class="num">Bu dönem</th><th class="num">Toplam</th></tr></thead>
<tbody>
{{#each lines as line}}
<tr><td><strong>{{line.code}}</strong></td><td colspan="3"><strong>{{line.description}}</strong> ({{line.group_name}})</td><td class="num">{{line.planned | quantity:4:line.unit}}</td><td class="num">{{line.prev | quantity:4}}</td><td class="num">{{line.period | quantity:4}}</td><td class="num"><strong>{{line.cum | quantity:4}}</strong></td></tr>
{{#each line.entries as entry}}
<tr><td></td><td>{{entry.subcontract}}</td><td>{{entry.code}}</td><td>{{entry.measured_on | day}}</td><td></td><td class="num">{{entry.before | quantity:4}}</td><td class="num">{{entry.now | quantity:4}}</td><td class="num">{{entry.until | quantity:4}}</td></tr>
{{/each}}
{{/each}}
</tbody>
</table>
{{#if hasUnpaid}}
<div class="hd-note">“Bu dönem” sütunundaki miktarlar hakedişe girmemiştir; düzeltilebilir.</div>
{{/if}}
${SIGNS}
{{> footer}}`,
};

export { GREEN_BOOK, MEASUREMENT_SHEET };
