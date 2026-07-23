const { query } = require("../../config/db");

const categorySelect = `
  c.id, c.name, c.slug, c.description, c.image_url, c.icon_url, c.banner_url,
  c.parent_category_id, parent.name AS parent_category_name, parent.slug AS parent_category_slug,
  c.allow_seller_listings, c.is_active, c.is_featured, c.display_order, c.sort_order,
  c.seo_title, c.seo_description, c.deleted_at
`;

function parseJson(value, fallback) {
  if (Array.isArray(value)) return value;
  if (!value) return fallback;
  if (typeof value === "object") return value;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function withChildren(rows) {
  const byId = new Map(rows.map((row) => [row.id, { ...row, children: [] }]));
  const topLevel = [];
  for (const row of byId.values()) {
    if (row.parent_category_id && byId.has(row.parent_category_id)) byId.get(row.parent_category_id).children.push(row);
    else topLevel.push(row);
  }
  return topLevel;
}

async function getCategoryById(id) {
  const { rows } = await query(
    `SELECT ${categorySelect}
     FROM categories c
     LEFT JOIN categories parent ON parent.id = c.parent_category_id
     WHERE c.id = $1`,
    [id]
  );
  return rows[0];
}

async function listPublicMarketplaceCategories() {
  const { rows } = await query(`
    SELECT ${categorySelect},
      COUNT(DISTINCT CASE WHEN s.id IS NOT NULL THEN l.id END)::int AS direct_listing_count,
      COUNT(DISTINCT CASE WHEN child_s.id IS NOT NULL THEN child_l.id END)::int AS child_listing_count,
      (
        COUNT(DISTINCT CASE WHEN s.id IS NOT NULL THEN l.id END)
        + COUNT(DISTINCT CASE WHEN child_s.id IS NOT NULL THEN child_l.id END)
      )::int AS listing_count
    FROM categories c
    LEFT JOIN categories parent ON parent.id = c.parent_category_id
    LEFT JOIN categories child
      ON child.parent_category_id = c.id
      AND child.is_active = TRUE
      AND child.allow_seller_listings = TRUE
    LEFT JOIN marketplace_listings l
      ON l.category_id = c.id
      AND l.status = 'published'
      AND COALESCE(l.payment_status, '') = 'paid'
      AND l.deleted_at IS NULL
      AND (l.expires_at IS NULL OR l.expires_at > NOW())
    LEFT JOIN marketplace_sellers s
      ON s.id = l.seller_id
      AND s.deleted_at IS NULL
      AND s.seller_status = 'active'
    LEFT JOIN marketplace_listings child_l
      ON child_l.category_id = child.id
      AND child_l.status = 'published'
      AND COALESCE(child_l.payment_status, '') = 'paid'
      AND child_l.deleted_at IS NULL
      AND (child_l.expires_at IS NULL OR child_l.expires_at > NOW())
    LEFT JOIN marketplace_sellers child_s
      ON child_s.id = child_l.seller_id
      AND child_s.deleted_at IS NULL
      AND child_s.seller_status = 'active'
    WHERE c.is_active = TRUE
      AND c.allow_seller_listings = TRUE
      AND (c.deleted_at IS NULL)
    GROUP BY c.id, parent.id
    ORDER BY c.display_order, c.sort_order, c.name
  `);
  return withChildren(rows);
}

async function listSellerCategories() {
  return listPublicMarketplaceCategories();
}

function normalizeCategoryName(name) {
  return String(name || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ");
}

async function findEnabledMarketplaceCategory(id) {
  const { rows } = await query(
    `SELECT * FROM categories WHERE id = $1 AND is_active = TRUE AND allow_seller_listings = TRUE AND deleted_at IS NULL`,
    [id]
  );
  return rows[0];
}

async function categoryHasChildren(id) {
  const { rows } = await query("SELECT COUNT(*)::int AS count FROM categories WHERE parent_category_id = $1 AND deleted_at IS NULL", [id]);
  return Number(rows[0]?.count || 0) > 0;
}

async function assertValidParent(categoryId, parentCategoryId) {
  if (!parentCategoryId) return null;
  if (categoryId && categoryId === parentCategoryId) {
    const error = new Error("A category cannot be its own parent.");
    error.status = 400;
    throw error;
  }
  const parent = await getCategoryById(parentCategoryId);
  if (!parent || parent.deleted_at) {
    const error = new Error("Parent category was not found.");
    error.status = 400;
    throw error;
  }
  if (parent.parent_category_id) {
    const error = new Error("Only top-level categories can be used as a parent.");
    error.status = 400;
    throw error;
  }
  if (categoryId && await categoryHasChildren(categoryId)) {
    const error = new Error("A category with subcategories cannot be moved under another category.");
    error.status = 400;
    throw error;
  }
  return parent;
}

async function listActiveAttributes(categoryId) {
  const { rows } = await query(
    `SELECT *
     FROM category_attributes
     WHERE category_id = $1 AND is_active = TRUE
     ORDER BY display_order, name`,
    [categoryId]
  );
  return rows.map((row) => ({ ...row, options: parseJson(row.options_json, []) }));
}

async function listAttributes(categoryId) {
  const { rows } = await query(
    `SELECT *
     FROM category_attributes
     WHERE category_id = $1
     ORDER BY display_order, name`,
    [categoryId]
  );
  return rows.map((row) => ({ ...row, options: parseJson(row.options_json, []) }));
}

async function createAttribute(categoryId, data) {
  const { rows } = await query(
    `INSERT INTO category_attributes (category_id, name, key, input_type, is_required, is_filterable, is_searchable, display_order, options_json, is_active)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10)
     RETURNING *`,
    [categoryId, data.name, data.key, data.input_type, data.is_required, data.is_filterable, data.is_searchable, data.display_order, JSON.stringify(data.options || []), data.is_active]
  );
  return rows[0];
}

async function updateAttribute(categoryId, id, data) {
  const { rows } = await query(
    `UPDATE category_attributes
     SET name = $1, key = $2, input_type = $3, is_required = $4, is_filterable = $5,
       is_searchable = $6, display_order = $7, options_json = $8::jsonb, is_active = $9, updated_at = NOW()
     WHERE id = $10 AND category_id = $11
     RETURNING *`,
    [data.name, data.key, data.input_type, data.is_required, data.is_filterable, data.is_searchable, data.display_order, JSON.stringify(data.options || []), data.is_active, id, categoryId]
  );
  return rows[0];
}

async function disableAttribute(categoryId, id) {
  const { rows } = await query(
    `UPDATE category_attributes SET is_active = FALSE, updated_at = NOW() WHERE id = $1 AND category_id = $2 RETURNING *`,
    [id, categoryId]
  );
  return rows[0];
}

async function getListingAttributeValues(listingId) {
  const { rows } = await query(
    `SELECT v.*, a.name, a.key, a.input_type, a.options_json
     FROM listing_attribute_values v
     JOIN category_attributes a ON a.id = v.category_attribute_id
     WHERE v.listing_id = $1
     ORDER BY a.display_order, a.name`,
    [listingId]
  );
  return rows.map((row) => ({ ...row, options: parseJson(row.options_json, []) }));
}

async function saveListingAttributeValues(listingId, values = []) {
  const saved = [];
  for (const item of values) {
    const { rows } = await query(
      `INSERT INTO listing_attribute_values (listing_id, category_attribute_id, value_text, value_number, value_boolean, value_json, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, NOW())
       ON CONFLICT (listing_id, category_attribute_id)
       DO UPDATE SET value_text = EXCLUDED.value_text,
         value_number = EXCLUDED.value_number,
         value_boolean = EXCLUDED.value_boolean,
         value_json = EXCLUDED.value_json,
         updated_at = NOW()
       RETURNING *`,
      [listingId, item.category_attribute_id, item.value_text ?? null, item.value_number ?? null, item.value_boolean ?? null, item.value_json === undefined ? null : JSON.stringify(item.value_json)]
    );
    saved.push(rows[0]);
  }
  return saved;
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
  getCategoryById,
  assertValidParent,
  findEnabledMarketplaceCategory,
  listActiveAttributes,
  listAttributes,
  createAttribute,
  updateAttribute,
  disableAttribute,
  getListingAttributeValues,
  saveListingAttributeValues,
  listSellerCategoryRequests,
  createCategoryRequest,
  decideCategoryRequest,
  deleteCategoryRequest,
  enableCategoryForMarketplace
};
