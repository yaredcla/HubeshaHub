require("dotenv").config();

const { backfillPublishedListings } = require("../marketplace/services/aiProductSearchService");
const { pool } = require("../config/db");

async function main() {
  const batchSize = Math.min(Math.max(Number(process.env.AI_SEARCH_BACKFILL_BATCH_SIZE || 10), 1), 50);
  const delayMs = Math.min(Math.max(Number(process.env.AI_SEARCH_BACKFILL_DELAY_MS || 500), 0), 10000);
  const force = process.argv.includes("--force");
  console.log(`Marketplace search embedding backfill started. batch_size=${batchSize} force=${force}`);
  const result = await backfillPublishedListings({ batchSize, delayMs, force });
  console.log(`Marketplace search embedding backfill finished. processed=${result.processed} updated=${result.updated} failed=${result.failed}`);
}

main()
  .catch((error) => {
    console.error(`Marketplace search embedding backfill failed: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
