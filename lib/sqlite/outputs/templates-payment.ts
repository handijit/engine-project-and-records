import type { TemplateDefinition } from "@handijitcom/doc-template";

import { field, FULL } from "./fields";
import { SIGNS } from "./signs";

/** The two parties and the job, as every paper of a payment says them. */
const JOB = `${field("İşin adı", "{{contract.name}}", FULL)}
${field("İdare / işveren", "{{employer}}", " hd-field--2")}
${field("Yüklenici", "{{contractor}}", " hd-field--2")}`;
const PERIOD = `${field("Hakediş no", "{{no}}")}
${field("Dönem", "{{payment.period_start | day}} – {{payment.period_end | day}}")}`;

const HEAD = `{{> letterhead}}
<div class="hd-boxes">
${JOB}
${field("Sözleşme no", '{{contract.contract_no | default:"–"}}')}
${field("Sözleşme bedeli", "{{contract.amount | money}}")}
${PERIOD}
</div>`;

const row = (letter: string, label: string, value: string): string =>
  `<tr><td>${letter}</td><td>${label}</td><td class="num">{{totals.${value} | money}}</td></tr>`;
const strong = (letter: string, label: string, value: string): string =>
  `<tr><td><strong>${letter}</strong></td><td><strong>${label}</strong></td><td class="num"><strong>{{totals.${value} | money}}</strong></td></tr>`;

/** The account of the payment, A to what is paid. */
const ACCOUNT = `<table class="hd-table">
<thead><tr><th></th><th>Hakediş hesabı</th><th class="num">Tutar</th></tr></thead>
<tbody>
${row("A", "Sözleşme fiyatlarıyla yapılan işin tutarı", "a")}
${row("B", "Fiyat farkı", "b")}
${row("C", "Toplam (A + B)", "c")}
${row("D", "Bir önceki hakedişin toplam tutarı", "d")}
${strong("E", "Bu hakedişin tutarı (C − D)", "e")}
${row("F", "KDV ({{contract.vat_rate | pct}})", "f")}
${strong("G", "Tahakkuk tutarı (E + F)", "g")}
${row("H", "Kesintiler ve mahsuplar toplamı", "h")}
${strong("", "Ödenecek tutar (G − H)", "payable")}
</tbody>
</table>
<div class="hd-note">Yalnız {{totals.payable | words}}</div>`;

const DEDUCTIONS = `<table class="hd-table">
<thead><tr><th>Kesinti</th><th class="num">Neyin üzerinden</th><th class="num">Oran</th><th class="num">Tutar</th></tr></thead>
<tbody>
{{#each deductions as deduction}}
<tr><td>{{deduction.label}}{{#if deduction.note}}<br><span class="hd-muted">{{deduction.note}}</span>{{/if}}</td><td class="num">{{deduction.base_amount | money}}</td><td class="num">{{deduction.percent}}</td><td class="num">{{deduction.amount | money}}</td></tr>
{{else}}
<tr><td colspan="4">Bu hakedişte kesinti yok.</td></tr>
{{/each}}
<tr><td colspan="3"><strong>Toplam (H)</strong></td><td class="num"><strong>{{totals.h | money}}</strong></td></tr>
</tbody>
</table>`;

const PAYMENT_REPORT: TemplateDefinition = {
  key: "construction.payment-report",
  name: "Hakediş raporu",
  kind: "form",
  paper: "A4",
  source: `{{> letterhead}}
<div class="hd-boxes">
${JOB}
${field("Hakediş no", "{{no}}")}
${field("İhale kayıt no", '{{contract.tender_no | default:"–"}}')}
${field("Sözleşme no", '{{contract.contract_no | default:"–"}}')}
${field("Sözleşme tarihi", "{{contract.signed_on | day}}")}
${field("Sözleşme bedeli", "{{contract.amount | money}}")}
${field("İşe başlama", "{{contract.site_handover_on | day}}")}
${field("Süre uzatımı", "{{extension}}")}
${field("İşin bitimi", "{{contract.due_on | day}}")}
${field("Hakedişin dönemi", "{{payment.period_start | day}} – {{payment.period_end | day}}", " hd-field--2")}
${field("Düzenleme tarihi", "{{today | day}}", " hd-field--2")}
</div>
${ACCOUNT}
{{#if reservation}}
<div class="hd-note"><strong>{{reservation}}</strong></div>
{{/if}}
${SIGNS}
<div class="hd-page-break"></div>
<div class="hd-section">KESİNTİLER VE MAHSUPLAR</div>
${DEDUCTIONS}
{{> footer}}`,
};

