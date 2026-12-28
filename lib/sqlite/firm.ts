/** The firm that does a subcontract's work, by its card; the work's name when no card is chosen. */
const doerSql = (alias: string): string =>
  `IFNULL((SELECT a.name FROM party_account a WHERE a.id = ${alias}.contractor_id), ${alias}.name)`;

/** A contract as a list names it: a subcontract by its firm first, then its work. */
const titleSql = (alias: string): string =>
  `CASE WHEN ${alias}.role = 'subcontract' AND ${alias}.contractor_id IS NOT NULL
    THEN ${doerSql(alias)} || ' · ' || ${alias}.name ELSE ${alias}.name END`;

/** The other side of a contract: who pays a main contract's work, who is paid for a subcontract's. */
const otherSideSql = (alias: string): string =>
  `CASE WHEN ${alias}.role = 'subcontract' THEN ${alias}.contractor_id
    ELSE IFNULL(${alias}.employer_id, ${alias}.contractor_id) END`;
const otherSideNameSql = (alias: string): string =>
  `(SELECT a.name FROM party_account a WHERE a.id = ${otherSideSql(alias)})`;
const otherSidePhoneSql = (alias: string): string =>
  `(SELECT NULLIF(c.phone, '') FROM party_account a JOIN party_contact c ON c.id = a.contact_id
    WHERE a.id = ${otherSideSql(alias)})`;

/**
 * Whether the firm itself pays the contract's work: a subcontract's, or a job another firm does
 * for it.
 */
const isOwedSql = (alias: string): string =>
  `(${alias}.role = 'subcontract'
    OR (${alias}.employer_id IS NULL AND ${alias}.contractor_id IS NOT NULL))`;

/**
 * What a contract is searched by: its own words and those of its two sides, by their accounts and by
 * their cards, which hold the phone. engine-kit's search reads a phone in it however it is typed.
 */
const searchSql = (alias: string): string =>
  `${alias}.search || ' ' || IFNULL((SELECT GROUP_CONCAT(a.search || ' ' || c.search, ' ')
    FROM party_account a JOIN party_contact c ON c.id = a.contact_id
    WHERE a.id IN (${alias}.contractor_id, ${alias}.employer_id)), '')`;

export {
  doerSql,
  isOwedSql,
  otherSideNameSql,
  otherSidePhoneSql,
  searchSql,
  titleSql,
};
