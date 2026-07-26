const { query } = require("../../config/db");

const publicListingSelect = `
  SELECT l.*, COALESCE(l.published_at, l.created_at) AS posted_at, c.name AS category_name, c.slug AS category_slug,
    parent.id AS parent_category_id, parent.name AS parent_category_name, parent.slug AS parent_category_slug,
    COALESCE(NULLIF(s.business_name, ''), NULLIF(s.full_name, ''), s.email) AS seller_name,
    'marketplace' AS source,
    'independent_seller' AS seller_type,
    COALESCE(NULLIF(s.business_name, ''), NULLIF(s.full_name, ''), 'Independent seller') AS sold_by,
    COALESCE((
      SELECT json_agg(json_build_object(
        'id', image.id,
        'url', image.image_url,
        'cloudinary_public_id', image.cloudinary_public_id,
        'order', image.sort_order
      ) ORDER BY image.sort_order, image.created_at)
      FROM marketplace_listing_images image
      WHERE image.listing_id = l.id
    ), '[]') AS images,
    COALESCE((
      SELECT json_agg(json_build_object(
        'id', value.id,
        'category_attribute_id', attr.id,
        'name', attr.name,
        'key', attr.key,
        'input_type', attr.input_type,
        'value_text', value.value_text,
        'value_number', value.value_number,
        'value_boolean', value.value_boolean,
        'value_json', value.value_json
      ) ORDER BY attr.display_order, attr.name)
      FROM listing_attribute_values value
      JOIN category_attributes attr ON attr.id = value.category_attribute_id
      WHERE value.listing_id = l.id
    ), '[]') AS attributes,
    '[]'::json AS variants
  FROM marketplace_listings l
  JOIN marketplace_sellers s ON s.id = l.seller_id
  JOIN categories c ON c.id = l.category_id
  LEFT JOIN categories parent ON parent.id = c.parent_category_id
`;

async function listPublishedListings({ search, category, page, limit, offset }) {
  const params = [`%${search}%`, category, limit, offset];
  const where = `
    l.status = 'published'
    AND l.deleted_at IS NULL
    AND (l.expires_at IS NULL OR l.expires_at > NOW())
    AND s.deleted_at IS NULL
    AND s.seller_status = 'active'
    AND c.is_active = TRUE
    AND c.allow_seller_listings = TRUE
    AND ($1 = '%%' OR l.title ILIKE $1 OR l.description ILIKE $1 OR c.name ILIKE $1 OR s.business_name ILIKE $1)
    AND ($2 = '' OR c.slug = $2 OR c.id::text = $2 OR parent.slug = $2 OR parent.id::text = $2)
  `;

  const [items, count] = await Promise.all([
    query(
      `${publicListingSelect}
       WHERE ${where}
       GROUP BY l.id, c.name, c.slug, parent.id, parent.name, parent.slug, s.business_name, s.full_name, s.email
       ORDER BY l.is_featured DESC, l.published_at DESC NULLS LAST, l.created_at DESC
       LIMIT $3 OFFSET $4`,
      params
    ),
    query(
      `SELECT COUNT(*)::int AS total
       FROM marketplace_listings l
       JOIN marketplace_sellers s ON s.id = l.seller_id
       JOIN categories c ON c.id = l.category_id
       LEFT JOIN categories parent ON parent.id = c.parent_category_id
       WHERE ${where}`,
      params.slice(0, 2)
    )
  ]);

  return {
    items: items.rows,
    page,
    limit,
    total: count.rows[0].total,
    totalPages: Math.ceil(count.rows[0].total / limit)
  };
}

async function findPublishedListingBySlug(slug) {
  const { rows } = await query(
    `${publicListingSelect}
     WHERE (l.slug = $1 OR l.id::text = $1)
       AND l.status = 'published'
       AND l.deleted_at IS NULL
       AND (l.expires_at IS NULL OR l.expires_at > NOW())
       AND s.deleted_at IS NULL
       AND s.seller_status = 'active'
       AND c.is_active = TRUE
       AND c.allow_seller_listings = TRUE
     GROUP BY l.id, c.name, c.slug, parent.id, parent.name, parent.slug, s.business_name, s.full_name, s.email`,
    [slug]
  );
  return rows[0];
}

