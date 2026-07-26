const listingRepository = require("../repositories/listingRepository");
const auditService = require("./auditService");
const categoryRepository = require("../repositories/categoryRepository");
const { cloudinary, assertCloudinaryReady } = require("../../config/cloudinary");
const { slugify } = require("../utils/slug");
const { validateListing, validateVariant } = require("../validators/listing");
const notificationService = require("./notificationService");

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

function requireSuperAdmin(admin, message = "Super Admin access is required for this listing action.") {
  if (admin.role !== "super_admin") throw Object.assign(new Error(message), { status: 403 });
}

function validationError(fields) {
  const error = new Error("Listing is incomplete");
  error.status = 400;
  error.fields = fields;
  return error;
}

async function uniqueListingSlug(title, excludeId) {
  const base = slugify(title) || "listing";
  let candidate = `${base}-${Math.random().toString(36).slice(2, 8)}`;
  let count = 2;
  while (await listingRepository.slugExists(candidate, excludeId)) {
    candidate = `${base}-${count}-${Math.random().toString(36).slice(2, 6)}`;
    count += 1;
  }
  return candidate;
}

async function updateListingAsSuperAdmin({ id, body, admin }) {
  requireSuperAdmin(admin);
  const current = await listingRepository.getAdminListing(id);
  if (!current) throw Object.assign(new Error("Listing not found."), { status: 404 });
  const { data, fields } = validateListing(body);
  if (Object.keys(fields).length) throw validationError(fields);
  const category = await categoryRepository.findEnabledMarketplaceCategory(data.category_id);
  if (!category) throw Object.assign(new Error("Selected category is not available for seller listings."), { status: 400 });
  const listing = await listingRepository.updateAdminListing({ id, data, slug: await uniqueListingSlug(data.title, id) });
  await auditService.recordAuditLog({
    actorType: "super_admin",
    actorId: admin.id,
    action: "marketplace_listing_updated_by_super_admin",
    entityType: "marketplace_listing",
    entityId: id,
    metadata: { previous_status: current.status }
  });
  return listing;
}

async function uploadListingImagesAsSuperAdmin({ id, files = [], admin }) {
  requireSuperAdmin(admin);
  assertCloudinaryReady();
  const listing = await listingRepository.getAdminListing(id);
  if (!listing) throw Object.assign(new Error("Listing not found."), { status: 404 });
  if (!files.length) throw Object.assign(new Error("At least one image file is required."), { status: 400 });
  const existingCount = await listingRepository.countListingImages(id);
  if (existingCount + files.length > 8) throw Object.assign(new Error("A listing can have at most 8 images."), { status: 400 });
  const uploaded = [];
  for (let index = 0; index < files.length; index += 1) {
    const result = await new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        { folder: `habesha-hub/marketplace/admin/${id}`, resource_type: "image", quality: "auto", fetch_format: "auto" },
        (error, uploadResult) => error ? reject(error) : resolve(uploadResult)
      );
      stream.end(files[index].buffer);
    });
    uploaded.push(await listingRepository.addListingImage({ listingId: id, imageUrl: result.secure_url, publicId: result.public_id, sortOrder: existingCount + index + 1 }));
  }
  await auditService.recordAuditLog({ actorType: "super_admin", actorId: admin.id, action: "marketplace_listing_images_uploaded_by_super_admin", entityType: "marketplace_listing", entityId: id, metadata: { count: uploaded.length } });
  return uploaded;
}

async function deleteListingImageAsSuperAdmin({ listingId, imageId, admin }) {
  requireSuperAdmin(admin);
  assertCloudinaryReady();
  const image = await listingRepository.findListingImage(listingId, imageId);
  if (!image) throw Object.assign(new Error("Image not found."), { status: 404 });
  if (image.cloudinary_public_id) await cloudinary.uploader.destroy(image.cloudinary_public_id, { resource_type: "image" }).catch(() => {});
  await listingRepository.deleteListingImage(imageId);
  await auditService.recordAuditLog({ actorType: "super_admin", actorId: admin.id, action: "marketplace_listing_image_deleted_by_super_admin", entityType: "marketplace_listing", entityId: listingId, metadata: { image_id: imageId } });
  return image;
}

async function createVariantAsSuperAdmin({ listingId, body, admin }) {
  requireSuperAdmin(admin);
  const listing = await listingRepository.getAdminListing(listingId);
  if (!listing) throw Object.assign(new Error("Listing not found."), { status: 404 });
  const { data, fields } = validateVariant(body);
  if (Object.keys(fields).length) throw validationError(fields);
  return listingRepository.createVariant(listingId, data);
}

