import fs from "node:fs";
import path from "node:path";
import { connectPgClient } from "./pg-connect.mjs";

async function main() {
  const candidates = [
    process.env.DATABASE_URL_UNPOOLED?.trim(),
    process.env.DATABASE_URL?.trim(),
  ].filter(Boolean);

  if (candidates.length === 0) {
    console.error(
      "ERROR: Set DATABASE_URL_UNPOOLED (or DATABASE_URL) before running migrations."
    );
    process.exit(1);
  }

  const client = await connectPgClient(candidates);
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS public.schema_migrations (
        version text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      );
    `);

    const migrationsDir = path.join(process.cwd(), "db", "migrations");
    const files = fs
      .readdirSync(migrationsDir)
      .filter((f) => f.endsWith(".sql"))
      .sort();

    const { rows: appliedRows } = await client.query(
      "SELECT version FROM public.schema_migrations"
    );
    const applied = new Set(appliedRows.map((r) => r.version));

    for (const file of files) {
      if (applied.has(file)) {
        console.log(`[migrate] Skipping already-applied ${file}`);
        continue;
      }

      const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
      console.log(`[migrate] Applying ${file}...`);
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query(
          "INSERT INTO public.schema_migrations (version) VALUES ($1)",
          [file]
        );
        await client.query("COMMIT");
        console.log(`[migrate] Applied ${file}`);
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      }
    }

    console.log("[migrate] All migrations up to date.");
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error("[migrate] Failed:", err);
  process.exit(1);
});
