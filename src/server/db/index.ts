import { fileURLToPath } from "node:url";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import * as schema from "./schema.js";

export const openDb = (url: string) => {
  const client = postgres(url, { max: 5 });
  const db = drizzle(client, { schema });

  return { db, close: () => client.end() };
};

export type Db = ReturnType<typeof openDb>["db"];

export const runMigrations = async (db: Db): Promise<void> => {
  await migrate(db, {
    migrationsFolder: fileURLToPath(
      new URL("../../../drizzle", import.meta.url),
    ),
  });
};

export const getSettings = async (db: Db): Promise<schema.Settings> => {
  const row = await db.query.settings.findFirst({
    where: eq(schema.settings.id, 1),
  });

  return { ...schema.DEFAULT_SETTINGS, ...(row?.value ?? {}) };
};

export const saveSettings = async (
  db: Db,
  value: schema.Settings,
): Promise<void> => {
  await db
    .insert(schema.settings)
    .values({ id: 1, value })
    .onConflictDoUpdate({
      target: schema.settings.id,
      set: { value, updatedAt: new Date() },
    });
};
