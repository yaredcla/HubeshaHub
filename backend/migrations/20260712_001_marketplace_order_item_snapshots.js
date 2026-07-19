module.exports = {
  name: "20260712_001_marketplace_order_item_snapshots",
  async up(client) {
    await client.query(`ALTER TABLE marketplace_order_items ADD COLUMN IF NOT EXISTS listing_image_url_snapshot TEXT NOT NULL DEFAULT ''`);
    await client.query(`ALTER TABLE marketplace_order_items ADD COLUMN IF NOT EXISTS item_status TEXT NOT NULL DEFAULT 'pending'`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_marketplace_order_items_item_status ON marketplace_order_items(item_status)`);
  }
};
