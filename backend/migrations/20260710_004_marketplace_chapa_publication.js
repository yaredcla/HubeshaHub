module.exports = {
  name: "20260710_004_marketplace_chapa_publication",
  async up(client) {
    await client.query(`ALTER TABLE marketplace_listing_payments ADD COLUMN IF NOT EXISTS chapa_checkout_url TEXT NOT NULL DEFAULT ''`);
    await client.query(`ALTER TABLE marketplace_listing_payments ADD COLUMN IF NOT EXISTS provider_status TEXT NOT NULL DEFAULT ''`);
    await client.query(`ALTER TABLE marketplace_listing_payments ADD COLUMN IF NOT EXISTS provider_response JSONB NOT NULL DEFAULT '{}'::jsonb`);
    await client.query(`ALTER TABLE marketplace_listing_payments ADD COLUMN IF NOT EXISTS failure_reason TEXT NOT NULL DEFAULT ''`);
    await client.query(`ALTER TABLE marketplace_listing_payments ADD COLUMN IF NOT EXISTS verified_amount_etb NUMERIC(12, 2)`);
    await client.query(`ALTER TABLE marketplace_listing_payments ADD COLUMN IF NOT EXISTS verified_currency TEXT NOT NULL DEFAULT ''`);
    await client.query(`ALTER TABLE marketplace_listing_payments ADD COLUMN IF NOT EXISTS processed_at TIMESTAMPTZ`);
    await client.query(`ALTER TABLE marketplace_listing_payments ADD COLUMN IF NOT EXISTS publication_processed_at TIMESTAMPTZ`);
    await client.query(`ALTER TABLE marketplace_listing_payments ADD COLUMN IF NOT EXISTS payment_type TEXT NOT NULL DEFAULT 'initial' CHECK (payment_type IN ('initial', 'renewal'))`);
    await client.query(`ALTER TABLE marketplace_listings ADD COLUMN IF NOT EXISTS payment_id UUID REFERENCES marketplace_listing_payments(id) ON DELETE SET NULL`);
    await client.query(`ALTER TABLE marketplace_listings ADD COLUMN IF NOT EXISTS last_paid_at TIMESTAMPTZ`);

    await client.query(`
      CREATE TABLE IF NOT EXISTS marketplace_payment_webhook_events (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        provider TEXT NOT NULL,
        event_fingerprint TEXT NOT NULL,
        transaction_reference TEXT NOT NULL DEFAULT '',
        signature_valid BOOLEAN NOT NULL DEFAULT FALSE,
        payload JSONB NOT NULL DEFAULT '{}'::jsonb,
        processing_status TEXT NOT NULL DEFAULT 'received',
        processing_error TEXT NOT NULL DEFAULT '',
        received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        processed_at TIMESTAMPTZ,
        UNIQUE(provider, event_fingerprint)
      )
    `);

    await client.query(`CREATE INDEX IF NOT EXISTS idx_marketplace_listing_payments_status ON marketplace_listing_payments(payment_status)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_marketplace_listing_payments_fee_plan_id ON marketplace_listing_payments(fee_plan_id)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_marketplace_listing_payments_created_at ON marketplace_listing_payments(created_at)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_marketplace_listing_payments_payment_type ON marketplace_listing_payments(payment_type)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_marketplace_listings_expires_at ON marketplace_listings(expires_at)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_marketplace_listings_payment_id ON marketplace_listings(payment_id)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_marketplace_payment_webhook_events_reference ON marketplace_payment_webhook_events(transaction_reference)`);

    const count = await client.query("SELECT COUNT(*)::int AS count FROM marketplace_listing_fee_plans");
    if (count.rows[0].count === 0) {
      await client.query(`
        INSERT INTO marketplace_listing_fee_plans (name, description, price_etb, duration_days, listing_limit, is_featured_plan, is_active)
        VALUES
          ('7-Day Listing', 'Publish one approved listing for 7 days.', 100, 7, 1, FALSE, TRUE),
          ('30-Day Listing', 'Publish one approved listing for 30 days.', 300, 30, 1, FALSE, TRUE),
          ('Featured 30-Day Listing', 'Publish and feature one approved listing for 30 days.', 500, 30, 1, TRUE, TRUE)
      `);
    }
  }
};
