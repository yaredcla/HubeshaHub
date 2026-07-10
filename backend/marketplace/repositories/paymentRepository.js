const { pool, query } = require("../../config/db");

async function listActiveFeePlans() {
  const { rows } = await query("SELECT * FROM marketplace_listing_fee_plans WHERE is_active = TRUE ORDER BY price_etb, duration_days");
  return rows;
}

async function listFeePlansWithUsage() {
  const { rows } = await query(`
    SELECT p.*, COUNT(pay.id)::int AS usage_count
    FROM marketplace_listing_fee_plans p
    LEFT JOIN marketplace_listing_payments pay ON pay.fee_plan_id = p.id
    GROUP BY p.id
    ORDER BY p.created_at DESC
  `);
  return rows;
}

async function getFeePlan(id, activeOnly = false) {
  const { rows } = await query(`SELECT * FROM marketplace_listing_fee_plans WHERE id = $1 ${activeOnly ? "AND is_active = TRUE" : ""}`, [id]);
  return rows[0];
}

async function createFeePlan(data) {
  const { rows } = await query(
    `INSERT INTO marketplace_listing_fee_plans (name, description, price_etb, duration_days, listing_limit, is_featured_plan, is_active)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
    [data.name, data.description, data.price_etb, data.duration_days, data.listing_limit, data.is_featured_plan, data.is_active]
  );
  return rows[0];
}

async function updateFeePlan(id, data) {
  const { rows } = await query(
    `UPDATE marketplace_listing_fee_plans
     SET name = $1, description = $2, price_etb = $3, duration_days = $4, listing_limit = $5, is_featured_plan = $6, is_active = $7, updated_at = NOW()
     WHERE id = $8 RETURNING *`,
    [data.name, data.description, data.price_etb, data.duration_days, data.listing_limit, data.is_featured_plan, data.is_active, id]
  );
  return rows[0];
}

async function deleteOrDeactivateFeePlan(id) {
  const usage = await query("SELECT COUNT(*)::int AS count FROM marketplace_listing_payments WHERE fee_plan_id = $1", [id]);
  if (usage.rows[0].count > 0) {
    const { rows } = await query("UPDATE marketplace_listing_fee_plans SET is_active = FALSE, updated_at = NOW() WHERE id = $1 RETURNING *", [id]);
    return { action: "deactivated", plan: rows[0] };
  }
  const { rowCount } = await query("DELETE FROM marketplace_listing_fee_plans WHERE id = $1", [id]);
  return { action: rowCount ? "deleted" : "missing" };
}

async function findPaymentByReference(reference) {
  const { rows } = await query(
    `SELECT pay.*, l.title AS listing_title, l.status AS listing_status, p.name AS fee_plan_name, p.duration_days, p.is_featured_plan
     FROM marketplace_listing_payments pay
     JOIN marketplace_listings l ON l.id = pay.listing_id
     JOIN marketplace_listing_fee_plans p ON p.id = pay.fee_plan_id
     WHERE pay.transaction_reference = $1`,
    [reference]
  );
  return rows[0];
}

async function listSellerPayments({ sellerId, status = "", page, limit, offset }) {
  const params = [sellerId, status, limit, offset];
  const where = `pay.seller_id = $1 AND ($2 = '' OR pay.payment_status = $2)`;
  const [items, count] = await Promise.all([
    query(
      `SELECT pay.transaction_reference, pay.amount_etb, pay.payment_status, pay.created_at, pay.verified_at,
        l.title AS listing_title, p.name AS fee_plan_name
       FROM marketplace_listing_payments pay
       JOIN marketplace_listings l ON l.id = pay.listing_id
       JOIN marketplace_listing_fee_plans p ON p.id = pay.fee_plan_id
       WHERE ${where}
       ORDER BY pay.created_at DESC
       LIMIT $3 OFFSET $4`,
      params
    ),
    query(`SELECT COUNT(*)::int AS total FROM marketplace_listing_payments pay WHERE ${where}`, params.slice(0, 2))
  ]);
  return { items: items.rows, page, limit, total: count.rows[0].total, totalPages: Math.ceil(count.rows[0].total / limit) };
}

async function listAdminPayments(filters = {}) {
  const status = String(filters.status || "").trim();
  const search = `%${String(filters.search || "").trim()}%`;
  const { rows } = await query(
    `SELECT pay.*, l.title AS listing_title, p.name AS fee_plan_name,
      COALESCE(NULLIF(s.business_name, ''), NULLIF(s.full_name, ''), s.email) AS seller_name, s.email AS seller_email
     FROM marketplace_listing_payments pay
     JOIN marketplace_listings l ON l.id = pay.listing_id
     JOIN marketplace_listing_fee_plans p ON p.id = pay.fee_plan_id
     JOIN marketplace_sellers s ON s.id = pay.seller_id
     WHERE ($1 = '' OR pay.payment_status = $1)
       AND ($2 = '%%' OR pay.transaction_reference ILIKE $2 OR l.title ILIKE $2 OR p.name ILIKE $2 OR s.email ILIKE $2 OR s.business_name ILIKE $2)
     ORDER BY pay.created_at DESC LIMIT 200`,
    [status, search]
  );
  return rows;
}

async function getAdminPayment(id) {
  const { rows } = await query(
    `SELECT pay.*, l.title AS listing_title, l.status AS listing_status, p.name AS fee_plan_name, p.duration_days, p.is_featured_plan,
      COALESCE(NULLIF(s.business_name, ''), NULLIF(s.full_name, ''), s.email) AS seller_name, s.email AS seller_email
     FROM marketplace_listing_payments pay
     JOIN marketplace_listings l ON l.id = pay.listing_id
     JOIN marketplace_listing_fee_plans p ON p.id = pay.fee_plan_id
     JOIN marketplace_sellers s ON s.id = pay.seller_id
     WHERE pay.id = $1`,
    [id]
  );
  return rows[0];
}

async function createPendingPayment({ sellerId, listingId, feePlanId, amountEtb, reference, paymentType = "initial" }) {
  const { rows } = await query(
    `INSERT INTO marketplace_listing_payments (seller_id, listing_id, fee_plan_id, amount_etb, payment_provider, transaction_reference, payment_status, payment_type)
     VALUES ($1, $2, $3, $4, 'chapa', $5, 'pending', $6) RETURNING *`,
    [sellerId, listingId, feePlanId, amountEtb, reference, paymentType]
  );
  return rows[0];
}

async function hasSuccessfulPaymentForListing(listingId) {
  const { rows } = await query(
    "SELECT 1 FROM marketplace_listing_payments WHERE listing_id = $1 AND payment_status = 'successful' LIMIT 1",
    [listingId]
  );
  return rows.length > 0;
}

async function updateCheckoutUrl(paymentId, checkoutUrl, providerResponse) {
  const { rows } = await query(
    `UPDATE marketplace_listing_payments SET chapa_checkout_url = $1, provider_response = $2, updated_at = NOW() WHERE id = $3 RETURNING *`,
    [checkoutUrl || "", providerResponse || {}, paymentId]
  );
  return rows[0];
}

async function processSuccessfulPayment(reference, verification) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const paymentRows = await client.query(
      `SELECT pay.*, p.duration_days, p.is_featured_plan, l.status AS listing_status
       FROM marketplace_listing_payments pay
       JOIN marketplace_listing_fee_plans p ON p.id = pay.fee_plan_id
       JOIN marketplace_listings l ON l.id = pay.listing_id
       WHERE pay.transaction_reference = $1
       FOR UPDATE OF pay`,
      [reference]
    );
    const payment = paymentRows.rows[0];
    if (!payment) throw Object.assign(new Error("Payment not found."), { status: 404 });
    const listingRows = await client.query("SELECT * FROM marketplace_listings WHERE id = $1 FOR UPDATE", [payment.listing_id]);
    const listing = listingRows.rows[0];

    if (payment.payment_status === "successful" && payment.publication_processed_at) {
      await client.query("COMMIT");
      return { payment, listing, alreadyProcessed: true };
    }

    if (!["approved_for_payment", "expired"].includes(listing.status)) {
      await client.query(
        `UPDATE marketplace_listing_payments SET payment_status = 'failed', provider_status = $1, provider_response = $2, failure_reason = $3, updated_at = NOW()
         WHERE id = $4`,
        [verification.providerStatus, verification.providerResponse, "Listing is not approved for payment.", payment.id]
      );
      await client.query("COMMIT");
      return { payment, listing, published: false, reason: "Listing is not approved for payment." };
    }

    const publishedAt = new Date();
    await client.query(
      `UPDATE marketplace_listing_payments
       SET payment_status = 'successful', verified_at = NOW(), processed_at = NOW(), publication_processed_at = NOW(),
         provider_status = $1, provider_response = $2, verified_amount_etb = $3, verified_currency = $4, updated_at = NOW()
       WHERE id = $5`,
      [verification.providerStatus, verification.providerResponse, verification.amount, verification.currency, payment.id]
    );
    const updatedListing = await client.query(
      `UPDATE marketplace_listings
       SET status = 'published', published_at = $1, expires_at = $1::timestamptz + ($2::int * INTERVAL '1 day'),
         is_featured = $3, featured_until = CASE WHEN $3 THEN $1::timestamptz + ($2::int * INTERVAL '1 day') ELSE featured_until END,
         payment_id = $4, last_paid_at = NOW(), updated_at = NOW()
       WHERE id = $5 RETURNING *`,
      [publishedAt, payment.duration_days, payment.is_featured_plan, payment.id, payment.listing_id]
    );
    await client.query("COMMIT");
    return { payment, listing: updatedListing.rows[0], published: true };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function markPaymentFailed(reference, verification, status = "failed") {
  const { rows } = await query(
    `UPDATE marketplace_listing_payments
     SET payment_status = CASE WHEN payment_status = 'successful' THEN payment_status ELSE $1 END,
       provider_status = $2, provider_response = $3, failure_reason = $4, updated_at = NOW()
     WHERE transaction_reference = $5 RETURNING *`,
    [status, verification.providerStatus || status, verification.providerResponse || {}, verification.failureReason || "", reference]
  );
  return rows[0];
}

async function recordWebhookEvent({ fingerprint, reference, signatureValid, payload }) {
  const { rows } = await query(
    `INSERT INTO marketplace_payment_webhook_events (provider, event_fingerprint, transaction_reference, signature_valid, payload)
     VALUES ('chapa', $1, $2, $3, $4)
     ON CONFLICT (provider, event_fingerprint) DO NOTHING
     RETURNING *`,
    [fingerprint, reference || "", signatureValid, payload || {}]
  );
  return rows[0] || null;
}

async function updateWebhookEvent(id, status, error = "") {
  if (!id) return;
  await query("UPDATE marketplace_payment_webhook_events SET processing_status = $1, processing_error = $2, processed_at = NOW() WHERE id = $3", [status, error, id]);
}

module.exports = {
  listActiveFeePlans,
  listFeePlansWithUsage,
  getFeePlan,
  createFeePlan,
  updateFeePlan,
  deleteOrDeactivateFeePlan,
  findPaymentByReference,
  listSellerPayments,
  listAdminPayments,
  getAdminPayment,
  createPendingPayment,
  hasSuccessfulPaymentForListing,
  updateCheckoutUrl,
  processSuccessfulPayment,
  markPaymentFailed,
  recordWebhookEvent,
  updateWebhookEvent
};