async function updateVariantAsSuperAdmin({ listingId, variantId, body, admin }) {
  requireSuperAdmin(admin);
  const listing = await listingRepository.getAdminListing(listingId);
  if (!listing) throw Object.assign(new Error("Listing not found."), { status: 404 });
  const { data, fields } = validateVariant(body);
  if (Object.keys(fields).length) throw validationError(fields);
  const variant = await listingRepository.updateVariant(listingId, variantId, data);
  if (!variant) throw Object.assign(new Error("Variant not found."), { status: 404 });
  return variant;
}

async function deleteVariantAsSuperAdmin({ listingId, variantId, admin }) {
  requireSuperAdmin(admin);
  const deleted = await listingRepository.deleteVariant(listingId, variantId);
  if (!deleted) throw Object.assign(new Error("Variant not found."), { status: 404 });
  await auditService.recordAuditLog({ actorType: "super_admin", actorId: admin.id, action: "marketplace_listing_variant_deleted_by_super_admin", entityType: "marketplace_listing", entityId: listingId, metadata: { variant_id: variantId } });
  return true;
}

async function moderateListing({ id, nextStatus, rejectionReason, admin }) {
  const isSuperAdmin = admin.role === "super_admin";
  const normalizedNextStatus = !isSuperAdmin && nextStatus === "published" ? "approved_for_payment" : nextStatus;
  const allowedStatuses = isSuperAdmin
    ? ["draft", "pending_review", "approved_for_payment", "published", "paused", "sold", "rejected", "expired"]
    : ["approved_for_payment", "rejected"];
  if (!allowedStatuses.includes(normalizedNextStatus)) {
    const error = new Error("Invalid Phase 3 moderation status.");
    error.status = 400;
    throw error;
  }
  if (normalizedNextStatus === "rejected" && !String(rejectionReason || "").trim()) {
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
  if (!isSuperAdmin && current.status !== "pending_review") {
    const error = new Error("Only pending review listings can be approved or rejected in Phase 3.");
    error.status = 409;
    throw error;
  }
  const listing = await listingRepository.updateAdminListingStatus({ id, status: normalizedNextStatus, rejectionReason, adminId: admin.id, pendingOnly: !isSuperAdmin });
  if (!listing) {
    const error = new Error("Listing status could not be changed. Refresh the page and check the current lifecycle state.");
    error.status = 409;
    throw error;
  }
  await auditService.recordAuditLog({
    actorType: admin.role === "super_admin" ? "super_admin" : "admin",
    actorId: admin.id,
    action: normalizedNextStatus === "published" ? "listing_approved_published" : normalizedNextStatus === "approved_for_payment" ? "listing_approved_for_payment" : normalizedNextStatus === "rejected" ? "listing_rejected" : "marketplace_listing_status_changed",
    entityType: "marketplace_listing",
    entityId: id,
    metadata: { rejection_reason: rejectionReason || "" }
  });
  const approved = normalizedNextStatus === "approved_for_payment" || normalizedNextStatus === "published";
  const rejected = normalizedNextStatus === "rejected";
  if (approved || rejected) {
    await notificationService.createNotification({
      recipientType: "seller",
      recipientId: current.seller_id,
      actorType: admin.role === "super_admin" ? "super_admin" : "admin",
      actorId: admin.id,
      type: approved ? "listing_approved" : "listing_rejected",
      title: approved ? "Listing approved" : "Listing rejected",
      message: approved
        ? `Your listing "${current.title}" has been approved. Complete the listing fee payment to publish your listing.`
        : `Your listing "${current.title}" was rejected. Reason: ${rejectionReason || "No reason provided."}`,
      linkUrl: `/sell/edit-listing.html?id=${current.id}`,
      entityType: "marketplace_listing",
      entityId: current.id,
      priority: rejected ? "high" : "normal",
      eventKey: `listing-${approved ? "approved" : "rejected"}-${current.id}`
    });
  }
  return listing;
}

module.exports = {
  listingModerationContract,
  getAdminListing,
  updateListingAsSuperAdmin,
  uploadListingImagesAsSuperAdmin,
  deleteListingImageAsSuperAdmin,
  createVariantAsSuperAdmin,
  updateVariantAsSuperAdmin,
  deleteVariantAsSuperAdmin,
  moderateListing
};
