module.exports = {
  name: "20260710_003_marketplace_listing_moderation",
  async up(client) {
    await client.query(`ALTER TABLE marketplace_listings ADD COLUMN IF NOT EXISTS submitted_for_review_at TIMESTAMPTZ`);
    await client.query(`ALTER TABLE marketplace_listings ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ`);
    await client.query(`ALTER TABLE marketplace_listings ADD COLUMN IF NOT EXISTS reviewed_by_admin_id UUID REFERENCES admins(id) ON DELETE SET NULL`);
    await client.query(`ALTER TABLE marketplace_category_requests ADD COLUMN IF NOT EXISTS category_id UUID REFERENCES categories(id) ON DELETE SET NULL`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_marketplace_listings_submitted_for_review_at ON marketplace_listings(submitted_for_review_at)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_marketplace_listings_reviewed_at ON marketplace_listings(reviewed_at)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_marketplace_category_requests_category_id ON marketplace_category_requests(category_id)`);
  }
};
