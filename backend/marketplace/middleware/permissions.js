const { requireAuth, requireSuperAdmin } = require("../../middleware/auth");
const { isAdmin } = require("../utils/permissions");
const { getSellerFromMobileToken } = require("../auth/sellerSession");

async function requireSellerAuth(req, res, next) {
  const authHeader = req.get("authorization") || "";
  if (authHeader.startsWith("Bearer ")) {
    try {
      const seller = await getSellerFromMobileToken(authHeader.slice(7));
      if (seller?.id) {
        req.seller = seller;
        req.user = seller;
        return next();
      }
    } catch {
      return res.status(401).json({ message: "Seller authentication required." });
    }
  }
  if (!req.isAuthenticated?.() || !req.user?.id) {
    return res.status(401).json({ message: "Seller authentication required." });
  }
  req.seller = req.user;
  return next();
}

function requireSellerOnboarding(req, res, next) {
  if (!req.seller?.onboarding_complete) {
    return res.status(403).json({ message: "Seller onboarding is required." });
  }
  return next();
}

function requireSellerStatus(...allowedStatuses) {
  return (req, res, next) => {
    if (!allowedStatuses.includes(req.seller?.seller_status)) {
      return res.status(403).json({ message: `Seller status ${req.seller?.seller_status || "unknown"} cannot access this resource.` });
    }
    return next();
  };
}

function requireActiveSeller(req, res, next) {
  return requireSellerStatus("active")(req, res, next);
}

function requireSameOrigin(req, res, next) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  const origin = req.get("origin");
  if (!origin) return next();
  const expected = `${req.protocol}://${req.get("host")}`;
  if (origin !== expected) {
    return res.status(403).json({ message: "Invalid request origin." });
  }
  return next();
}

function requireMarketplaceAdmin(req, res, next) {
  requireAuth(req, res, () => {
    if (!isAdmin(req.admin)) {
      return res.status(403).json({ message: "Admin access required." });
    }
    return next();
  });
}

module.exports = {
  requireSellerAuth,
  requireSellerOnboarding,
  requireSellerStatus,
  requireActiveSeller,
  requireSameOrigin,
  requireMarketplaceAdmin,
  requireMarketplaceSuperAdmin: [requireAuth, requireSuperAdmin]
};
