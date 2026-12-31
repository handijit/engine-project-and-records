import { Fact, Facts as FactList } from "@handijitcom/app-kit/react";
import type { ReactElement, ReactNode } from "react";

/** A record's facts, name over value; an empty one is left out. */
const Facts = ({
  items,
}: {
  readonly items: readonly (readonly [string, ReactNode])[];
}): ReactElement => (
  <FactList isOptional>
    {items.map(([name, value]) => (
      <Fact key={name} label={name}>
        {value}
      </Fact>
    ))}
  </FactList>
);

export { Facts };
