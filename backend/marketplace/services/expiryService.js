const { query } = require("../../config/db");
const auditService = require("./auditService");

async function expirePublishedListings() {
  const { rows } = await query(
    `UPDATE marketplace_listings
     SET status = 'expired', updated_at = NOW()
     WHERE status = 'published' AND expires_at IS NOT NULL AND expires_at <= NOW()
     RETURNING id, seller_id`
  );
  for (const listing of rows) {
    await auditService.recordAuditLog({
      actorType: "system",
      actorId: null,
      action: "listing_expired",
      entityType: "marketplace_listing",
      entityId: listing.id,
      metadata: { seller_id: listing.seller_id }
    });
  }
  return rows.length;
}

module.exports = { expirePublishedListings };
