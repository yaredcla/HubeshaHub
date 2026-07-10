module.exports = {
  name: "20260710_002_marketplace_seller_auth",
  async up(client) {
    await client.query(`ALTER TABLE marketplace_sellers ADD COLUMN IF NOT EXISTS business_description TEXT NOT NULL DEFAULT ''`);
    await client.query(`ALTER TABLE marketplace_sellers ADD COLUMN IF NOT EXISTS onboarding_complete BOOLEAN NOT NULL DEFAULT FALSE`);
    await client.query(`ALTER TABLE marketplace_sellers ADD COLUMN IF NOT EXISTS terms_accepted_at TIMESTAMPTZ`);
    await client.query(`ALTER TABLE marketplace_sellers ADD COLUMN IF NOT EXISTS onboarding_completed_at TIMESTAMPTZ`);
    await client.query(`ALTER TABLE marketplace_sellers ADD COLUMN IF NOT EXISTS status_admin_note TEXT NOT NULL DEFAULT ''`);
    await client.query(`ALTER TABLE marketplace_sellers ADD COLUMN IF NOT EXISTS status_changed_at TIMESTAMPTZ`);
    await client.query(`ALTER TABLE marketplace_sellers ADD COLUMN IF NOT EXISTS status_changed_by_admin_id UUID REFERENCES admins(id) ON DELETE SET NULL`);

    await client.query(`
      CREATE TABLE IF NOT EXISTS seller_sessions (
        sid VARCHAR NOT NULL PRIMARY KEY,
        sess JSON NOT NULL,
        expire TIMESTAMPTZ NOT NULL
      )
    `);

    await client.query(`CREATE INDEX IF NOT EXISTS idx_seller_sessions_expire ON seller_sessions(expire)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_marketplace_sellers_onboarding ON marketplace_sellers(onboarding_complete)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_marketplace_sellers_email ON marketplace_sellers(email)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_marketplace_sellers_business_name ON marketplace_sellers(business_name)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_marketplace_sellers_location ON marketplace_sellers(location)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_marketplace_sellers_created_at ON marketplace_sellers(created_at)`);
  }
};
