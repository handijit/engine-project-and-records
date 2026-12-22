import type { ReactElement, ReactNode } from "react";

/** A record's facts, name over value, as many beside one another as fit; an empty one is left out. */
const Facts = ({
  items,
}: {
  readonly items: readonly (readonly [string, ReactNode])[];
}): ReactElement => (
  <dl className="construction-facts">
    {items
      .filter(([, value]) => value !== null && value !== "")
      .map(([name, value]) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd>{value}</dd>
        </div>
      ))}
  </dl>
);

export { Facts };
