function marketplaceOrderContract() {
  return {
    buyerLoginRequired: false,
    sellerIsolation: true,
    permissions: ["create_seller_specific_order", "seller_view_own_orders"],
    enabled: false
  };
}

const sellerRepository = require("../repositories/sellerRepository");

async function getDashboardSummary(sellerId) {
  const summary = await sellerRepository.getSellerDashboardSummary(sellerId);
  const seller = summary.seller;
  let next_step_message = "Complete onboarding to submit your seller profile for review.";
  if (seller?.onboarding_complete && seller.seller_status === "pending") {
    next_step_message = "Your seller account is pending admin review.";
  } else if (seller?.seller_status === "active") {
    next_step_message = "Your seller account is active. Listing creation opens in the next phase.";
  } else if (seller?.seller_status === "suspended") {
    next_step_message = "Your seller account is suspended. Contact Habesha Hub support.";
  } else if (seller?.seller_status === "rejected") {
    next_step_message = "Your seller application was rejected. Check the admin note or contact support.";
  }
  return { ...summary, next_step_message };
}

module.exports = { marketplaceOrderContract, getDashboardSummary };
