require("dotenv").config();

const { pool, query } = require("../config/db");
const { initializeDatabase, ensureDefaultSuperAdmin, defaultSuperAdmin } = require("../models/schema");

async function main() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is required.");
  }

  await query("SELECT 1");
  console.log("Database connected");

  await initializeDatabase();
  const result = await ensureDefaultSuperAdmin({ resetPassword: true });
  console.log(`Default dev login ready: username=${defaultSuperAdmin.username} password=${defaultSuperAdmin.password}`);
  console.log(`Super admin action: ${result.action}`);
}

main()
  .catch((error) => {
    console.error("Failed to reset/create super admin:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