const SUB_PAYMENT: TemplateDefinition = {
  key: "construction.sub-payment",
  name: "Taşeron hakediş raporu",
  kind: "form",
  paper: "A4",
  source: `${HEAD}
<div class="hd-section">01 · YAPILAN İŞLER</div>
<table class="hd-table">
<thead><tr><th>Poz no</th><th>Tanım</th><th class="num">Önceki</th><th class="num">Bu dönem</th><th class="num">Toplam</th><th class="num">Birim fiyat</th><th class="num">Tutar</th></tr></thead>
<tbody>
{{#each lines as line}}
<tr><td>{{line.code}}</td><td>{{line.description}}</td><td class="num">{{line.prev | quantity:4}}</td><td class="num">{{line.period | quantity:4}}</td><td class="num">{{line.cum | quantity:4:line.measure}}</td><td class="num">{{line.price | price}}</td><td class="num">{{line.cum_amount | money}}</td></tr>
{{/each}}
</tbody>
</table>
<div class="hd-section">02 · HESAP</div>
${ACCOUNT}
<div class="hd-section">03 · KESİNTİLER VE MAHSUPLAR</div>
${DEDUCTIONS}
{{#if reservation}}
<div class="hd-note"><strong>{{reservation}}</strong></div>
{{/if}}
${SIGNS}
{{> footer}}`,
};

const WORK_DONE_LIST: TemplateDefinition = {
  key: "construction.work-done-list",
  name: "Yapılan işler listesi",
  kind: "report",
  paper: "A4-landscape",
  source: `${HEAD}
<table class="hd-table">
<thead><tr><th>Poz no</th><th>Tanım</th><th class="num">Önceki miktar</th><th class="num">Bu dönem</th><th class="num">Toplam miktar</th><th class="num">Birim fiyat</th><th class="num">Önceki tutar</th><th class="num">Bu dönem tutarı</th><th class="num">Toplam tutar</th></tr></thead>
<tbody>
{{#each groups as group}}
<tr><td colspan="6"><strong>{{group.name}}</strong></td><td class="num"><strong>{{group.prev | money}}</strong></td><td class="num"><strong>{{group.period | money}}</strong></td><td class="num"><strong>{{group.cum | money}}</strong></td></tr>
{{#each group.lines as line}}
<tr><td>{{line.code}}</td><td>{{line.description}}</td><td class="num">{{line.prev | quantity:4}}</td><td class="num">{{line.period | quantity:4}}</td><td class="num">{{line.cum | quantity:4:line.measure}}</td><td class="num">{{line.price | price}}</td><td class="num">{{line.prev_amount | money}}</td><td class="num">{{line.period_amount | money}}</td><td class="num">{{line.cum_amount | money}}</td></tr>
{{/each}}
{{/each}}
<tr><td colspan="6"><strong>Toplam (KDV hariç)</strong></td><td class="num"><strong>{{sums.prev | money}}</strong></td><td class="num"><strong>{{sums.period | money}}</strong></td><td class="num"><strong>{{sums.cum | money}}</strong></td></tr>
</tbody>
</table>
${SIGNS}
{{> footer}}`,
};