async function findPublishedListingsByIds(ids = []) {
  const safeIds = [...new Set((ids || []).map(String).filter(Boolean))].slice(0, 8);
  if (!safeIds.length) return [];
  const { rows } = await query(
    `${publicListingSelect}
     WHERE l.id::text = ANY($1::text[])
       AND l.status = 'published'
       AND l.deleted_at IS NULL
       AND (l.expires_at IS NULL OR l.expires_at > NOW())
       AND s.deleted_at IS NULL
       AND s.seller_status = 'active'
       AND c.is_active = TRUE
       AND c.allow_seller_listings = TRUE
     GROUP BY l.id, c.name, c.slug, parent.id, parent.name, parent.slug, s.business_name, s.full_name, s.email`,
    [safeIds]
  );
  const byId = new Map(rows.map((row) => [String(row.id), row]));
  return safeIds.map((id) => byId.get(id)).filter(Boolean);
}

async function listAdminSellers() {
  const { rows } = await query(`
    SELECT s.*,
      COUNT(l.id)::int AS listing_count
    FROM marketplace_sellers s
    LEFT JOIN marketplace_listings l ON l.seller_id = s.id
    GROUP BY s.id
    ORDER BY s.created_at DESC
  `);
  return rows;
}

async function listAdminListings(filters = {}) {
  const status = String(filters.status || "").trim();
  const search = `%${String(filters.search || "").trim()}%`;
  const { rows } = await query(`
    SELECT l.*, COALESCE(l.published_at, l.created_at) AS posted_at, c.name AS category_name,
      s.email AS seller_email,
      COALESCE(NULLIF(s.business_name, ''), NULLIF(s.full_name, ''), s.email) AS seller_name,
      (SELECT image_url FROM marketplace_listing_images image WHERE image.listing_id = l.id ORDER BY sort_order, created_at LIMIT 1) AS main_image_url
    FROM marketplace_listings l
    JOIN marketplace_sellers s ON s.id = l.seller_id
    JOIN categories c ON c.id = l.category_id
    WHERE l.deleted_at IS NULL
      AND s.deleted_at IS NULL
      AND ($1 = '' OR l.status = $1)
      AND ($2 = '%%' OR l.title ILIKE $2 OR s.email ILIKE $2 OR s.business_name ILIKE $2 OR s.full_name ILIKE $2 OR c.name ILIKE $2)
    ORDER BY l.created_at DESC
    LIMIT 200
  `, [status, search]);
  return rows;
}

async function listSellerListings({ sellerId, search = "", status = "", page, limit, offset }) {
  const params = [sellerId, `%${search}%`, status, limit, offset];
  const where = `
    l.seller_id = $1
    AND l.deleted_at IS NULL
    AND ($2 = '%%' OR l.title ILIKE $2 OR c.name ILIKE $2 OR l.status ILIKE $2)
    AND ($3 = '' OR l.status = $3)
  `;
  const [items, count] = await Promise.all([
    query(
      `SELECT l.*, COALESCE(l.published_at, l.created_at) AS posted_at, c.name AS category_name, parent.name AS parent_category_name, parent.slug AS parent_category_slug,
        (SELECT image_url FROM marketplace_listing_images image WHERE image.listing_id = l.id ORDER BY sort_order, created_at LIMIT 1) AS main_image_url
       FROM marketplace_listings l
       JOIN categories c ON c.id = l.category_id
       LEFT JOIN categories parent ON parent.id = c.parent_category_id
       WHERE ${where}
       ORDER BY l.updated_at DESC
       LIMIT $4 OFFSET $5`,
      params
    ),
    query(
      `SELECT COUNT(*)::int AS total
       FROM marketplace_listings l
       JOIN categories c ON c.id = l.category_id
       LEFT JOIN categories parent ON parent.id = c.parent_category_id
       WHERE ${where}`,
      params.slice(0, 3)
    )
  ]);
  return { items: items.rows, page, limit, total: count.rows[0].total, totalPages: Math.ceil(count.rows[0].total / limit) };
}

