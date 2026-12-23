/** The firm that does a subcontract's work, by its card; the work's name when no card is chosen. */
const doerSql = (alias: string): string =>
  `IFNULL((SELECT a.name FROM party_account a WHERE a.id = ${alias}.contractor_id), ${alias}.name)`;

/** A contract as a list names it: a subcontract by its firm first, then its work. */
const titleSql = (alias: string): string =>
  `CASE WHEN ${alias}.role = 'subcontract' AND ${alias}.contractor_id IS NOT NULL
    THEN ${doerSql(alias)} || ' · ' || ${alias}.name ELSE ${alias}.name END`;

/** What a contract is searched by: its own words and those of its two sides. */
const searchSql = (alias: string): string =>
  `${alias}.search || ' ' || IFNULL((SELECT GROUP_CONCAT(a.search, ' ') FROM party_account a
    WHERE a.id IN (${alias}.contractor_id, ${alias}.employer_id)), '')`;

export { doerSql, searchSql, titleSql };
