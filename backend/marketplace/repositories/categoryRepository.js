const { query } = require("../../config/db");

async function listPublicMarketplaceCategories() {
  const { rows } = await query(`
    SELECT c.id, c.name, c.slug, c.description, c.image_url,
      c.allow_seller_listings, c.is_active, c.sort_order,
      COUNT(s.id)::int AS listing_count
    FROM categories c
    LEFT JOIN marketplace_listings l
      ON l.category_id = c.id
      AND l.status = 'published'
      AND l.deleted_at IS NULL
    LEFT JOIN marketplace_sellers s
      ON s.id = l.seller_id
      AND s.deleted_at IS NULL
      AND s.seller_status = 'active'
    WHERE c.is_active = TRUE
      AND c.allow_seller_listings = TRUE
    GROUP BY c.id
    ORDER BY c.sort_order, c.display_order, c.name
  `);
  return rows;
}

async function listSellerCategories() {
  return listPublicMarketplaceCategories();
}

function normalizeCategoryName(name) {
  return String(name || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ");
}

async function findEnabledMarketplaceCategory(id) {
  const { rows } = await query(
    `SELECT * FROM categories WHERE id = $1 AND is_active = TRUE AND allow_seller_listings = TRUE`,
    [id]
  );
  return rows[0];
}

async function listSellerCategoryRequests(sellerId) {
  const { rows } = await query(
    `SELECT r.*, c.name AS category_name
     FROM marketplace_category_requests r
     LEFT JOIN categories c ON c.id = r.category_id
     WHERE r.seller_id = $1
     ORDER BY r.created_at DESC`,
    [sellerId]
  );
  return rows;
}

async function createCategoryRequest(sellerId, data) {
  const normalized = normalizeCategoryName(data.requested_name);
  const duplicate = await query(
    `SELECT id FROM marketplace_category_requests
     WHERE seller_id = $1 AND status = 'pending'
       AND regexp_replace(lower(requested_name), '[^a-z0-9]+', ' ', 'g') = $2
     LIMIT 1`,
    [sellerId, normalized]
  );
  if (duplicate.rows[0]) {
    const error = new Error("You already have a pending request for this category.");
    error.status = 409;
    throw error;
  }
  const { rows } = await query(
    `INSERT INTO marketplace_category_requests (seller_id, requested_name, description)
     VALUES ($1, $2, $3)
     RETURNING *`,
    [sellerId, data.requested_name, data.description]
  );
  return rows[0];
}

async function deleteCategoryRequest(id) {
  const { rows } = await query("DELETE FROM marketplace_category_requests WHERE id = $1 RETURNING *", [id]);
  return rows[0];
}

async function decideCategoryRequest({ id, status, adminNote, adminId, categoryId }) {
  const { rows } = await query(
    `UPDATE marketplace_category_requests
     SET status = $1,
       admin_note = $2,
       reviewed_at = NOW(),
       reviewed_by_admin_id = $3,
       category_id = $4
     WHERE id = $5
     RETURNING *`,
    [status, adminNote || "", adminId, categoryId || null, id]
  );
  return rows[0];
}

async function enableCategoryForMarketplace(categoryId) {
  const { rows } = await query(
    `UPDATE categories
     SET allow_seller_listings = TRUE, is_active = TRUE, updated_at = NOW()
     WHERE id = $1
     RETURNING *`,
    [categoryId]
  );
  return rows[0];
}

module.exports = {
  listPublicMarketplaceCategories,
  listSellerCategories,
  findEnabledMarketplaceCategory,
  listSellerCategoryRequests,
  createCategoryRequest,
  decideCategoryRequest,
  deleteCategoryRequest,
  enableCategoryForMarketplace
};
