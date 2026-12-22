import { createTerms } from "@handijitcom/engine-kit";

/**
 * The engine's words by key: a record names itself with them (`terms`) and a sector may say one
 * its own way with all its forms (`plural`, `acc`).
 */
const ENGINE_TERMS = createTerms({
  unit: "Birim",
  "unit.plural": "Birimler",
  "unit.acc": "birimi",
  work_group: "İş grubu",
  "work_group.plural": "İş grupları",
  "work_group.acc": "iş grubunu",
  price_source: "Kurum",
  "price_source.plural": "Kurumlar",
  "price_source.acc": "kurumu",
  price_list: "Fiyat listesi",
  "price_list.plural": "Fiyat listeleri",
  "price_list.acc": "fiyat listesini",
  item: "Poz",
  "item.plural": "Pozlar",
  "item.acc": "pozu",
  new_price: "Yeni birim fiyat",
  "new_price.plural": "Yeni birim fiyatlar",
  "new_price.acc": "yeni birim fiyatı",
  index_value: "Endeks değeri",
  "index_value.plural": "Endeksler",
  "index_value.acc": "endeks değerini",
  estimate: "Keşif",
  "estimate.plural": "Keşifler",
  "estimate.acc": "keşfi",
  estimate_line: "Keşif pozu",
  "estimate_line.plural": "Keşif pozları",
  "estimate_line.acc": "keşif pozunu",
  firm: "Firma",
  "firm.plural": "Firmalar",
  "firm.acc": "firmayı",
  contract: "Sözleşme",
  "contract.plural": "Sözleşmeler",
  "contract.acc": "sözleşmeyi",
  contract_line: "Sözleşme kalemi",
  "contract_line.plural": "Sözleşme kalemleri",
  "contract_line.acc": "sözleşme kalemini",
  deduction: "Kesinti",
  "deduction.plural": "Kesintiler",
  "deduction.acc": "kesintiyi",
  deduction_template: "Şablon kesintisi",
  "deduction_template.plural": "Kesinti şablonları",
  "deduction_template.acc": "şablon kesintisini",
});

export { ENGINE_TERMS };
