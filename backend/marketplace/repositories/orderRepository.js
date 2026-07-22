const { query } = require("../../config/db");

const orderItemDetailsSelect = `
  SELECT
    i.id,
    i.order_id,
    i.listing_id,
    COALESCE(NULLIF(i.product_title_snapshot, ''), NULLIF(l.title, ''), 'Marketplace item') AS listing_title,
    COALESCE(NULLIF(i.listing_image_url_snapshot, ''), NULLIF(primary_image.image_url, ''), '') AS listing_image_url,
    i.variant_id,
    COALESCE(NULLIF(i.variant_label_snapshot, ''), NULLIF(v.label, ''), '') AS variant_label,
    i.quantity,
    i.unit_price_etb AS unit_price,
    i.subtotal_etb AS line_total,
    i.unit_price_etb,
    i.subtotal_etb,
    i.product_title_snapshot AS listing_title_snapshot,
    i.listing_image_url_snapshot,
    i.variant_label_snapshot,
    COALESCE(NULLIF(i.item_status, ''), o.status) AS status,
    i.source,
    i.created_at
  FROM marketplace_order_items i
  JOIN marketplace_orders o ON o.id = i.order_id
  LEFT JOIN marketplace_listings l ON l.id = i.listing_id
  LEFT JOIN marketplace_listing_variants v ON v.id = i.variant_id
  LEFT JOIN LATERAL (
    SELECT image_url
    FROM marketplace_listing_images image
    WHERE image.listing_id = i.listing_id
    ORDER BY image.sort_order, image.created_at
    LIMIT 1
  ) primary_image ON TRUE
`;

async function listSellerOrders({ sellerId, search = "", status = "", page, limit, offset }) {
  const params = [sellerId, `%${search}%`, status, limit, offset];
  const where = `o.seller_id = $1 AND o.deleted_at IS NULL AND ($2 = '%%' OR o.cart_code ILIKE $2 OR o.public_reference ILIKE $2 OR o.parent_public_reference ILIKE $2 OR o.buyer_name ILIKE $2 OR o.buyer_phone ILIKE $2) AND ($3 = '' OR o.status = $3)`;
  const [items, count] = await Promise.all([
    query(`SELECT o.*, COUNT(i.id)::int AS item_count FROM marketplace_orders o LEFT JOIN marketplace_order_items i ON i.order_id = o.id WHERE ${where} GROUP BY o.id ORDER BY o.created_at DESC LIMIT $4 OFFSET $5`, params),
    query(`SELECT COUNT(*)::int AS total FROM marketplace_orders o WHERE ${where}`, params.slice(0, 3))
  ]);
  return { items: items.rows, page, limit, total: count.rows[0].total, totalPages: Math.ceil(count.rows[0].total / limit) };
}

async function getSellerOrder(sellerId, orderId) {
  const [order, items, history] = await Promise.all([
    query("SELECT * FROM marketplace_orders WHERE id = $1 AND seller_id = $2 AND deleted_at IS NULL", [orderId, sellerId]),
    query(`${orderItemDetailsSelect} WHERE i.order_id = $1 AND o.seller_id = $2 ORDER BY i.created_at`, [orderId, sellerId]),
    query("SELECT * FROM marketplace_order_status_history WHERE order_id = $1 ORDER BY created_at", [orderId])
  ]);
  if (!order.rows[0]) return null;
  return { ...order.rows[0], items: items.rows, history: history.rows };
}

async function updateSellerOrderStatus({ sellerId, orderId, fromStatus, toStatus, actorId }) {
  const { rows } = await query(
    `UPDATE marketplace_orders SET status = $1, updated_at = NOW()
     WHERE id = $2 AND seller_id = $3 AND status = $4 AND deleted_at IS NULL
     RETURNING *`,
    [toStatus, orderId, sellerId, fromStatus]
  );
  if (!rows[0]) return null;
  await query(
    `INSERT INTO marketplace_order_status_history (order_id, actor_type, actor_id, from_status, to_status)
     VALUES ($1, 'seller', $2, $3, $4)`,
    [orderId, actorId, fromStatus, toStatus]
  );
  return rows[0];
}

async function listAdminOrders({ search = "", status = "", page, limit, offset } = {}) {
  const params = [status, `%${search}%`, limit, offset];
  const where = `o.deleted_at IS NULL
       AND ($1 = '' OR o.status = $1)
       AND ($2 = '%%' OR o.cart_code ILIKE $2 OR o.public_reference ILIKE $2 OR o.parent_public_reference ILIKE $2 OR o.buyer_name ILIKE $2 OR o.buyer_phone ILIKE $2 OR s.email ILIKE $2 OR s.business_name ILIKE $2)`;
  const [items, count] = await Promise.all([
    query(
    `SELECT o.*, COALESCE(NULLIF(s.business_name, ''), NULLIF(s.full_name, ''), s.email) AS seller_name, s.email AS seller_email,
      COUNT(i.id)::int AS item_count
     FROM marketplace_orders o
     JOIN marketplace_sellers s ON s.id = o.seller_id
     LEFT JOIN marketplace_order_items i ON i.order_id = o.id
     WHERE ${where}
     GROUP BY o.id, s.business_name, s.full_name, s.email
     ORDER BY o.created_at DESC LIMIT $3 OFFSET $4`,
      params
    ),
    query(
      `SELECT COUNT(*)::int AS total
       FROM marketplace_orders o
       JOIN marketplace_sellers s ON s.id = o.seller_id
       WHERE ${where}`,
      params.slice(0, 2)
    )
  ]);
  const total = count.rows[0]?.total || 0;
  return { items: items.rows, page, limit, total, totalPages: Math.ceil(total / limit) };
}

async function getAdminOrder(orderId) {
  const [order, items, history] = await Promise.all([
    query(
      `SELECT o.*, COALESCE(NULLIF(s.business_name, ''), NULLIF(s.full_name, ''), s.email) AS seller_name, s.email AS seller_email
       FROM marketplace_orders o JOIN marketplace_sellers s ON s.id = o.seller_id
       WHERE o.id = $1 AND o.deleted_at IS NULL`,
      [orderId]
    ),
    query(`${orderItemDetailsSelect} WHERE i.order_id = $1 ORDER BY i.created_at`, [orderId]),
    query("SELECT * FROM marketplace_order_status_history WHERE order_id = $1 ORDER BY created_at", [orderId])
  ]);
  if (!order.rows[0]) return null;
  return { ...order.rows[0], items: items.rows, history: history.rows };
}

async function softDeleteAdminOrder({ orderId, adminId }) {
  const { rows } = await query("UPDATE marketplace_orders SET deleted_at = NOW(), deleted_by_admin_id = $1 WHERE id = $2 AND deleted_at IS NULL RETURNING *", [adminId, orderId]);
  return rows[0];
}

module.exports = { listSellerOrders, getSellerOrder, updateSellerOrderStatus, listAdminOrders, getAdminOrder, softDeleteAdminOrder };
