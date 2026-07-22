const { passport } = require("../auth/sellerSession");
const { signMobileSellerToken } = require("../auth/sellerSession");
const auditService = require("../services/auditService");
const sellerRepository = require("../repositories/sellerRepository");
const { sellerDestination } = require("../utils/sellerRedirect");

function publicSeller(seller) {
  if (!seller) return null;
  return {
    id: seller.id,
    email: seller.email,
    full_name: seller.full_name,
    profile_image_url: seller.profile_image_url,
    phone_number: seller.phone_number,
    telegram_number: seller.telegram_number || seller.whatsapp_number || "",
    whatsapp_number: seller.telegram_number || seller.whatsapp_number || "",
    business_name: seller.business_name,
    business_description: seller.business_description,
    location: seller.location,
    seller_status: seller.seller_status,
    onboarding_complete: Boolean(seller.onboarding_complete),
    status_admin_note: seller.status_admin_note || ""
  };
}

function googleStart(req, res, next) {
  return passport.authenticate("google", { scope: ["openid", "email", "profile"] })(req, res, next);
}

async function verifyGoogleIdToken(idToken) {
  const token = String(idToken || "").trim();
  if (!token) throw Object.assign(new Error("Google ID token is required."), { status: 400 });
  const response = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(token)}`);
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error("Google token could not be verified."), { status: 401 });
  const allowedAudiences = [
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_WEB_CLIENT_ID,
    process.env.GOOGLE_ANDROID_CLIENT_ID,
    process.env.GOOGLE_IOS_CLIENT_ID
  ].filter(Boolean);
  if (allowedAudiences.length && !allowedAudiences.includes(payload.aud)) {
    throw Object.assign(new Error("Google token audience is not allowed."), { status: 401 });
  }
  if (!["accounts.google.com", "https://accounts.google.com"].includes(payload.iss)) {
    throw Object.assign(new Error("Google token issuer is invalid."), { status: 401 });
  }
  if (Number(payload.exp || 0) * 1000 <= Date.now()) {
    throw Object.assign(new Error("Google token has expired."), { status: 401 });
  }
  if (payload.email_verified !== "true" && payload.email_verified !== true) {
    throw Object.assign(new Error("Google account email must be verified."), { status: 401 });
  }
  if (!payload.sub || !payload.email) {
    throw Object.assign(new Error("Google token is missing required identity details."), { status: 401 });
  }
  return payload;
}

async function googleMobile(req, res, next) {
  try {
    const profile = await verifyGoogleIdToken(req.body?.id_token || req.body?.idToken);
    const existing = await sellerRepository.findSellerByGoogleSub(profile.sub);
    const seller = await sellerRepository.upsertGoogleSeller({
      googleSub: profile.sub,
      email: profile.email,
      fullName: profile.name || profile.email,
      profileImageUrl: profile.picture || ""
    });
    await auditService.recordAuditLog({
      actorType: "seller",
      actorId: seller.id,
      action: existing ? "seller_mobile_login" : "seller_mobile_first_login",
      entityType: "marketplace_seller",
      entityId: seller.id,
      metadata: { email: seller.email }
    });
    return res.json({
      token: signMobileSellerToken(seller),
      seller: publicSeller(seller),
      redirect_to: sellerDestination(seller)
    });
  } catch (error) {
    next(error);
  }
}

function googleCallback(req, res, next) {
  console.log("Seller Google callback reached");
  passport.authenticate("google", (error, seller) => {
    if (error) {
      console.error("Seller Google authentication failed", {
        code: error.code || "",
        status: error.status || "",
        message: error.message || "Google authentication failed"
      });
      return res.redirect("/sell/login.html?error=google_config");
    }
    if (!seller) return res.redirect("/sell/login.html?error=google");
    const redirectTarget = sellerDestination(seller);
    req.session.regenerate((regenerateError) => {
      if (regenerateError) return next(regenerateError);
      req.logIn(seller, (loginError) => {
        if (loginError) return next(loginError);
        req.session.save((saveError) => {
          if (saveError) return next(saveError);
          console.log("Seller Google session saved", {
            sellerId: seller.id,
            sessionId: req.sessionID,
            hasPassportSession: Boolean(req.session?.passport?.user),
            redirectTarget
          });
          return res.redirect(redirectTarget);
        });
      });
    });
  })(req, res, next);
}

function me(req, res) {
  if (!req.isAuthenticated?.() || !req.user) {
    return res.json({ authenticated: false, seller: null });
  }
  return res.json({ authenticated: true, seller: publicSeller(req.user) });
}

function status(req, res) {
  const seller = req.isAuthenticated?.() ? req.user : null;
  console.log("Seller auth/status", {
    authenticated: Boolean(seller),
    sellerId: seller?.id || null,
    sessionId: req.sessionID,
    hasPassportSession: Boolean(req.session?.passport?.user),
    redirectTarget: seller ? sellerDestination(seller) : "/api/marketplace/auth/google"
  });
  return res.json({
    authenticated: Boolean(seller),
    onboarding_complete: Boolean(seller?.onboarding_complete),
    seller_status: seller?.seller_status || null,
    redirect_to: seller ? sellerDestination(seller) : "/api/marketplace/auth/google"
  });
}

function logout(req, res, next) {
  const seller = req.user;
  req.logout((logoutError) => {
    if (logoutError) return next(logoutError);
    req.session.destroy(async (destroyError) => {
      if (destroyError) return next(destroyError);
      res.clearCookie("habesha_marketplace_seller.sid", {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/"
      });
      if (seller?.id) {
        await auditService.recordAuditLog({
          actorType: "seller",
          actorId: seller.id,
          action: "seller_logout",
          entityType: "marketplace_seller",
          entityId: seller.id,
          metadata: {}
        });
      }
      return res.json({ message: "Logged out successfully." });
    });
  });
}

module.exports = { googleStart, googleCallback, googleMobile, me, status, logout, publicSeller };
