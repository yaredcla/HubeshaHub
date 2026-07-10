const { pool } = require("../config/db");
const migrations = require("./index");

async function ensureMigrationsTable(client) {
  await client.query(`
    CREATE TABLE IF NOT EXISTS app_migrations (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
}

async function runMigrations() {
  const client = await pool.connect();
  try {
    await ensureMigrationsTable(client);
    const { rows } = await client.query("SELECT name FROM app_migrations");
    const applied = new Set(rows.map((row) => row.name));

    for (const migration of migrations) {
      if (applied.has(migration.name)) continue;

      await client.query("BEGIN");
      try {
        await migration.up(client);
        await client.query("INSERT INTO app_migrations (name) VALUES ($1)", [migration.name]);
        await client.query("COMMIT");
        console.log(`Migration applied: ${migration.name}`);
      } catch (error) {
        await client.query("ROLLBACK");
        error.message = `Migration failed (${migration.name}): ${error.message}`;
        throw error;
      }
    }

    if (migrations.every((migration) => applied.has(migration.name))) {
      console.log("Migrations already up to date");
    }
  } finally {
    client.release();
  }
}

module.exports = { runMigrations };
