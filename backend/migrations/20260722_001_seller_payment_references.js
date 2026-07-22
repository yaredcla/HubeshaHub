async function up(client) {
  await client.query(`ALTER TABLE marketplace_sellers ADD COLUMN IF NOT EXISTS telegram_number TEXT NOT NULL DEFAULT ''`);
  await client.query(`
    UPDATE marketplace_sellers
    SET telegram_number = whatsapp_number
    WHERE telegram_number = ''
      AND COALESCE(whatsapp_number, '') <> ''
  `);

  await client.query(`ALTER TABLE marketplace_listings ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'unpaid'`);
  await client.query(`ALTER TABLE marketplace_listings ADD COLUMN IF NOT EXISTS payment_transaction_reference TEXT NOT NULL DEFAULT ''`);
  await client.query(`ALTER TABLE marketplace_listings ADD COLUMN IF NOT EXISTS payment_fee_amount_etb NUMERIC(12,2)`);
  await client.query(`ALTER TABLE marketplace_listings ADD COLUMN IF NOT EXISTS payment_currency TEXT NOT NULL DEFAULT 'ETB'`);
  await client.query(`ALTER TABLE marketplace_listings ADD COLUMN IF NOT EXISTS payment_verified_at TIMESTAMPTZ`);
  await client.query(`ALTER TABLE marketplace_listings ADD COLUMN IF NOT EXISTS public_reference TEXT NOT NULL DEFAULT ''`);

  await client.query(`ALTER TABLE carts ADD COLUMN IF NOT EXISTS public_reference TEXT NOT NULL DEFAULT ''`);
  await client.query(`ALTER TABLE marketplace_orders ADD COLUMN IF NOT EXISTS public_reference TEXT NOT NULL DEFAULT ''`);
  await client.query(`ALTER TABLE marketplace_orders ADD COLUMN IF NOT EXISTS parent_public_reference TEXT NOT NULL DEFAULT ''`);

  await client.query(`
    UPDATE marketplace_listings l
    SET payment_status = 'paid',
      payment_transaction_reference = COALESCE(NULLIF(pay.transaction_reference, ''), l.payment_transaction_reference),
      payment_fee_amount_etb = COALESCE(pay.amount_etb, l.payment_fee_amount_etb),
      payment_currency = COALESCE(NULLIF(pay.verified_currency, ''), 'ETB'),
      payment_verified_at = COALESCE(pay.verified_at, pay.processed_at, l.last_paid_at)
    FROM marketplace_listing_payments pay
    WHERE pay.id = l.payment_id
      AND pay.payment_status = 'successful'
      AND l.payment_status <> 'paid'
  `);

  await client.query(`
    UPDATE marketplace_listings l
    SET payment_status = 'paid',
      payment_transaction_reference = batch.transaction_reference,
      payment_fee_amount_etb = item.amount_etb,
      payment_currency = COALESCE(NULLIF(batch.verified_currency, ''), 'ETB'),
      payment_verified_at = COALESCE(batch.verified_at, batch.processed_at, l.last_paid_at)
    FROM marketplace_listing_payment_batch_items item
    JOIN marketplace_listing_payment_batches batch ON batch.id = item.batch_id
    WHERE item.listing_id = l.id
      AND batch.payment_status = 'successful'
      AND l.payment_status <> 'paid'
  `);

  await client.query(`UPDATE carts SET public_reference = cart_code WHERE public_reference = ''`);
  await client.query(`UPDATE marketplace_orders SET public_reference = cart_code WHERE public_reference = ''`);
  await client.query(`UPDATE marketplace_orders SET parent_public_reference = public_reference WHERE parent_public_reference = ''`);

  await client.query(`CREATE UNIQUE INDEX IF NOT EXISTS idx_carts_public_reference_unique ON carts(LOWER(public_reference)) WHERE public_reference <> ''`);
  await client.query(`CREATE UNIQUE INDEX IF NOT EXISTS idx_marketplace_orders_public_reference_unique ON marketplace_orders(LOWER(public_reference)) WHERE public_reference <> ''`);
  await client.query(`CREATE INDEX IF NOT EXISTS idx_marketplace_orders_parent_public_reference ON marketplace_orders(parent_public_reference)`);
  await client.query(`CREATE INDEX IF NOT EXISTS idx_marketplace_listings_payment_status ON marketplace_listings(payment_status)`);
  await client.query(`CREATE UNIQUE INDEX IF NOT EXISTS idx_marketplace_listings_paid_once ON marketplace_listings(id) WHERE payment_status = 'paid'`);
  await client.query(`CREATE UNIQUE INDEX IF NOT EXISTS idx_marketplace_listing_payments_success_once ON marketplace_listing_payments(listing_id) WHERE payment_status = 'successful'`);
}

module.exports = { name: "20260722_001_seller_payment_references", up };