async function getSellerListing(sellerId, listingId) {
  const { rows } = await query(
    `SELECT l.*, COALESCE(l.published_at, l.created_at) AS posted_at, c.name AS category_name, parent.id AS parent_category_id, parent.name AS parent_category_name, parent.slug AS parent_category_slug,
      COALESCE((SELECT json_agg(json_build_object('id', image.id, 'url', image.image_url, 'cloudinary_public_id', image.cloudinary_public_id, 'order', image.sort_order) ORDER BY image.sort_order, image.created_at)
        FROM marketplace_listing_images image WHERE image.listing_id = l.id), '[]') AS images,
      COALESCE((SELECT json_agg(json_build_object('id', value.id, 'category_attribute_id', attr.id, 'name', attr.name, 'key', attr.key, 'input_type', attr.input_type, 'value_text', value.value_text, 'value_number', value.value_number, 'value_boolean', value.value_boolean, 'value_json', value.value_json) ORDER BY attr.display_order, attr.name)
        FROM listing_attribute_values value JOIN category_attributes attr ON attr.id = value.category_attribute_id WHERE value.listing_id = l.id), '[]') AS attributes,
      '[]'::json AS variants
     FROM marketplace_listings l
     JOIN categories c ON c.id = l.category_id
     LEFT JOIN categories parent ON parent.id = c.parent_category_id
     WHERE l.id = $1 AND l.seller_id = $2 AND l.deleted_at IS NULL
     GROUP BY l.id, c.name, parent.id, parent.name, parent.slug`,
    [listingId, sellerId]
  );
  return rows[0];
}

async function slugExists(slug, excludeId = null) {
  const params = excludeId ? [slug, excludeId] : [slug];
  const sql = excludeId ? "SELECT 1 FROM marketplace_listings WHERE slug = $1 AND id <> $2 AND deleted_at IS NULL" : "SELECT 1 FROM marketplace_listings WHERE slug = $1 AND deleted_at IS NULL";
  const result = await query(sql, params);
  return result.rowCount > 0;
}

async function createSellerListing(sellerId, data, slug) {
  const { rows } = await query(
    `INSERT INTO marketplace_listings (seller_id, category_id, title, slug, description, condition, price_etb, stock_quantity, location, brand, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'draft')
     RETURNING *`,
    [sellerId, data.category_id, data.title, slug, data.description, data.condition, data.price_etb, data.stock_quantity, data.location, data.brand]
  );
  return rows[0];
}

async function updateSellerListing(sellerId, listingId, data, slug) {
  const { rows } = await query(
    `UPDATE marketplace_listings
     SET category_id = $1, title = $2, slug = $3, description = $4, condition = $5,
       price_etb = $6, stock_quantity = $7, location = $8, brand = $9, updated_at = NOW()
     WHERE id = $10 AND seller_id = $11 AND status IN ('draft', 'rejected') AND deleted_at IS NULL
     RETURNING *`,
    [data.category_id, data.title, slug, data.description, data.condition, data.price_etb, data.stock_quantity, data.location, data.brand, listingId, sellerId]
  );
  return rows[0];
}

async function deleteSellerListing(sellerId, listingId) {
  const listing = await getSellerListing(sellerId, listingId);
  if (!listing || !["draft", "rejected"].includes(listing.status) || listing.payment_status === "paid") return null;
  await query("DELETE FROM marketplace_listings WHERE id = $1 AND seller_id = $2 AND status IN ('draft', 'rejected') AND payment_status <> 'paid' AND deleted_at IS NULL", [listingId, sellerId]);
  return listing;
}

async function addListingImage({ listingId, imageUrl, publicId, sortOrder }) {
  const { rows } = await query(
    `INSERT INTO marketplace_listing_images (listing_id, image_url, cloudinary_public_id, sort_order)
     VALUES ($1, $2, $3, $4)
     RETURNING *`,
    [listingId, imageUrl, publicId, sortOrder]
  );
  return rows[0];
}

