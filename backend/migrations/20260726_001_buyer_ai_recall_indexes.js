async function up(client) {
  await client.query(`
    CREATE INDEX IF NOT EXISTS idx_products_public_search_text
    ON products
    USING GIN (to_tsvector('simple', coalesce(name, '') || ' ' || coalesce(description, '')))
    WHERE is_visible = TRUE
  `);

  await client.query(`
    CREATE INDEX IF NOT EXISTS idx_products_public_category_visible
    ON products (category_id, is_visible, created_at DESC)
  `);

  await client.query(`
    CREATE INDEX IF NOT EXISTS idx_marketplace_listings_public_search_text
    ON marketplace_listings
    USING GIN (to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(description, '') || ' ' || coalesce(brand, '') || ' ' || coalesce(condition, '')))
    WHERE status = 'published' AND deleted_at IS NULL
  `);

  await client.query(`
    CREATE INDEX IF NOT EXISTS idx_marketplace_listings_public_eligibility
    ON marketplace_listings (status, category_id, published_at DESC, created_at DESC)
    WHERE deleted_at IS NULL
  `);
}

module.exports = { name: "20260726_001_buyer_ai_recall_indexes", up };
