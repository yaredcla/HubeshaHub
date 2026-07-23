const { query } = require("../../config/db");

async function countSellerUsageToday(sellerId, feature) {
  const { rows } = await query(
    `SELECT COUNT(*)::int AS count
     FROM marketplace_ai_logs
     WHERE seller_id = $1
       AND feature = $2
       AND created_at >= date_trunc('day', NOW())`,
    [sellerId, feature]
  );
  return rows[0]?.count || 0;
}

async function createAiLog({ sellerId, listingId = null, feature, provider, model, inputSummary, outputSummary = "", status, errorMessage = "" }) {
  const { rows } = await query(
    `INSERT INTO marketplace_ai_logs
      (seller_id, listing_id, feature, provider, model, input_summary, output_summary, status, error_message)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
     RETURNING *`,
    [sellerId, listingId, feature, provider, model, inputSummary, outputSummary, status, errorMessage]
  );
  return rows[0];
}

module.exports = { countSellerUsageToday, createAiLog };
