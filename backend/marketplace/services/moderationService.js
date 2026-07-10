const listingRepository = require("../repositories/listingRepository");
const auditService = require("./auditService");

function listingModerationContract() {
  return {
    owner: "admin",
    permissions: ["review_listing", "approve_listing", "reject_listing"],
    enabled: true
  };
}

async function getAdminListing(id) {
  return listingRepository.getAdminListing(id);
}

async function moderateListing({ id, nextStatus, rejectionReason, admin }) {
  if (!["approved_for_payment", "rejected"].includes(nextStatus)) {
    const error = new Error("Invalid Phase 3 moderation status.");
    error.status = 400;
    throw error;
  }
  if (nextStatus === "rejected" && !String(rejectionReason || "").trim()) {
    const error = new Error("Rejection reason is required.");
    error.status = 400;
    throw error;
  }
  const current = await listingRepository.getAdminListing(id);
  if (!current) {
    const error = new Error("Listing not found.");
    error.status = 404;
    throw error;
  }
  if (current.status !== "pending_review") {
    const error = new Error("Only pending review listings can be approved or rejected in Phase 3.");
    error.status = 409;
    throw error;
  }
  const listing = await listingRepository.updateListingModeration({ id, status: nextStatus, rejectionReason, adminId: admin.id });
  await auditService.recordAuditLog({
    actorType: admin.role === "super_admin" ? "super_admin" : "admin",
    actorId: admin.id,
    action: nextStatus === "approved_for_payment" ? "listing_approved_for_payment" : "listing_rejected",
    entityType: "marketplace_listing",
    entityId: id,
    metadata: { rejection_reason: rejectionReason || "" }
  });
  return listing;
}

module.exports = { listingModerationContract, getAdminListing, moderateListing };
