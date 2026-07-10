require("dotenv").config();

const { pool, query } = require("../config/db");
const { initializeDatabase } = require("../models/schema");
const { runMigrations } = require("../migrations/runner");

async function main() {
  await query("SELECT 1");
  console.log("Database connected");
  await initializeDatabase();
  await runMigrations();

  const { rows: tables } = await query(`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name LIKE 'marketplace_%'
    ORDER BY table_name
  `);

  const { rows: indexes } = await query(`
    SELECT indexname
    FROM pg_indexes
    WHERE schemaname = 'public'
      AND indexname LIKE 'idx_marketplace_%'
    ORDER BY indexname
  `);

  console.log(`Marketplace tables: ${tables.map((row) => row.table_name).join(", ")}`);
  console.log(`Marketplace indexes: ${indexes.length}`);
}

main()
  .catch((error) => {
    console.error("Marketplace Phase 1 verification failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
