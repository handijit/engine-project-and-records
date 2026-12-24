/** Each output's name, on screen and as a file, by the code a page asks for it with. */
const OUTPUT_NAMES: Readonly<Record<string, string>> = Object.freeze({
  "estimate-summary": "Keşif özeti ve yaklaşık maliyet",
  "quantity-sheet": "Metraj cetveli",
  "bid-schedule": "Birim fiyat teklif cetveli",
  "measurement-sheet": "Ataşman föyü",
  "green-book": "Yeşil defter (metraj icmali)",
  "payment-report": "Hakediş raporu",
  "sub-payment": "Hakediş raporu",
  "work-done-list": "Yapılan işler listesi",
  summary: "Hakediş icmali",
  escalation: "Fiyat farkı hesap cetveli",
  "final-account": "Kesin hesap cetveli",
  objection: "Hakedişe itiraz dilekçesi",
  analysis: "Birim fiyat analiz föyü",
});

/** A payment's papers by whose they are: a subcontractor's report says so in either form. */
const paymentPaperName = (code: string, role: string): string =>
  role === "subcontract" &&
  (code === "payment-report" || code === "sub-payment")
    ? "Taşeron hakediş raporu"
    : (OUTPUT_NAMES[code] as string);

export { OUTPUT_NAMES, paymentPaperName };