async function countListingImages(listingId) {
  const { rows } = await query("SELECT COUNT(*)::int AS count FROM marketplace_listing_images WHERE listing_id = $1", [listingId]);
  return rows[0].count;
}

async function findOwnedListingImage(sellerId, listingId, imageId) {
  const { rows } = await query(
    `SELECT image.*
     FROM marketplace_listing_images image
     JOIN marketplace_listings l ON l.id = image.listing_id
     WHERE image.id = $1 AND image.listing_id = $2 AND l.seller_id = $3 AND l.deleted_at IS NULL`,
    [imageId, listingId, sellerId]
  );
  return rows[0];
}

async function deleteListingImage(imageId) {
  await query("DELETE FROM marketplace_listing_images WHERE id = $1", [imageId]);
}

async function updateImageOrder(listingId, imageIds) {
  for (let index = 0; index < imageIds.length; index += 1) {
    await query("UPDATE marketplace_listing_images SET sort_order = $1 WHERE id = $2 AND listing_id = $3", [index + 1, imageIds[index], listingId]);
  }
}

async function createVariant(listingId, data) {
  const { rows } = await query(
    `INSERT INTO marketplace_listing_variants (listing_id, label, sku, price_adjustment_etb, stock_quantity, is_active)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING *`,
    [listingId, data.label, data.sku, data.price_adjustment_etb, data.stock_quantity, data.is_active]
  );
  return rows[0];
}

async function updateVariant(listingId, variantId, data) {
  const { rows } = await query(
    `UPDATE marketplace_listing_variants
     SET label = $1, sku = $2, price_adjustment_etb = $3, stock_quantity = $4, is_active = $5, updated_at = NOW()
     WHERE id = $6 AND listing_id = $7
     RETURNING *`,
    [data.label, data.sku, data.price_adjustment_etb, data.stock_quantity, data.is_active, variantId, listingId]
  );
  return rows[0];
}

async function deleteVariant(listingId, variantId) {
  const { rowCount } = await query("DELETE FROM marketplace_listing_variants WHERE id = $1 AND listing_id = $2", [variantId, listingId]);
  return rowCount > 0;
}

async function submitForReview(sellerId, listingId) {
  const { rows } = await query(
    `UPDATE marketplace_listings
     SET status = 'pending_review',
       submitted_for_review_at = NOW(),
       rejection_reason = '',
       updated_at = NOW()
     WHERE id = $1 AND seller_id = $2 AND status IN ('draft', 'rejected') AND deleted_at IS NULL
     RETURNING *`,
    [listingId, sellerId]
  );
  return rows[0];
}

async function getAdminListing(id) {
  const { rows } = await query(
    `SELECT l.*, c.name AS category_name, c.slug AS category_slug,
      parent.id AS parent_category_id, parent.name AS parent_category_name, parent.slug AS parent_category_slug,
      s.email AS seller_email, s.phone_number AS seller_phone, s.business_name,
      COALESCE(NULLIF(s.business_name, ''), NULLIF(s.full_name, ''), s.email) AS seller_name,
      COALESCE((SELECT json_agg(json_build_object('id', image.id, 'url', image.image_url, 'cloudinary_public_id', image.cloudinary_public_id, 'order', image.sort_order) ORDER BY image.sort_order, image.created_at)
        FROM marketplace_listing_images image WHERE image.listing_id = l.id), '[]') AS images,
      COALESCE((SELECT json_agg(json_build_object('id', value.id, 'category_attribute_id', attr.id, 'name', attr.name, 'key', attr.key, 'input_type', attr.input_type, 'value_text', value.value_text, 'value_number', value.value_number, 'value_boolean', value.value_boolean, 'value_json', value.value_json) ORDER BY attr.display_order, attr.name)
        FROM listing_attribute_values value JOIN category_attributes attr ON attr.id = value.category_attribute_id WHERE value.listing_id = l.id), '[]') AS attributes,
      '[]'::json AS variants
     FROM marketplace_listings l
     JOIN marketplace_sellers s ON s.id = l.seller_id
     JOIN categories c ON c.id = l.category_id
     LEFT JOIN categories parent ON parent.id = c.parent_category_id
     WHERE l.id = $1 AND l.deleted_at IS NULL
     GROUP BY l.id, c.name, c.slug, parent.id, parent.name, parent.slug, s.email, s.phone_number, s.business_name, s.full_name`,
    [id]
  );
  return rows[0];
}

