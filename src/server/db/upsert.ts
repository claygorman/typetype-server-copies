import { getTableColumns, sql, type SQL } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";

/**
 * The `set` of an upsert that takes these columns from the row being inserted (Postgres `excluded.*`).
 * Column names come from the schema, so a renamed column cannot drift.
 */
export const fromInserted = <
  T extends PgTable,
  K extends keyof T["_"]["columns"] & string,
>(
  table: T,
  keys: K[],
): Record<K, SQL> => {
  const columns = getTableColumns(table);

  return Object.fromEntries(
    keys.map((key) => [key, sql.raw(`excluded."${columns[key]?.name}"`)]),
  ) as Record<K, SQL>;
};
