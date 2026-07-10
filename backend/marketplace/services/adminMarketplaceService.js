const listingRepository = require("../repositories/listingRepository");
const sellerRepository = require("../repositories/sellerRepository");
const auditService = require("./auditService");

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

  return seller;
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
  getListingsForAdmin,
  getCategoryRequestsForAdmin,
  getFeePlansForAdmin
};