const SUMMARY: TemplateDefinition = {
  key: "construction.payment-summary",
  name: "Hakediş icmali",
  kind: "report",
  paper: "A4",
  source: `${HEAD}
<table class="hd-table">
<thead><tr><th>#</th><th>İş grubu</th><th class="num">Önceki tutar</th><th class="num">Bu dönem</th><th class="num">Toplam</th></tr></thead>
<tbody>
{{#each groups as group}}
<tr><td>{{group.number}}</td><td>{{group.name}}</td><td class="num">{{group.prev | money}}</td><td class="num">{{group.period | money}}</td><td class="num">{{group.cum | money}}</td></tr>
{{/each}}
<tr><td></td><td><strong>Yapılan iş (KDV hariç)</strong></td><td class="num"><strong>{{sums.prev | money}}</strong></td><td class="num"><strong>{{sums.period | money}}</strong></td><td class="num"><strong>{{sums.cum | money}}</strong></td></tr>
</tbody>
</table>
${ACCOUNT}
${SIGNS}
{{> footer}}`,
};

const FINAL_ACCOUNT: TemplateDefinition = {
  key: "construction.final-account",
  name: "Kesin hesap cetveli",
  kind: "report",
  paper: "A4-landscape",
  source: `${HEAD}
<table class="hd-table">
<thead><tr><th>Poz no</th><th>Tanım</th><th class="num">Sözleşme miktarı</th><th class="num">Yapılan miktar</th><th class="num">Fark</th><th class="num">Birim fiyat</th><th class="num">Sözleşme tutarı</th><th class="num">Yapılan tutar</th><th class="num">Tutar farkı</th></tr></thead>
<tbody>
{{#each groups as group}}
<tr><td colspan="6"><strong>{{group.name}}</strong></td><td class="num"><strong>{{group.amount | money}}</strong></td><td class="num"><strong>{{group.done_amount | money}}</strong></td><td class="num"><strong>{{group.amount_difference | money}}</strong></td></tr>
{{#each group.lines as line}}
<tr><td>{{line.code}}</td><td>{{line.description}}</td><td class="num">{{line.planned | quantity:4:line.measure}}</td><td class="num">{{line.qty | quantity:4:line.measure}}</td><td class="num">{{line.difference | quantity:4}}</td><td class="num">{{line.price | price}}</td><td class="num">{{line.amount | money}}</td><td class="num">{{line.done_amount | money}}</td><td class="num">{{line.amount_difference | money}}</td></tr>
{{/each}}
{{/each}}
<tr><td colspan="6"><strong>Toplam (KDV hariç)</strong></td><td class="num"><strong>{{sums.amount | money}}</strong></td><td class="num"><strong>{{sums.done_amount | money}}</strong></td><td class="num"><strong>{{sums.amount_difference | money}}</strong></td></tr>
</tbody>
</table>
<div class="hd-boxes">
${field("Yapılan iş (A)", "{{totals.a | money}}")}
${field("Fiyat farkı (B)", "{{totals.b | money}}")}
${field("Kesin hesap tutarı (A + B)", "<strong>{{totals.c | money}}</strong>", " hd-field--2")}
</div>
${SIGNS}
{{> footer}}`,
};

const ESCALATION: TemplateDefinition = {
  key: "construction.escalation",
  name: "Fiyat farkı hesap cetveli",
  kind: "report",
  paper: "A4",
  source: `${HEAD}
<div class="hd-note">Fiyat farkı = (yapılan iş − avans mahsubu) × B × (Pn − 1). Pn, katsayıların endeks oranlarıyla çarpımlarının toplamıdır; 1’den küçükse avans mahsubu düşülmez.</div>
{{#each months as month}}
<div class="hd-section">{{month.title}}</div>
<table class="hd-table">
<thead><tr><th>Katsayı</th><th>Endeks</th><th class="num">Ağırlık</th><th class="num">{{base}}</th><th class="num">{{month.index}}</th></tr></thead>
<tbody>
{{#each month.indices as index}}
<tr><td>{{index.symbol}}</td><td>{{index.index_name}}</td><td class="num">{{index.coef | scaled:6:2:6}}</td><td class="num">{{index.first | scaled:6:2:6}}</td><td class="num">{{index.now | scaled:6:2:6}}</td></tr>
{{/each}}
</tbody>
</table>
<table class="hd-table">
<thead><tr><th class="num">Yapılan iş (An)</th><th class="num">Avans mahsubu</th><th class="num">B</th><th class="num">Pn</th><th class="num">Fiyat farkı</th></tr></thead>
<tbody><tr><td class="num">{{month.work_amount | money}}</td><td class="num">{{month.advance_amount | money}}</td><td class="num">{{contract.escalation_b | scaled:6:2:6}}</td><td class="num">{{month.pn | scaled:6:6:6}}</td><td class="num"><strong>{{month.amount | money}}</strong></td></tr></tbody>
</table>
{{/each}}
<div class="hd-boxes">
${field("Bu hakedişin fiyat farkı", "<strong>{{difference | money}}</strong>", FULL)}
</div>
${SIGNS}
{{> footer}}`,
};

