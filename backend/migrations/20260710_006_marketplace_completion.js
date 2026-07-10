async function up(client) {
  await client.query(`CREATE EXTENSION IF NOT EXISTS pgcrypto`);

  await client.query(`ALTER TABLE marketplace_sellers ADD COLUMN IF NOT EXISTS profile_image_public_id TEXT NOT NULL DEFAULT ''`);
  await client.query(`ALTER TABLE marketplace_sellers ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ`);
  await client.query(`ALTER TABLE marketplace_sellers ADD COLUMN IF NOT EXISTS deleted_by_admin_id UUID REFERENCES admins(id) ON DELETE SET NULL`);
  await client.query(`ALTER TABLE marketplace_sellers ADD COLUMN IF NOT EXISTS deletion_note TEXT NOT NULL DEFAULT ''`);

  await client.query(`ALTER TABLE marketplace_listings ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ`);
  await client.query(`ALTER TABLE marketplace_listings ADD COLUMN IF NOT EXISTS deleted_by_admin_id UUID REFERENCES admins(id) ON DELETE SET NULL`);
  await client.query(`ALTER TABLE marketplace_listings ADD COLUMN IF NOT EXISTS deletion_note TEXT NOT NULL DEFAULT ''`);

  await client.query(`
    CREATE TABLE IF NOT EXISTS marketplace_listing_payment_batches (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      seller_id UUID NOT NULL REFERENCES marketplace_sellers(id) ON DELETE RESTRICT,
      fee_plan_id UUID NOT NULL REFERENCES marketplace_listing_fee_plans(id) ON DELETE RESTRICT,
      transaction_reference TEXT NOT NULL UNIQUE,
      listing_count INTEGER NOT NULL CHECK (listing_count > 0),
      unit_price_etb NUMERIC(12,2) NOT NULL CHECK (unit_price_etb >= 0),
      total_amount_etb NUMERIC(12,2) NOT NULL CHECK (total_amount_etb >= 0),
      payment_status TEXT NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('pending', 'successful', 'failed', 'cancelled')),
      payment_provider TEXT NOT NULL DEFAULT 'chapa',
      checkout_url TEXT NOT NULL DEFAULT '',
      provider_status TEXT NOT NULL DEFAULT '',
      provider_response JSONB NOT NULL DEFAULT '{}'::jsonb,
      failure_reason TEXT NOT NULL DEFAULT '',
      verified_amount_etb NUMERIC(12,2),
      verified_currency TEXT NOT NULL DEFAULT '',
      verified_at TIMESTAMPTZ,
      processed_at TIMESTAMPTZ,
      publication_processed_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await client.query(`
    CREATE TABLE IF NOT EXISTS marketplace_listing_payment_batch_items (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      batch_id UUID NOT NULL REFERENCES marketplace_listing_payment_batches(id) ON DELETE CASCADE,
      listing_id UUID NOT NULL REFERENCES marketplace_listings(id) ON DELETE RESTRICT,
      amount_etb NUMERIC(12,2) NOT NULL CHECK (amount_etb >= 0),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE(batch_id, listing_id)
    )
  `);

  await client.query(`ALTER TABLE marketplace_listing_payments ADD COLUMN IF NOT EXISTS batch_id UUID REFERENCES marketplace_listing_payment_batches(id) ON DELETE SET NULL`);
  await client.query(`CREATE INDEX IF NOT EXISTS idx_marketplace_payment_batches_seller ON marketplace_listing_payment_batches(seller_id, created_at DESC)`);
  await client.query(`CREATE INDEX IF NOT EXISTS idx_marketplace_payment_batches_reference ON marketplace_listing_payment_batches(transaction_reference)`);
  await client.query(`CREATE INDEX IF NOT EXISTS idx_marketplace_payment_batch_items_listing ON marketplace_listing_payment_batch_items(listing_id)`);
  await client.query(`CREATE INDEX IF NOT EXISTS idx_marketplace_sellers_deleted_at ON marketplace_sellers(deleted_at)`);
  await client.query(`CREATE INDEX IF NOT EXISTS idx_marketplace_listings_deleted_at ON marketplace_listings(deleted_at)`);
}

module.exports = { name: "20260710_006_marketplace_completion", up };
