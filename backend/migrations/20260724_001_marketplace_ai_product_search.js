async function up(client) {
  let vectorAvailable = true;
  await client.query("SAVEPOINT marketplace_ai_vector_extension");
  try {
    await client.query("CREATE EXTENSION IF NOT EXISTS vector");
    await client.query("RELEASE SAVEPOINT marketplace_ai_vector_extension");
  } catch (error) {
    await client.query("ROLLBACK TO SAVEPOINT marketplace_ai_vector_extension");
    await client.query("RELEASE SAVEPOINT marketplace_ai_vector_extension");
    vectorAvailable = false;
    console.warn(`pgvector extension unavailable; AI product search will use keyword fallback until enabled: ${error.message}`);
  }

  await client.query(`ALTER TABLE marketplace_listings ADD COLUMN IF NOT EXISTS search_embedding_updated_at TIMESTAMPTZ`);
  await client.query(`ALTER TABLE marketplace_listings ADD COLUMN IF NOT EXISTS search_embedding_model TEXT NOT NULL DEFAULT ''`);
  await client.query(`ALTER TABLE marketplace_listings ADD COLUMN IF NOT EXISTS search_document_hash TEXT NOT NULL DEFAULT ''`);

  if (!vectorAvailable) return;

  await client.query("SAVEPOINT marketplace_ai_vector_column");
  try {
    await client.query(`ALTER TABLE marketplace_listings ADD COLUMN IF NOT EXISTS search_embedding vector(768)`);
    await client.query("RELEASE SAVEPOINT marketplace_ai_vector_column");
  } catch (error) {
    await client.query("ROLLBACK TO SAVEPOINT marketplace_ai_vector_column");
    await client.query("RELEASE SAVEPOINT marketplace_ai_vector_column");
    console.warn(`Could not add marketplace listing search_embedding vector column; AI product search will use keyword fallback: ${error.message}`);
    return;
  }

  await client.query("SAVEPOINT marketplace_ai_vector_index");
  try {
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_marketplace_listings_search_embedding_hnsw
      ON marketplace_listings
      USING hnsw (search_embedding vector_cosine_ops)
      WHERE search_embedding IS NOT NULL
    `);
    await client.query("RELEASE SAVEPOINT marketplace_ai_vector_index");
  } catch (error) {
    await client.query("ROLLBACK TO SAVEPOINT marketplace_ai_vector_index");
    await client.query("RELEASE SAVEPOINT marketplace_ai_vector_index");
    console.warn(`Could not create HNSW index for marketplace listing embeddings; AI product search can still work without the index: ${error.message}`);
  }
}

module.exports = { name: "20260724_001_marketplace_ai_product_search", up };
