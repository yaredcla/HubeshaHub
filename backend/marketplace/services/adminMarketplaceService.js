const listingRepository = require("../repositories/listingRepository");
const sellerRepository = require("../repositories/sellerRepository");
const auditService = require("./auditService");
const { cloudinary } = require("../../config/cloudinary");
const notificationService = require("./notificationService");

const sellerStatuses = new Set(["pending", "active", "suspended", "rejected"]);

async function getSellersForAdmin(filters) {
  return sellerRepository.listAdminSellers(filters);
}

async function getSellerForAdmin(id) {
  return sellerRepository.getAdminSeller(id);
}

async function updateSellerStatusForAdmin({ sellerId, sellerStatus, adminNote, admin }) {
  if (!sellerStatuses.has(sellerStatus)) {
    const error = new Error("Invalid seller status.");
    error.status = 400;
    throw error;
  }

  const existing = await sellerRepository.getAdminSeller(sellerId);
  if (!existing) {
    const error = new Error("Seller not found.");
    error.status = 404;
    throw error;
  }

  const current = existing.seller_status;
  const isSuperAdmin = admin.role === "super_admin";
  const allowedForAdmin = current === "pending" && ["active", "rejected"].includes(sellerStatus)
    || current === "active" && sellerStatus === "suspended";
  if (!isSuperAdmin && !allowedForAdmin) {
    const error = new Error("Super Admin access is required for this seller status change.");
    error.status = 403;
    throw error;
  }

  const seller = await sellerRepository.updateSellerStatus({
    sellerId,
    sellerStatus,
    adminNote,
    adminId: admin.id
  });

  const action = {
    active: current === "suspended" ? "seller_reactivation" : "seller_approval",
    rejected: "seller_rejection",
    suspended: "seller_suspension",
    pending: "seller_status_pending"
  }[sellerStatus];

  await auditService.recordAuditLog({
    actorType: admin.role === "super_admin" ? "super_admin" : "admin",
    actorId: admin.id,
    action,
    entityType: "marketplace_seller",
    entityId: seller.id,
    metadata: { from: current, to: sellerStatus, admin_note: adminNote || "" }
  });

  const titleByStatus = {
    active: current === "suspended" ? "Seller account reactivated" : "Seller account approved",
    rejected: "Seller account rejected",
    suspended: "Seller account suspended",
    pending: "Seller account marked pending"
  };
  const messageByStatus = {
    active: current === "suspended"
      ? "Your Habesha Hub seller account has been reactivated."
      : "Your Habesha Hub seller account was approved. You can now create marketplace listings.",
    rejected: `Your Habesha Hub seller application was rejected.${adminNote ? ` Reason: ${adminNote}` : ""}`,
    suspended: `Your Habesha Hub seller account was suspended.${adminNote ? ` Reason: ${adminNote}` : ""}`,
    pending: "Your Habesha Hub seller account is pending review."
  };
  await notificationService.createNotification({
    recipientType: "seller",
    recipientId: seller.id,
    actorType: admin.role === "super_admin" ? "super_admin" : "admin",
    actorId: admin.id,
    type: sellerStatus === "active" ? "seller_approved" : sellerStatus === "rejected" ? "seller_rejected" : "account_updated",
    title: titleByStatus[sellerStatus],
    message: messageByStatus[sellerStatus],
    linkUrl: "/sell/dashboard.html",
    entityType: "marketplace_seller",
    entityId: seller.id,
    priority: ["rejected", "suspended"].includes(sellerStatus) ? "high" : "normal",
    eventKey: `seller-status-${seller.id}-${sellerStatus}`
  });

  return seller;
}

async function deleteSellerForSuperAdmin({ sellerId, admin }) {
  if (admin.role !== "super_admin") {
    const error = new Error("Super Admin access is required to delete sellers.");
    error.status = 403;
    throw error;
  }
  const existing = await sellerRepository.getAdminSeller(sellerId);
  if (!existing) {
    const error = new Error("Seller not found.");
    error.status = 404;
    throw error;
  }
  if (existing.seller_status !== "rejected") {
    const error = new Error("Only rejected sellers can be deleted.");
    error.status = 409;
    throw error;
  }

  const history = await sellerRepository.countSellerHistory(sellerId);
  const hasHistory = ["listing_count", "payment_count", "batch_payment_count", "order_count", "request_count", "audit_count"].some((key) => Number(history[key]) > 0);
  let seller;
  let action = "soft_deleted";
  if (hasHistory) {
    seller = await sellerRepository.softDeleteSeller({ sellerId, adminId: admin.id, note: "Rejected seller deleted by Super Admin; history preserved." });
  } else {
    if (existing.profile_image_public_id) {
      await cloudinary.uploader.destroy(existing.profile_image_public_id).catch(() => {});
    }
    await sellerRepository.hardDeleteSeller(sellerId);
    seller = existing;
    action = "hard_deleted";
  }

  await auditService.recordAuditLog({
    actorType: "super_admin",
    actorId: admin.id,
    action: "marketplace_seller_deleted",
    entityType: "marketplace_seller",
    entityId: sellerId,
    metadata: { deletion_mode: action, history }
  });
  return { seller, action };
}

async function deleteListingForSuperAdmin({ listingId, admin }) {
  if (admin.role !== "super_admin") {
    const error = new Error("Super Admin access is required to delete listings.");
    error.status = 403;
    throw error;
  }
  const listing = await listingRepository.softDeleteAdminListing({ id: listingId, adminId: admin.id, note: "Listing deleted by Super Admin." });
  if (!listing) {
    const error = new Error("Listing not found.");
    error.status = 404;
    throw error;
  }
  await auditService.recordAuditLog({
    actorType: "super_admin",
    actorId: admin.id,
    action: "marketplace_listing_deleted",
    entityType: "marketplace_listing",
    entityId: listingId,
    metadata: { previous_status: listing.status }
  });
  return listing;
}

async function getListingsForAdmin(filters) {
  return listingRepository.listAdminListings(filters);
}

async function getCategoryRequestsForAdmin() {
  return listingRepository.listAdminCategoryRequests();
}

async function getFeePlansForAdmin() {
  return listingRepository.listFeePlans();
}

module.exports = {
  getSellersForAdmin,
  getSellerForAdmin,
  updateSellerStatusForAdmin,
  deleteSellerForSuperAdmin,
  getListingsForAdmin,
  deleteListingForSuperAdmin,
  getCategoryRequestsForAdmin,
  getFeePlansForAdmin
};
