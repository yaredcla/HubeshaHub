async function up(client) {
  await client.query(`ALTER TABLE categories ADD COLUMN IF NOT EXISTS allow_seller_listings BOOLEAN NOT NULL DEFAULT TRUE`);
  await client.query(`ALTER TABLE categories ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE`);
  await client.query(`UPDATE categories SET allow_seller_listings = TRUE WHERE is_active = TRUE`);
}

module.exports = { name: "20260711_001_admin_categories_for_sellers", up };
