/** Each output's name, on screen and as a file, by the code a page asks for it with. */
const OUTPUT_NAMES: Readonly<Record<string, string>> = Object.freeze({
  "estimate-summary": "Keşif özeti ve yaklaşık maliyet",
  "quantity-sheet": "Metraj cetveli",
  "bid-schedule": "Birim fiyat teklif cetveli",
  "measurement-sheet": "Krokili ataşman föyü",
  "green-book": "Yeşil defter (metraj icmali)",
});

export { OUTPUT_NAMES };