const OBJECTION_LETTER: TemplateDefinition = {
  key: "construction.objection",
  name: "Hakedişe itiraz dilekçesi",
  kind: "form",
  paper: "A4",
  source: `{{> letterhead}}
<p>{{objection.petition_on | day}}</p>
<p><strong>{{employer}}</strong></p>
<p><strong>Konu:</strong> {{contract.name}} işi, {{no}} numaralı {{kindName}}</p>
<p>{{no}} numaralı {{kindName}} için aşağıdaki nedenle itiraz ediyoruz.</p>
<div class="hd-boxes">
${field("İtiraz edilen kalem", "{{objection.subject}}", FULL)}
${field("Hakedişin tutarı (KDV hariç)", "{{totals.e | money}}", " hd-field--2")}
${field("Olması gereken tutar", "{{objection.claimed_amount | money}}", " hd-field--2")}
${field("Gerekçesi ve dayanağı", '<span class="hd-text">{{objection.reason}}</span>', FULL)}
</div>
<p>Hakedişi bu itirazımız saklı kalmak üzere imzalıyoruz; düzeltilmesini talep ederiz.</p>
<div class="hd-signs"><div><div class="hd-sign__title">Yüklenici</div><div class="hd-sign__caption">{{contractor}}, kaşe ve imza</div></div></div>
{{> footer}}`,
};

const ANALYSIS: TemplateDefinition = {
  key: "construction.analysis",
  name: "Birim fiyat analiz föyü",
  kind: "form",
  paper: "A4",
  source: `{{> letterhead}}
<div class="hd-boxes">
${field("Poz no", "{{price.code}}")}
${field("Birim", "{{price.unit}}")}
${field("Tarih", "{{today | day}}", " hd-field--2")}
${field("Tanım", "{{price.description}}", FULL)}
</div>
{{#if lines}}
<table class="hd-table">
<thead><tr><th>Poz ya da rayiç no</th><th>Tanım</th><th class="num">Miktar</th><th class="num">Birim fiyat</th><th class="num">Tutar</th></tr></thead>
<tbody>
{{#each lines as line}}
<tr><td>{{line.code}}</td><td>{{line.description}}</td><td class="num">{{line.qty | quantity:4:line.unit}}</td><td class="num">{{line.unit_price | price}}</td><td class="num">{{line.amount | money}}</td></tr>
{{/each}}
<tr><td colspan="4">Toplam</td><td class="num">{{subtotal | money}}</td></tr>
<tr><td colspan="4">Kâr ve genel gider ({{price.overhead_rate | pct}})</td><td class="num">{{overhead | money}}</td></tr>
</tbody>
</table>
{{/if}}
<div class="hd-boxes">
${field("1 {{price.unit}} için birim fiyat (KDV hariç)", "<strong>{{price.unit_price | price}} TL</strong>", FULL)}
</div>
<div class="hd-signs">
<div><div class="hd-sign__title">Düzenleyen</div><div class="hd-sign__caption">Ad ve imza</div></div>
<div><div class="hd-sign__title">Kontrol eden</div><div class="hd-sign__caption">Ad ve imza</div></div>
<div><div class="hd-sign__title">Onaylayan</div><div class="hd-sign__caption">Ad ve imza</div></div>
</div>
{{> footer}}`,
};

export {
  ANALYSIS,
  ESCALATION,
  FINAL_ACCOUNT,
  OBJECTION_LETTER,
  PAYMENT_REPORT,
  SUB_PAYMENT,
  SUMMARY,
  WORK_DONE_LIST,
};
