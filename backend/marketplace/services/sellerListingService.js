const { Readable } = require("stream");
const { cloudinary, assertCloudinaryReady } = require("../../config/cloudinary");
const listingRepository = require("../repositories/listingRepository");
const categoryRepository = require("../repositories/categoryRepository");
const auditService = require("./auditService");
const notificationService = require("./notificationService");
const { slugify } = require("../utils/slug");
const { parsePagination, cleanSearch } = require("../validators/query");
const { validateListing, validateVariant } = require("../validators/listing");

const editableStatuses = new Set(["draft", "rejected", "ready_for_submission"]);
const maxImages = 8;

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

async function assertCategory(categoryId) {
  const category = await categoryRepository.findEnabledMarketplaceCategory(categoryId);
  if (!category) {
    const error = new Error("Selected category is not available for seller listings.");
    error.status = 400;
    throw error;
  }
  return category;
}

function validationError(fields) {
  const errors = Object.entries(fields).map(([field, message]) => ({ field, message }));
  const error = new Error("Listing incomplete");
  error.status = 400;
  error.code = "LISTING_INCOMPLETE";
  error.publicError = "Please complete the missing listing details and try again.";
  error.fields = fields;
  error.errors = errors;
  return error;
}

async function listSellerListings(sellerId, query) {
  const pagination = parsePagination(query);
  return listingRepository.listSellerListings({
    sellerId,
    ...pagination,
    search: cleanSearch(query.search),
    status: cleanSearch(query.status)
  });
}

async function getSellerListing(sellerId, listingId) {
  return listingRepository.getSellerListing(sellerId, listingId);
}

async function createListing(sellerId, body) {
  const { data, fields } = validateListing(body);
  if (Object.keys(fields).length) throw validationError(fields);
  await assertCategory(data.category_id);
  const listing = await listingRepository.createSellerListing(sellerId, data, await uniqueListingSlug(data.title));
  await auditService.recordAuditLog({ actorType: "seller", actorId: sellerId, action: "seller_created_listing_draft", entityType: "marketplace_listing", entityId: listing.id, metadata: {} });
  return listing;
}

async function updateListing(sellerId, listingId, body) {
  const current = await getSellerListing(sellerId, listingId);
  if (!current) return null;
  if (!editableStatuses.has(current.status)) {
    const error = new Error("Only draft or rejected listings can be edited in this phase.");
    error.status = 409;
    throw error;
  }
  const { data, fields } = validateListing(body);
  if (Object.keys(fields).length) throw validationError(fields);
  await assertCategory(data.category_id);
  const listing = await listingRepository.updateSellerListing(sellerId, listingId, data, await uniqueListingSlug(data.title, listingId));
  await auditService.recordAuditLog({ actorType: "seller", actorId: sellerId, action: "seller_updated_listing", entityType: "marketplace_listing", entityId: listing.id, metadata: {} });
  return listing;
}

async function uploadBuffer(fileBuffer, folder) {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream({ folder, resource_type: "image", quality: "auto", fetch_format: "auto" }, (error, result) => {
      if (error) reject(error);
      else resolve(result);
    });
    Readable.from(fileBuffer).pipe(stream);
  });
}

async function uploadImages(sellerId, listingId, files = []) {
  assertCloudinaryReady();
  const listing = await getSellerListing(sellerId, listingId);
  if (!listing) return null;
  if (!editableStatuses.has(listing.status)) {
    const error = new Error("Images can be changed only for draft or rejected listings.");
    error.status = 409;
    throw error;
  }
  const existingCount = await listingRepository.countListingImages(listingId);
  if (!files.length) {
    const error = new Error("At least one image file is required.");
    error.status = 400;
    throw error;
  }
  if (existingCount + files.length > maxImages) {
    const error = new Error(`A listing can have at most ${maxImages} images.`);
    error.status = 400;
    throw error;
  }
  const uploaded = [];
  for (let index = 0; index < files.length; index += 1) {
    const result = await uploadBuffer(files[index].buffer, `habesha-hub/marketplace/${sellerId}/${listingId}`);
    uploaded.push(await listingRepository.addListingImage({
      listingId,
      imageUrl: result.secure_url,
      publicId: result.public_id,
      sortOrder: existingCount + index + 1
    }));
  }
  return uploaded;
}

async function deleteImage(sellerId, listingId, imageId) {
  assertCloudinaryReady();
  const listing = await getSellerListing(sellerId, listingId);
  if (!listing) return null;
  if (!editableStatuses.has(listing.status)) {
    const error = new Error("Images can be deleted only for draft or rejected listings.");
    error.status = 409;
    throw error;
  }
  const image = await listingRepository.findOwnedListingImage(sellerId, listingId, imageId);
  if (!image) return null;
  if (image.cloudinary_public_id) await cloudinary.uploader.destroy(image.cloudinary_public_id, { resource_type: "image" });
  await listingRepository.deleteListingImage(imageId);
  return image;
}

