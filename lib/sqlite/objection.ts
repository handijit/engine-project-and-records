/** An objection still waiting: neither closed nor written anew. */
const openObjectionSql = (alias: string): string =>
  `${alias}.closed_on IS NULL AND ${alias}.deleted_at IS NULL AND NOT EXISTS (
    SELECT 1 FROM construction_objection n WHERE n.replaces_id = ${alias}.id AND n.deleted_at IS NULL)`;

export { openObjectionSql };
