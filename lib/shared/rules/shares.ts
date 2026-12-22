import { divideRounded } from "@handijitcom/decimal";

/** An amount (kuruş) times shares (`Ratio6`), rounded once. */
const timesShares = (amount: number, ...shares: readonly number[]): number =>
  Number(
    divideRounded(
      shares.reduce(
        (product, share) => product * BigInt(share),
        BigInt(amount)
      ),
      10n ** BigInt(6 * shares.length)
    )
  );

export { timesShares };
