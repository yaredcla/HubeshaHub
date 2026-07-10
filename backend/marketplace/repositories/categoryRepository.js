const { query } = require("../../config/db");

async function listPublicMarketplaceCategories() {
  const { rows } = await query(`
    SELECT c.id, c.name, c.slug, c.description, c.image_url,
      c.allow_seller_listings, c.is_active, c.sort_order,
      COUNT(l.id)::int AS listing_count
    FROM categories c
    LEFT JOIN marketplace_listings l
      ON l.category_id = c.id
      AND l.status = 'published'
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
  const duplicate = await query(
    `SELECT id FROM marketplace_category_requests
     WHERE seller_id = $1 AND status = 'pending' AND LOWER(requested_name) = LOWER($2)
     LIMIT 1`,
    [sellerId, data.requested_name]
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
  enableCategoryForMarketplace
};
