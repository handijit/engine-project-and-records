/** A printed table row's cells as they are read, without the marks around them. */
const paperRows = (html: string): readonly (readonly string[])[] =>
  [...html.matchAll(/<tr[^>]*>(.*?)<\/tr>/gs)].map(([, row = ""]) =>
    [...row.matchAll(/<td[^>]*>(.*?)<\/td>/gs)].map(([, cell = ""]) =>
      cell
        .replace(/<[^>]+>/g, "")
        .replaceAll("&nbsp;", " ")
        .trim()
    )
  );

/** A number as a paper writes it ("1.234,5678 m²", "12,50 TL"), in ten-thousandths. */
const printedNumber = (text: string): number => {
  const [number = ""] = /-?[\d.]+(?:,\d+)?/.exec(text) ?? [];
  const [whole = "", part = ""] = number.replaceAll(".", "").split(",");
  return Number(`${whole}${part.padEnd(4, "0")}`);
};

/** What a printed quantity at a printed price comes to, in kuruş, worked out by whole numbers. */
const kurusOf = (qty: string, price: string): number => {
  const exact = BigInt(printedNumber(qty)) * BigInt(printedNumber(price));
  return Number((exact + 500_000n) / 1_000_000n);
};
const printedKurus = (money: string): number => printedNumber(money) / 100;

export { kurusOf, paperRows, printedKurus };
