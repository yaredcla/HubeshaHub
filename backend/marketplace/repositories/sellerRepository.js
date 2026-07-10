const { query } = require("../../config/db");

const publicSellerFields = `
  id, google_sub, email, full_name, profile_image_url, phone_number, whatsapp_number,
  business_name, business_description, location, seller_status, onboarding_complete,
  terms_accepted_at, onboarding_completed_at, status_admin_note, status_changed_at,
  status_changed_by_admin_id, created_at, updated_at, last_login_at
`;
const adminSellerFields = `
  s.id, s.google_sub, s.email, s.full_name, s.profile_image_url, s.phone_number, s.whatsapp_number,
  s.business_name, s.business_description, s.location, s.seller_status, s.onboarding_complete,
  s.terms_accepted_at, s.onboarding_completed_at, s.status_admin_note, s.status_changed_at,
  s.status_changed_by_admin_id, s.created_at, s.updated_at, s.last_login_at
`;

async function findSellerById(id) {
  const { rows } = await query(`SELECT ${publicSellerFields} FROM marketplace_sellers WHERE id = $1`, [id]);
  return rows[0];
}

async function findSellerByGoogleSub(googleSub) {
  const { rows } = await query(`SELECT ${publicSellerFields} FROM marketplace_sellers WHERE google_sub = $1`, [googleSub]);
  return rows[0];
}

async function upsertGoogleSeller(profile) {
  const { googleSub, email, fullName, profileImageUrl } = profile;
  const { rows } = await query(
    `INSERT INTO marketplace_sellers (google_sub, email, full_name, profile_image_url, last_login_at)
     VALUES ($1, $2, $3, $4, NOW())
     ON CONFLICT (google_sub) DO UPDATE SET
       email = EXCLUDED.email,
       full_name = EXCLUDED.full_name,
       profile_image_url = EXCLUDED.profile_image_url,
       last_login_at = NOW(),
       updated_at = NOW()
     RETURNING ${publicSellerFields}`,
    [googleSub, email, fullName, profileImageUrl]
  );
  return rows[0];
}

async function updateSellerProfile(sellerId, data) {
  const { rows } = await query(
    `UPDATE marketplace_sellers
     SET full_name = $1,
       phone_number = $2,
       whatsapp_number = $3,
       business_name = $4,
       business_description = $5,
       location = $6,
       onboarding_complete = TRUE,
       terms_accepted_at = COALESCE(terms_accepted_at, NOW()),
       onboarding_completed_at = COALESCE(onboarding_completed_at, NOW()),
       updated_at = NOW()
     WHERE id = $7
     RETURNING ${publicSellerFields}`,
    [
      data.full_name,
      data.phone_number,
      data.whatsapp_number,
      data.business_name,
      data.business_description,
      data.location,
      sellerId
    ]
  );
  return rows[0];
}

async function getSellerDashboardSummary(sellerId) {
  const [seller, listingCounts, orderCount] = await Promise.all([
    findSellerById(sellerId),
    query(
      `SELECT
        COUNT(*)::int AS listing_count,
        COUNT(*) FILTER (WHERE status IN ('draft', 'pending_review', 'approved_for_payment', 'payment_pending'))::int AS pending_listings_count,
        COUNT(*) FILTER (WHERE status = 'published')::int AS published_listings_count
       FROM marketplace_listings
       WHERE seller_id = $1`,
      [sellerId]
    ),
    query("SELECT COUNT(*)::int AS incoming_order_count FROM marketplace_orders WHERE seller_id = $1", [sellerId])
  ]);

  const counts = listingCounts.rows[0];
  return {
    seller,
    seller_status: seller?.seller_status,
    onboarding_complete: Boolean(seller?.onboarding_complete),
    listing_count: counts.listing_count,
    pending_listings_count: counts.pending_listings_count,
    published_listings_count: counts.published_listings_count,
    incoming_order_count: orderCount.rows[0].incoming_order_count
  };
}

async function listAdminSellers(filters = {}) {
  const status = String(filters.status || "").trim();
  const search = `%${String(filters.search || "").trim()}%`;
  const params = [status, search];
  const { rows } = await query(
    `SELECT ${adminSellerFields},
      COUNT(l.id)::int AS listing_count
     FROM marketplace_sellers s
     LEFT JOIN marketplace_listings l ON l.seller_id = s.id
     WHERE ($1 = '' OR s.seller_status = $1)
       AND ($2 = '%%' OR s.email ILIKE $2 OR s.business_name ILIKE $2 OR s.full_name ILIKE $2 OR s.location ILIKE $2)
     GROUP BY s.id
     ORDER BY s.created_at DESC
     LIMIT 200`,
    params
  );
  return rows;
}

async function getAdminSeller(id) {
  const { rows } = await query(
    `SELECT ${adminSellerFields},
      COUNT(l.id)::int AS listing_count
     FROM marketplace_sellers s
     LEFT JOIN marketplace_listings l ON l.seller_id = s.id
     WHERE s.id = $1
     GROUP BY s.id`,
    [id]
  );
  return rows[0];
}

async function updateSellerStatus({ sellerId, sellerStatus, adminNote, adminId }) {
  const { rows } = await query(
    `UPDATE marketplace_sellers
     SET seller_status = $1,
       status_admin_note = $2,
       status_changed_at = NOW(),
       status_changed_by_admin_id = $3,
       updated_at = NOW()
     WHERE id = $4
     RETURNING ${publicSellerFields}`,
    [sellerStatus, adminNote || "", adminId, sellerId]
  );
  return rows[0];
}

module.exports = {
  findSellerById,
  findSellerByGoogleSub,
  upsertGoogleSeller,
  updateSellerProfile,
  getSellerDashboardSummary,
  listAdminSellers,
  getAdminSeller,
  updateSellerStatus
};
