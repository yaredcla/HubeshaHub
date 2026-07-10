function requireFutureGoogleSellerAuth() {
  return {
    enabled: false,
    provider: "google",
    message: "Google-only seller authentication will be implemented in the seller onboarding phase."
  };
}

module.exports = { requireFutureGoogleSellerAuth };
