async function up(client) {
  await client.query(`
    CREATE TABLE IF NOT EXISTS marketplace_ai_logs (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      seller_id UUID REFERENCES marketplace_sellers(id) ON DELETE SET NULL,
      listing_id UUID REFERENCES marketplace_listings(id) ON DELETE SET NULL,
      feature TEXT NOT NULL,
      provider TEXT NOT NULL DEFAULT '',
      model TEXT NOT NULL DEFAULT '',
      input_summary TEXT NOT NULL DEFAULT '',
      output_summary TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL CHECK (status IN ('success', 'failed')),
      error_message TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await client.query("CREATE INDEX IF NOT EXISTS idx_marketplace_ai_logs_seller_feature_created ON marketplace_ai_logs (seller_id, feature, created_at DESC)");
  await client.query("CREATE INDEX IF NOT EXISTS idx_marketplace_ai_logs_listing ON marketplace_ai_logs (listing_id)");
  await client.query("CREATE INDEX IF NOT EXISTS idx_marketplace_ai_logs_created ON marketplace_ai_logs (created_at DESC)");
}

module.exports = { name: "20260723_001_marketplace_ai_logs", up };
