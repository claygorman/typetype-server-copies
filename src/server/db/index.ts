import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";

import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import * as schema from "./schema.js";

/**
 * Creates the service's database when it does not exist yet, so a new install needs no setup step. Needs a user
 * allowed to create databases (the Postgres of TypeType's compose file has one); otherwise create it by hand.
 */
export const ensureDatabase = async (url: string): Promise<void> => {
  const target = new URL(url);
  const name = decodeURIComponent(target.pathname.replace(/^\//, ""));

  if (!name) return;

  const admin = new URL(url);

  admin.pathname = "/postgres";

  const sql = postgres(admin.toString(), { max: 1, onnotice: () => undefined });

  try {
    const found = await sql`select 1 from pg_database where datname = ${name}`;

    if (found.length === 0)
      await sql.unsafe(`create database "${name.replaceAll('"', '""')}"`);
  } catch {
    // No rights or no "postgres" database: assume it was made by hand; the migration will say if not.
  } finally {
    await sql.end();
  }
};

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

/** Reads a generated secret, making and storing it the first time. */
export const generatedSecret = async (
  db: Db,
  name: string,
): Promise<string> => {
  await db
    .insert(schema.secrets)
    .values({ name, value: randomBytes(32).toString("base64url") })
    .onConflictDoNothing();

  const row = await db.query.secrets.findFirst({
    where: eq(schema.secrets.name, name),
  });

  if (!row) throw new Error(`secret ${name} missing after insert`);

  return row.value;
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
