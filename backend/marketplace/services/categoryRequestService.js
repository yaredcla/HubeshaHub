const categoryRepository = require("../repositories/categoryRepository");
const auditService = require("./auditService");
const { validateCategoryRequest } = require("../validators/listing");

function categoryRequestContract() {
  return {
    owner: "seller",
    permissions: ["request_category"],
    adminReviewRequired: true,
    enabled: true
  };
}

async function listSellerRequests(sellerId) {
  return categoryRepository.listSellerCategoryRequests(sellerId);
}

async function createSellerRequest(sellerId, body) {
  const { data, fields } = validateCategoryRequest(body);
  if (Object.keys(fields).length) {
    const error = new Error("Category request is incomplete.");
    error.status = 400;
    error.fields = fields;
    throw error;
  }
  const request = await categoryRepository.createCategoryRequest(sellerId, data);
  await auditService.recordAuditLog({ actorType: "seller", actorId: sellerId, action: "seller_requested_category", entityType: "marketplace_category_request", entityId: request.id, metadata: { requested_name: request.requested_name } });
  return request;
}

async function decideRequest({ id, status, adminNote, adminId, categoryId, actorType }) {
  if (!["approved", "rejected"].includes(status)) {
    const error = new Error("Invalid category request status.");
    error.status = 400;
    throw error;
  }
  if (status === "approved" && !categoryId) {
    const error = new Error("Approving a request requires an existing category.");
    error.status = 400;
    throw error;
  }
  if (status === "approved") {
    const category = await categoryRepository.enableCategoryForMarketplace(categoryId);
    if (!category) {
      const error = new Error("Category not found.");
      error.status = 404;
      throw error;
    }
  }
  const request = await categoryRepository.decideCategoryRequest({ id, status, adminNote, adminId, categoryId: status === "approved" ? categoryId : null });
  if (!request) {
    const error = new Error("Category request not found.");
    error.status = 404;
    throw error;
  }
  await auditService.recordAuditLog({ actorType, actorId: adminId, action: `category_request_${status}`, entityType: "marketplace_category_request", entityId: request.id, metadata: { admin_note: adminNote || "", category_id: categoryId || null } });
  return request;
}

async function deleteRequest({ id, admin }) {
  if (admin.role !== "super_admin") {
    const error = new Error("Super Admin access is required to delete category requests.");
    error.status = 403;
    throw error;
  }
  const request = await categoryRepository.deleteCategoryRequest(id);
  if (!request) {
    const error = new Error("Category request not found.");
    error.status = 404;
    throw error;
  }
  await auditService.recordAuditLog({
    actorType: "super_admin",
    actorId: admin.id,
    action: "category_request_deleted",
    entityType: "marketplace_category_request",
    entityId: id,
    metadata: { requested_name: request.requested_name, status: request.status }
  });
  return request;
}

module.exports = { categoryRequestContract, listSellerRequests, createSellerRequest, decideRequest, deleteRequest };
