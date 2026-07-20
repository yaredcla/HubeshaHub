const sellerRepository = require("../repositories/sellerRepository");
const auditService = require("./auditService");
const { validateSellerProfile } = require("../validators/sellerProfile");
const { cloudinary, assertCloudinaryReady } = require("../../config/cloudinary");
const notificationService = require("./notificationService");

async function getProfile(sellerId) {
  return sellerRepository.findSellerById(sellerId);
}

async function updateProfile(sellerId, body) {
  const { error, data } = validateSellerProfile(body);
  if (error) {
    const validationError = new Error(error);
    validationError.status = 400;
    throw validationError;
  }

  const before = await sellerRepository.findSellerById(sellerId);
  const seller = await sellerRepository.updateSellerProfile(sellerId, data);
  await auditService.recordAuditLog({
    actorType: "seller",
    actorId: sellerId,
    action: before?.onboarding_complete ? "profile_update" : "onboarding_completion",
    entityType: "marketplace_seller",
    entityId: sellerId,
    metadata: { onboarding_complete: seller.onboarding_complete }
  });
  if (!before?.onboarding_complete && seller.onboarding_complete) {
    await notificationService.createMany([
      {
        recipientType: "seller",
        recipientId: sellerId,
        actorType: "seller",
        actorId: sellerId,
        type: "seller_application_submitted",
        title: "Seller application submitted",
        message: "Your seller profile was submitted. Habesha Hub admins will review it soon.",
        linkUrl: "/sell/dashboard.html",
        entityType: "marketplace_seller",
        entityId: sellerId,
        priority: "normal",
        eventKey: `seller-application-seller-${sellerId}`
      },
      {
        recipientType: "all_admins",
        actorType: "seller",
        actorId: sellerId,
        type: "seller_application_submitted",
        title: "New seller application",
        message: `${seller.business_name || seller.full_name || seller.email} submitted a seller profile for review.`,
        linkUrl: "/admin/marketplace-sellers.html",
        entityType: "marketplace_seller",
        entityId: sellerId,
        priority: "high",
        eventKey: `seller-application-admin-${sellerId}`
      }
    ]);
  }
  return seller;
}

async function uploadProfileImage(sellerId, file) {
  if (!file) throw Object.assign(new Error("Profile image is required."), { status: 400 });
  assertCloudinaryReady();
  const before = await sellerRepository.findSellerById(sellerId);
  if (!before) throw Object.assign(new Error("Seller not found."), { status: 404 });

  const uploaded = await new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { folder: "habesha-hub/marketplace/sellers", resource_type: "image" },
      (error, result) => error ? reject(error) : resolve(result)
    );
    stream.end(file.buffer);
  });

  if (before.profile_image_public_id) {
    await cloudinary.uploader.destroy(before.profile_image_public_id).catch(() => {});
  }

  const seller = await sellerRepository.updateSellerProfileImage(sellerId, uploaded.secure_url, uploaded.public_id);
  await auditService.recordAuditLog({
    actorType: "seller",
    actorId: sellerId,
    action: "profile_image_uploaded",
    entityType: "marketplace_seller",
    entityId: sellerId,
    metadata: { public_id: uploaded.public_id }
  });
  return seller;
}

async function deleteProfileImage(sellerId) {
  const before = await sellerRepository.findSellerById(sellerId);
  if (!before) throw Object.assign(new Error("Seller not found."), { status: 404 });
  if (before.profile_image_public_id) {
    await cloudinary.uploader.destroy(before.profile_image_public_id).catch(() => {});
  }
  const seller = await sellerRepository.deleteSellerProfileImage(sellerId);
  await auditService.recordAuditLog({
    actorType: "seller",
    actorId: sellerId,
    action: "profile_image_deleted",
    entityType: "marketplace_seller",
    entityId: sellerId,
    metadata: {}
  });
  return seller;
}

module.exports = { getProfile, updateProfile, uploadProfileImage, deleteProfileImage };
