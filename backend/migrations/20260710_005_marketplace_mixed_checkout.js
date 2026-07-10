module.exports = {
  name: "20260710_005_marketplace_mixed_checkout",
  async up(client) {
    await client.query(`ALTER TABLE marketplace_orders ADD COLUMN IF NOT EXISTS client_submission_id TEXT NOT NULL DEFAULT ''`);
    await client.query(`ALTER TABLE marketplace_orders ADD COLUMN IF NOT EXISTS order_group_id UUID`);
    await client.query(`ALTER TABLE marketplace_orders ADD COLUMN IF NOT EXISTS sold_by_snapshot TEXT NOT NULL DEFAULT ''`);
    await client.query(`ALTER TABLE marketplace_orders ADD COLUMN IF NOT EXISTS seller_phone_snapshot TEXT NOT NULL DEFAULT ''`);
    await client.query(`ALTER TABLE marketplace_orders ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ`);
    await client.query(`ALTER TABLE marketplace_orders ADD COLUMN IF NOT EXISTS deleted_by_admin_id UUID REFERENCES admins(id) ON DELETE SET NULL`);
    await client.query(`ALTER TABLE marketplace_order_items ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'marketplace'`);

    await client.query(`
      CREATE TABLE IF NOT EXISTS marketplace_checkout_submissions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        client_submission_id TEXT NOT NULL UNIQUE,
        buyer_phone TEXT NOT NULL DEFAULT '',
        response JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS marketplace_order_status_history (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        order_id UUID NOT NULL REFERENCES marketplace_orders(id) ON DELETE CASCADE,
        actor_type TEXT NOT NULL CHECK (actor_type IN ('seller', 'admin', 'super_admin', 'system')),
        actor_id UUID,
        from_status TEXT NOT NULL DEFAULT '',
        to_status TEXT NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    await client.query(`CREATE INDEX IF NOT EXISTS idx_marketplace_orders_client_submission_id ON marketplace_orders(client_submission_id)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_marketplace_orders_order_group_id ON marketplace_orders(order_group_id)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_marketplace_orders_status ON marketplace_orders(status)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_marketplace_orders_deleted_at ON marketplace_orders(deleted_at)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_marketplace_checkout_submissions_phone ON marketplace_checkout_submissions(buyer_phone)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_marketplace_order_status_history_order_id ON marketplace_order_status_history(order_id)`);
  }
};
