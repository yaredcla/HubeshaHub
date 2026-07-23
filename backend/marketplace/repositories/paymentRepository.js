const { pool, query } = require("../../config/db");

async function listActiveFeePlans() {
  const { rows } = await query("SELECT * FROM marketplace_listing_fee_plans WHERE is_active = TRUE ORDER BY updated_at DESC, created_at DESC LIMIT 1");
  return rows;
}

async function getActiveFeePlan() {
  const { rows } = await query("SELECT * FROM marketplace_listing_fee_plans WHERE is_active = TRUE ORDER BY updated_at DESC, created_at DESC LIMIT 1");
  return rows[0];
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
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    if (data.is_active) await client.query("UPDATE marketplace_listing_fee_plans SET is_active = FALSE, updated_at = NOW() WHERE is_active = TRUE");
    const { rows } = await client.query(
      `INSERT INTO marketplace_listing_fee_plans (name, description, price_etb, duration_days, listing_limit, is_featured_plan, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [data.name, data.description, data.price_etb, data.duration_days, data.listing_limit, data.is_featured_plan, data.is_active]
    );
    await client.query("COMMIT");
    return rows[0];
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function updateFeePlan(id, data) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    if (data.is_active) await client.query("UPDATE marketplace_listing_fee_plans SET is_active = FALSE, updated_at = NOW() WHERE id <> $1 AND is_active = TRUE", [id]);
    const { rows } = await client.query(
      `UPDATE marketplace_listing_fee_plans
       SET name = $1, description = $2, price_etb = $3, duration_days = $4, listing_limit = $5, is_featured_plan = $6, is_active = $7, updated_at = NOW()
       WHERE id = $8 RETURNING *`,
      [data.name, data.description, data.price_etb, data.duration_days, data.listing_limit, data.is_featured_plan, data.is_active, id]
    );
    await client.query("COMMIT");
    return rows[0];
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function deleteOrDeactivateFeePlan(id) {
  const usage = await query(
    `SELECT
       (SELECT COUNT(*)::int FROM marketplace_listing_payments WHERE fee_plan_id = $1) +
       (SELECT COUNT(*)::int FROM marketplace_listing_payment_batches WHERE fee_plan_id = $1) AS count`,
    [id]
  );
  if (Number(usage.rows[0].count) > 0) {
    const { rows } = await query("UPDATE marketplace_listing_fee_plans SET is_active = FALSE, updated_at = NOW() WHERE id = $1 RETURNING *", [id]);
    return { action: "deactivated", plan: rows[0] };
  }
  const { rowCount } = await query("DELETE FROM marketplace_listing_fee_plans WHERE id = $1", [id]);
  return { action: rowCount ? "deleted" : "missing" };
}

async function createPendingBatchPayment({ sellerId, listingIds, feePlan, reference }) {
  const uniqueIds = [...new Set((listingIds || []).map(String).filter(Boolean))];
  if (!uniqueIds.length) throw Object.assign(new Error("Select at least one listing to pay for."), { status: 400 });

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const listingRows = await client.query(
      `SELECT l.*
       FROM marketplace_listings l
       WHERE l.id = ANY($1::uuid[])
       FOR UPDATE`,
      [uniqueIds]
    );
    if (listingRows.rows.length !== uniqueIds.length) {
      throw Object.assign(new Error("One or more selected listings were not found."), { status: 404 });
    }
    const invalidListing = listingRows.rows.find((listing) => {
      const deleted = "deleted_at" in listing && listing.deleted_at;
      return listing.seller_id !== sellerId || deleted || !["draft", "rejected", "ready_for_submission", "approved_for_payment", "expired"].includes(listing.status) || listing.payment_status === "paid";
    });
    if (invalidListing) {
      throw Object.assign(new Error("One or more listings are not eligible for payment."), { status: 409 });
    }

    const successfulRows = await client.query(
      `SELECT DISTINCT pay.listing_id
       FROM marketplace_listing_payments pay
       JOIN marketplace_listings l ON l.id = pay.listing_id
       WHERE pay.listing_id = ANY($1::uuid[]) AND pay.payment_status = 'successful' AND l.status <> 'expired'
       UNION
       SELECT DISTINCT item.listing_id
       FROM marketplace_listing_payment_batch_items item
       JOIN marketplace_listing_payment_batches batch ON batch.id = item.batch_id
       JOIN marketplace_listings l ON l.id = item.listing_id
       WHERE item.listing_id = ANY($1::uuid[])
         AND batch.payment_status = 'successful'
         AND l.status <> 'expired'`,
      [uniqueIds]
    );
    if (successfulRows.rows.length) {
      throw Object.assign(new Error("One or more listings already have a successful payment."), { status: 409 });
    }

    const amount = Number(feePlan.price_etb);
    const total = amount * uniqueIds.length;
    const batchRows = await client.query(
      `INSERT INTO marketplace_listing_payment_batches
        (seller_id, fee_plan_id, transaction_reference, listing_count, unit_price_etb, total_amount_etb)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [sellerId, feePlan.id, reference, uniqueIds.length, amount, total]
    );
    const batch = batchRows.rows[0];
    for (const listingId of uniqueIds) {
      await client.query(
        `INSERT INTO marketplace_listing_payment_batch_items (batch_id, listing_id, amount_etb)
         VALUES ($1, $2, $3)`,
        [batch.id, listingId, amount]
      );
    }
    await client.query(
      `UPDATE marketplace_listings
       SET payment_status = 'pending',
         payment_transaction_reference = $2,
         payment_fee_amount_etb = $3,
         payment_currency = 'ETB',
         updated_at = NOW()
       WHERE id = ANY($1::uuid[])
         AND payment_status <> 'paid'`,
      [uniqueIds, reference, amount]
    );
    await client.query("COMMIT");
    return { ...batch, listings: listingRows.rows };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function findReusablePendingBatch({ sellerId, listingIds }) {
  const uniqueIds = [...new Set((listingIds || []).map(String).filter(Boolean))].sort();
  if (!uniqueIds.length) return null;
  const { rows } = await query(
    `SELECT batch.*, array_agg(item.listing_id::text ORDER BY item.listing_id::text) AS listing_ids
     FROM marketplace_listing_payment_batches batch
     JOIN marketplace_listing_payment_batch_items item ON item.batch_id = batch.id
     WHERE batch.seller_id = $1
       AND batch.payment_status = 'pending'
       AND batch.checkout_url <> ''
     GROUP BY batch.id
     HAVING array_agg(item.listing_id::text ORDER BY item.listing_id::text) = $2::text[]
     ORDER BY batch.created_at DESC
     LIMIT 1`,
    [sellerId, uniqueIds]
  );
  return rows[0];
}

async function updateBatchCheckoutUrl(batchId, checkoutUrl, providerResponse) {
  const { rows } = await query(
    `UPDATE marketplace_listing_payment_batches
     SET checkout_url = $1, provider_response = $2, updated_at = NOW()
     WHERE id = $3 RETURNING *`,
    [checkoutUrl || "", providerResponse || {}, batchId]
  );
  return rows[0];
}

async function findBatchByReference(reference) {
  const { rows } = await query(
    `SELECT batch.*, p.name AS fee_plan_name, p.duration_days, p.is_featured_plan,
      COALESCE(json_agg(json_build_object('id', l.id, 'title', l.title, 'status', l.status) ORDER BY l.created_at) FILTER (WHERE l.id IS NOT NULL), '[]') AS listings
     FROM marketplace_listing_payment_batches batch
     JOIN marketplace_listing_fee_plans p ON p.id = batch.fee_plan_id
     LEFT JOIN marketplace_listing_payment_batch_items item ON item.batch_id = batch.id
     LEFT JOIN marketplace_listings l ON l.id = item.listing_id
     WHERE batch.transaction_reference = $1
     GROUP BY batch.id, p.id`,
    [reference]
  );
  return rows[0];
}

async function processSuccessfulBatchPayment(reference, verification) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const batchRows = await client.query(
      `SELECT batch.*, p.duration_days, p.is_featured_plan
       FROM marketplace_listing_payment_batches batch
       JOIN marketplace_listing_fee_plans p ON p.id = batch.fee_plan_id
       WHERE batch.transaction_reference = $1
       FOR UPDATE OF batch`,
      [reference]
    );
    const batch = batchRows.rows[0];
    if (!batch) throw Object.assign(new Error("Payment batch not found."), { status: 404 });
    if (batch.payment_status === "successful" && batch.publication_processed_at) {
      await client.query("COMMIT");
      return { batch, alreadyProcessed: true, publishedCount: batch.listing_count };
    }

    const listingRows = await client.query(
      `SELECT l.*
       FROM marketplace_listing_payment_batch_items item
       JOIN marketplace_listings l ON l.id = item.listing_id
       WHERE item.batch_id = $1
       FOR UPDATE OF l`,
      [batch.id]
    );
    const invalid = listingRows.rows.find((listing) => !["draft", "rejected", "ready_for_submission", "approved_for_payment", "expired"].includes(listing.status) || listing.deleted_at);
    if (invalid) {
      await client.query(
        `UPDATE marketplace_listing_payment_batches
         SET payment_status = 'failed', provider_status = $1, provider_response = $2,
           failure_reason = $3, updated_at = NOW()
         WHERE id = $4`,
        [verification.providerStatus, verification.providerResponse, "One or more listings are no longer approved for payment.", batch.id]
      );
      await client.query("COMMIT");
      return { batch, published: false, reason: "One or more listings are no longer approved for payment." };
    }

    await client.query(
      `UPDATE marketplace_listing_payment_batches
       SET payment_status = 'successful', verified_at = NOW(), processed_at = NOW(), publication_processed_at = NOW(),
         provider_status = $1, provider_response = $2, verified_amount_etb = $3, verified_currency = $4, updated_at = NOW()
       WHERE id = $5`,
      [verification.providerStatus, verification.providerResponse, verification.amount, verification.currency, batch.id]
    );
    await client.query(
      `UPDATE marketplace_listings l
       SET status = CASE WHEN l.status = 'approved_for_payment' THEN 'published' ELSE 'ready_for_submission' END,
         published_at = CASE WHEN l.status = 'approved_for_payment' THEN $1 ELSE l.published_at END,
         expires_at = CASE WHEN l.status = 'approved_for_payment' THEN $1::timestamptz + ($2::int * INTERVAL '1 day') ELSE l.expires_at END,
         is_featured = CASE WHEN l.status = 'approved_for_payment' THEN $3 ELSE l.is_featured END,
         featured_until = CASE WHEN l.status = 'approved_for_payment' AND $3 THEN $1::timestamptz + ($2::int * INTERVAL '1 day') ELSE featured_until END,
         payment_status = 'paid',
         payment_transaction_reference = $5,
         payment_fee_amount_etb = item.amount_etb,
         payment_currency = $6,
         payment_verified_at = NOW(),
         last_paid_at = NOW(),
         updated_at = NOW()
       FROM marketplace_listing_payment_batch_items item
       WHERE item.listing_id = l.id AND item.batch_id = $4`,
      [new Date(), batch.duration_days, batch.is_featured_plan, batch.id, reference, verification.currency]
    );
    await client.query("COMMIT");
    return { batch, published: true, publishedCount: listingRows.rows.length };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function markBatchFailed(reference, verification, status = "failed") {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query(
      `UPDATE marketplace_listing_payment_batches
       SET payment_status = CASE WHEN payment_status = 'successful' THEN payment_status ELSE $1 END,
         provider_status = $2, provider_response = $3, failure_reason = $4, updated_at = NOW()
       WHERE transaction_reference = $5 RETURNING *`,
      [status, verification.providerStatus || status, verification.providerResponse || {}, verification.failureReason || "", reference]
    );
    const batch = rows[0];
    if (batch && batch.payment_status !== "successful") {
      await client.query(
        `UPDATE marketplace_listings l
         SET payment_status = $1,
           payment_transaction_reference = $2,
           updated_at = NOW()
         FROM marketplace_listing_payment_batch_items item
         WHERE item.batch_id = $3
           AND item.listing_id = l.id
           AND l.payment_status <> 'paid'`,
        [status, reference, batch.id]
      );
    }
    await client.query("COMMIT");
    return batch;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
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
  const [items, count] = await Promise.all([
    query(
      `SELECT * FROM (
        SELECT pay.transaction_reference, pay.amount_etb, pay.payment_status, pay.created_at, pay.verified_at,
          l.title AS listing_title, p.name AS fee_plan_name, 1::int AS listing_count, 'single' AS payment_scope
        FROM marketplace_listing_payments pay
        JOIN marketplace_listings l ON l.id = pay.listing_id
        JOIN marketplace_listing_fee_plans p ON p.id = pay.fee_plan_id
        WHERE pay.seller_id = $1 AND ($2 = '' OR pay.payment_status = $2)
        UNION ALL
        SELECT batch.transaction_reference, batch.total_amount_etb AS amount_etb, batch.payment_status, batch.created_at, batch.verified_at,
          COALESCE(string_agg(l.title, ', ' ORDER BY l.created_at), 'Multiple listings') AS listing_title,
          p.name AS fee_plan_name, batch.listing_count, 'batch' AS payment_scope
        FROM marketplace_listing_payment_batches batch
        JOIN marketplace_listing_fee_plans p ON p.id = batch.fee_plan_id
        LEFT JOIN marketplace_listing_payment_batch_items item ON item.batch_id = batch.id
        LEFT JOIN marketplace_listings l ON l.id = item.listing_id
        WHERE batch.seller_id = $1 AND ($2 = '' OR batch.payment_status = $2)
        GROUP BY batch.id, p.name
       ) payments
       ORDER BY created_at DESC
       LIMIT $3 OFFSET $4`,
      params
    ),
    query(
      `SELECT
        (SELECT COUNT(*)::int FROM marketplace_listing_payments pay WHERE pay.seller_id = $1 AND ($2 = '' OR pay.payment_status = $2)) +
        (SELECT COUNT(*)::int FROM marketplace_listing_payment_batches batch WHERE batch.seller_id = $1 AND ($2 = '' OR batch.payment_status = $2)) AS total`,
      params.slice(0, 2)
    )
  ]);
  return { items: items.rows, page, limit, total: count.rows[0].total, totalPages: Math.ceil(count.rows[0].total / limit) };
}

async function listAdminPayments(filters = {}) {
  const status = String(filters.status || "").trim();
  const search = `%${String(filters.search || "").trim()}%`;
  const { rows } = await query(
    `SELECT * FROM (
      SELECT pay.id, pay.transaction_reference, pay.amount_etb, pay.payment_status, pay.created_at, pay.verified_at,
        l.title AS listing_title, p.name AS fee_plan_name,
        COALESCE(NULLIF(s.business_name, ''), NULLIF(s.full_name, ''), s.email) AS seller_name, s.email AS seller_email,
        1::int AS listing_count, 'single' AS payment_scope
      FROM marketplace_listing_payments pay
      JOIN marketplace_listings l ON l.id = pay.listing_id
      JOIN marketplace_listing_fee_plans p ON p.id = pay.fee_plan_id
      JOIN marketplace_sellers s ON s.id = pay.seller_id
      WHERE ($1 = '' OR pay.payment_status = $1)
        AND ($2 = '%%' OR pay.transaction_reference ILIKE $2 OR l.title ILIKE $2 OR p.name ILIKE $2 OR s.email ILIKE $2 OR s.business_name ILIKE $2)
      UNION ALL
      SELECT batch.id, batch.transaction_reference, batch.total_amount_etb AS amount_etb, batch.payment_status, batch.created_at, batch.verified_at,
        COALESCE(string_agg(l.title, ', ' ORDER BY l.created_at), 'Multiple listings') AS listing_title,
        p.name AS fee_plan_name,
        COALESCE(NULLIF(s.business_name, ''), NULLIF(s.full_name, ''), s.email) AS seller_name, s.email AS seller_email,
        batch.listing_count, 'batch' AS payment_scope
      FROM marketplace_listing_payment_batches batch
      JOIN marketplace_listing_fee_plans p ON p.id = batch.fee_plan_id
      JOIN marketplace_sellers s ON s.id = batch.seller_id
      LEFT JOIN marketplace_listing_payment_batch_items item ON item.batch_id = batch.id
      LEFT JOIN marketplace_listings l ON l.id = item.listing_id
      WHERE ($1 = '' OR batch.payment_status = $1)
        AND ($2 = '%%' OR batch.transaction_reference ILIKE $2 OR p.name ILIKE $2 OR s.email ILIKE $2 OR s.business_name ILIKE $2)
      GROUP BY batch.id, p.name, s.business_name, s.full_name, s.email
    ) payments
     ORDER BY created_at DESC LIMIT 200`,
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

async function getAdminBatchPayment(id) {
  const { rows } = await query(
    `SELECT batch.*, batch.total_amount_etb AS amount_etb, p.name AS fee_plan_name, p.duration_days, p.is_featured_plan,
      COALESCE(NULLIF(s.business_name, ''), NULLIF(s.full_name, ''), s.email) AS seller_name, s.email AS seller_email,
      COALESCE(json_agg(json_build_object('id', l.id, 'title', l.title, 'status', l.status) ORDER BY l.created_at) FILTER (WHERE l.id IS NOT NULL), '[]') AS listings
     FROM marketplace_listing_payment_batches batch
     JOIN marketplace_listing_fee_plans p ON p.id = batch.fee_plan_id
     JOIN marketplace_sellers s ON s.id = batch.seller_id
     LEFT JOIN marketplace_listing_payment_batch_items item ON item.batch_id = batch.id
     LEFT JOIN marketplace_listings l ON l.id = item.listing_id
     WHERE batch.id = $1
     GROUP BY batch.id, p.id, s.id`,
    [id]
  );
  return rows[0];
}

async function createPendingPayment({ sellerId, listingId, feePlanId, amountEtb, reference, paymentType = "initial" }) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query(
      `INSERT INTO marketplace_listing_payments (seller_id, listing_id, fee_plan_id, amount_etb, payment_provider, transaction_reference, payment_status, payment_type)
       VALUES ($1, $2, $3, $4, 'chapa', $5, 'pending', $6) RETURNING *`,
      [sellerId, listingId, feePlanId, amountEtb, reference, paymentType]
    );
    await client.query(
      `UPDATE marketplace_listings
       SET payment_status = 'pending',
         payment_transaction_reference = $2,
         payment_fee_amount_etb = $3,
         payment_currency = 'ETB',
         updated_at = NOW()
       WHERE id = $1 AND payment_status <> 'paid'`,
      [listingId, reference, amountEtb]
    );
    await client.query("COMMIT");
    return rows[0];
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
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

    if (!["draft", "rejected", "ready_for_submission", "approved_for_payment", "expired"].includes(listing.status)) {
      await client.query(
        `UPDATE marketplace_listing_payments SET payment_status = 'failed', provider_status = $1, provider_response = $2, failure_reason = $3, updated_at = NOW()
         WHERE id = $4`,
        [verification.providerStatus, verification.providerResponse, "Listing is not approved for payment.", payment.id]
      );
      await client.query("COMMIT");
      return { payment, listing, published: false, reason: "Listing is not approved for payment." };
    }

    await client.query(
      `UPDATE marketplace_listing_payments
       SET payment_status = 'successful', verified_at = NOW(), processed_at = NOW(), publication_processed_at = NOW(),
         provider_status = $1, provider_response = $2, verified_amount_etb = $3, verified_currency = $4, updated_at = NOW()
       WHERE id = $5`,
      [verification.providerStatus, verification.providerResponse, verification.amount, verification.currency, payment.id]
    );
    const updatedListing = await client.query(
      `UPDATE marketplace_listings
       SET status = CASE WHEN status = 'approved_for_payment' THEN 'published' ELSE 'ready_for_submission' END,
         published_at = CASE WHEN status = 'approved_for_payment' THEN $1 ELSE published_at END,
         expires_at = CASE WHEN status = 'approved_for_payment' THEN $1::timestamptz + ($2::int * INTERVAL '1 day') ELSE expires_at END,
         is_featured = CASE WHEN status = 'approved_for_payment' THEN $3 ELSE is_featured END,
         featured_until = CASE WHEN status = 'approved_for_payment' AND $3 THEN $1::timestamptz + ($2::int * INTERVAL '1 day') ELSE featured_until END,
         payment_id = $4,
         payment_status = 'paid',
         payment_transaction_reference = $6,
         payment_fee_amount_etb = pay.amount_etb,
         payment_currency = $7,
         payment_verified_at = NOW(),
         last_paid_at = NOW(), updated_at = NOW()
       FROM marketplace_listing_payments pay
       WHERE marketplace_listings.id = $5 AND pay.id = $4 RETURNING marketplace_listings.*`,
      [new Date(), payment.duration_days, payment.is_featured_plan, payment.id, payment.listing_id, reference, verification.currency]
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
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query(
      `UPDATE marketplace_listing_payments
       SET payment_status = CASE WHEN payment_status = 'successful' THEN payment_status ELSE $1 END,
         provider_status = $2, provider_response = $3, failure_reason = $4, updated_at = NOW()
       WHERE transaction_reference = $5 RETURNING *`,
      [status, verification.providerStatus || status, verification.providerResponse || {}, verification.failureReason || "", reference]
    );
    const payment = rows[0];
    if (payment && payment.payment_status !== "successful") {
      await client.query(
        `UPDATE marketplace_listings
         SET payment_status = $1,
           payment_transaction_reference = $2,
           updated_at = NOW()
         WHERE id = $3 AND payment_status <> 'paid'`,
        [status, reference, payment.listing_id]
      );
    }
    await client.query("COMMIT");
    return payment;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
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
  getActiveFeePlan,
  listFeePlansWithUsage,
  getFeePlan,
  createFeePlan,
  updateFeePlan,
  deleteOrDeactivateFeePlan,
  createPendingBatchPayment,
  findReusablePendingBatch,
  updateBatchCheckoutUrl,
  findBatchByReference,
  processSuccessfulBatchPayment,
  markBatchFailed,
  findPaymentByReference,
  listSellerPayments,
  listAdminPayments,
  getAdminPayment,
  getAdminBatchPayment,
  createPendingPayment,
  hasSuccessfulPaymentForListing,
  updateCheckoutUrl,
  processSuccessfulPayment,
  markPaymentFailed,
  recordWebhookEvent,
  updateWebhookEvent
};