async function updateImageOrder(sellerId, listingId, imageIds) {
  const listing = await getSellerListing(sellerId, listingId);
  if (!listing) return null;
  const existing = listing.images || [];
  const existingIds = new Set(existing.map((image) => image.id));
  if (!Array.isArray(imageIds) || imageIds.length !== existing.length || imageIds.some((id) => !existingIds.has(id))) {
    const error = new Error("Image order must include every image that belongs to this listing.");
    error.status = 400;
    throw error;
  }
  await listingRepository.updateImageOrder(listingId, imageIds);
  return getSellerListing(sellerId, listingId);
}

async function createVariant(sellerId, listingId, body) {
  const listing = await getSellerListing(sellerId, listingId);
  if (!listing) return null;
  if (!editableStatuses.has(listing.status)) throw Object.assign(new Error("Variants can be changed only for draft or rejected listings."), { status: 409 });
  const { data, fields } = validateVariant(body);
  if (Object.keys(fields).length) throw validationError(fields);
  return listingRepository.createVariant(listingId, data);
}

async function updateVariant(sellerId, listingId, variantId, body) {
  const listing = await getSellerListing(sellerId, listingId);
  if (!listing) return null;
  if (!editableStatuses.has(listing.status)) throw Object.assign(new Error("Variants can be changed only for draft or rejected listings."), { status: 409 });
  const { data, fields } = validateVariant(body);
  if (Object.keys(fields).length) throw validationError(fields);
  return listingRepository.updateVariant(listingId, variantId, data);
}

async function deleteVariant(sellerId, listingId, variantId) {
  const listing = await getSellerListing(sellerId, listingId);
  if (!listing) return null;
  if (!editableStatuses.has(listing.status)) throw Object.assign(new Error("Variants can be changed only for draft or rejected listings."), { status: 409 });
  return listingRepository.deleteVariant(listingId, variantId);
}

async function submitForReview(sellerId, listingId) {
  const listing = await getSellerListing(sellerId, listingId);
  if (!listing) return null;
  const fields = {};
  if (!["ready_for_submission", "rejected"].includes(listing.status)) fields.status = "Pay the listing fee before submitting for review.";
  if (listing.payment_status !== "paid") fields.payment_status = "A verified listing-fee payment is required before review submission.";
  if (!listing.title) fields.title = "Title is required.";
  if (!listing.description) fields.description = "Description is required.";
  if (!listing.category_id || !(await categoryRepository.findEnabledMarketplaceCategory(listing.category_id))) fields.category_id = "Category is required.";
  if (Number(listing.price_etb) <= 0) fields.price_etb = "Price is required.";
  if (Number(listing.stock_quantity) < 0) fields.stock_quantity = "Stock is required.";
  if (!listing.location) fields.location = "Location is required.";
  if (!listing.images?.length) fields.images = "Primary image is required.";
  if (Object.keys(fields).length) throw validationError(fields);
  const updated = await listingRepository.submitForReview(sellerId, listingId);
  await auditService.recordAuditLog({ actorType: "seller", actorId: sellerId, action: "seller_submitted_listing_for_review", entityType: "marketplace_listing", entityId: listingId, metadata: {} });
  await notificationService.createMany([
    {
      recipientType: "seller",
      recipientId: sellerId,
      actorType: "seller",
      actorId: sellerId,
      type: "listing_submitted",
      title: "Listing submitted for review",
      message: `Your paid listing "${updated.title}" was submitted to Habesha Hub for admin review.`,
      linkUrl: `/sell/edit-listing.html?id=${updated.id}`,
      entityType: "marketplace_listing",
      entityId: updated.id,
      priority: "normal",
      eventKey: `listing-submitted-seller-${updated.id}-${updated.submitted_for_review_at || updated.updated_at}`
    },
    {
      recipientType: "all_admins",
      actorType: "seller",
      actorId: sellerId,
      type: "moderation_required",
      title: "Marketplace listing needs review",
      message: `Seller submitted "${updated.title}" for marketplace review.`,
      linkUrl: `/admin/marketplace-listings.html`,
      entityType: "marketplace_listing",
      entityId: updated.id,
      priority: "high",
      eventKey: `listing-submitted-admin-${updated.id}-${updated.submitted_for_review_at || updated.updated_at}`
    }
  ]);
  return updated;
}

async function deleteListing(sellerId, listingId) {
  const listing = await getSellerListing(sellerId, listingId);
  if (!listing) return null;
  if (!editableStatuses.has(listing.status)) throw Object.assign(new Error("Only draft or rejected listings can be deleted."), { status: 409 });
  assertCloudinaryReady();
  for (const image of listing.images || []) {
    if (image.cloudinary_public_id) await cloudinary.uploader.destroy(image.cloudinary_public_id, { resource_type: "image" });
  }
  return listingRepository.deleteSellerListing(sellerId, listingId);
}

module.exports = {
  listSellerListings,
  getSellerListing,
  createListing,
  updateListing,
  deleteListing,
  uploadImages,
  deleteImage,
  updateImageOrder,
  createVariant,
  updateVariant,
  deleteVariant,
  submitForReview
};