async function updateListingModeration({ id, status, rejectionReason, adminId }) {
  const { rows } = await query(
    `UPDATE marketplace_listings
     SET status = $1,
       rejection_reason = $2,
       reviewed_at = NOW(),
       reviewed_by_admin_id = $3,
       updated_at = NOW()
     WHERE id = $4 AND status = 'pending_review'
     RETURNING *`,
    [status, rejectionReason || "", adminId, id]
  );
  return rows[0];
}

async function updateAdminListingStatus({ id, status, rejectionReason, adminId, pendingOnly = true }) {
  const { rows } = await query(
    `UPDATE marketplace_listings
     SET status = $1,
       rejection_reason = $2,
       reviewed_at = COALESCE(reviewed_at, NOW()),
       reviewed_by_admin_id = $3,
       updated_at = NOW()
     WHERE id = $4 AND deleted_at IS NULL ${pendingOnly ? "AND status = 'pending_review'" : ""}
     RETURNING *`,
    [status, rejectionReason || "", adminId, id]
  );
  return rows[0];
}

async function updateAdminListing({ id, data, slug }) {
  const { rows } = await query(
    `UPDATE marketplace_listings
     SET category_id = $1, title = $2, slug = $3, description = $4, condition = $5,
       price_etb = $6, stock_quantity = $7, location = $8, brand = $9, updated_at = NOW()
     WHERE id = $10 AND deleted_at IS NULL
     RETURNING *`,
    [data.category_id, data.title, slug, data.description, data.condition, data.price_etb, data.stock_quantity, data.location, data.brand, id]
  );
  return rows[0];
}

async function softDeleteAdminListing({ id, adminId, note }) {
  const { rows } = await query(
    `UPDATE marketplace_listings
     SET deleted_at = NOW(), deleted_by_admin_id = $1, deletion_note = $2, status = 'paused', updated_at = NOW()
     WHERE id = $3 AND deleted_at IS NULL
     RETURNING *`,
    [adminId, note || "Deleted by Super Admin", id]
  );
  return rows[0];
}

async function findListingImage(listingId, imageId) {
  const { rows } = await query("SELECT * FROM marketplace_listing_images WHERE id = $1 AND listing_id = $2", [imageId, listingId]);
  return rows[0];
}

async function listAdminCategoryRequests() {
  const { rows } = await query(`
    SELECT r.*, c.name AS category_name, COALESCE(NULLIF(s.business_name, ''), NULLIF(s.full_name, ''), s.email) AS seller_name
    FROM marketplace_category_requests r
    JOIN marketplace_sellers s ON s.id = r.seller_id
    LEFT JOIN categories c ON c.id = r.category_id
    ORDER BY r.created_at DESC
  `);
  return rows;
}

async function listFeePlans() {
  const { rows } = await query("SELECT * FROM marketplace_listing_fee_plans ORDER BY created_at DESC");
  return rows;
}

module.exports = {
  listPublishedListings,
  findPublishedListingBySlug,
  findPublishedListingsByIds,
  listAdminSellers,
  listAdminListings,
  listSellerListings,
  getSellerListing,
  slugExists,
  createSellerListing,
  updateSellerListing,
  deleteSellerListing,
  addListingImage,
  countListingImages,
  findOwnedListingImage,
  deleteListingImage,
  updateImageOrder,
  createVariant,
  updateVariant,
  deleteVariant,
  submitForReview,
  getAdminListing,
  updateListingModeration,
  updateAdminListingStatus,
  updateAdminListing,
  softDeleteAdminListing,
  findListingImage,
  listAdminCategoryRequests,
  listFeePlans
};
