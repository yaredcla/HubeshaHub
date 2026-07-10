const sellerRepository = require("../repositories/sellerRepository");
const auditService = require("./auditService");
const { validateSellerProfile } = require("../validators/sellerProfile");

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
  return seller;
}

module.exports = { getProfile, updateProfile };
