function sellerDestination(seller) {
  if (!seller) return "/sell/login.html";
  if (!seller.onboarding_complete) return "/sell/onboarding.html";
  if (seller.seller_status === "active") return "/sell/dashboard.html";
  if (seller.seller_status === "suspended") return "/sell/suspended.html";
  if (seller.seller_status === "rejected") return "/sell/rejected.html";
  return "/sell/pending-approval.html";
}

module.exports = { sellerDestination };
