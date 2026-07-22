const session = require("express-session");
const PgSession = require("connect-pg-simple")(session);
const passport = require("passport");
const jwt = require("jsonwebtoken");
const GoogleStrategy = require("passport-google-oauth20").Strategy;
const { pool } = require("../../config/db");
const sellerRepository = require("../repositories/sellerRepository");
const auditService = require("../services/auditService");

function googleAuthConfigured() {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.GOOGLE_CALLBACK_URL);
}

function mobileJwtSecret() {
  return process.env.MOBILE_SELLER_JWT_SECRET || process.env.JWT_SECRET || "development-mobile-seller-secret-change-me";
}

function signMobileSellerToken(seller) {
  return jwt.sign(
    { sub: seller.id, role: "seller", type: "seller" },
    mobileJwtSecret(),
    { expiresIn: process.env.MOBILE_SELLER_JWT_EXPIRES_IN || "14d" }
  );
}

async function getSellerFromMobileToken(token) {
  const payload = jwt.verify(token, mobileJwtSecret());
  if (payload.role !== "seller" || payload.type !== "seller" || !payload.sub) return null;
  return sellerRepository.findSellerById(payload.sub);
}

function configureSellerPassport() {
  passport.serializeUser((seller, done) => done(null, seller.id));
  passport.deserializeUser(async (id, done) => {
    try {
      done(null, await sellerRepository.findSellerById(id));
    } catch (error) {
      done(error);
    }
  });

  if (!googleAuthConfigured()) return passport;

  passport.use(new GoogleStrategy(
    {
      clientID: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
      callbackURL: process.env.GOOGLE_CALLBACK_URL,
      scope: ["openid", "email", "profile"]
    },
    async (accessToken, refreshToken, profile, done) => {
      try {
        const email = profile.emails?.[0]?.value;
        if (!email) return done(null, false, { message: "Google account email is required." });
        const existing = await sellerRepository.findSellerByGoogleSub(profile.id);
        const seller = await sellerRepository.upsertGoogleSeller({
          googleSub: profile.id,
          email,
          fullName: profile.displayName || email,
          profileImageUrl: profile.photos?.[0]?.value || ""
        });
        await auditService.recordAuditLog({
          actorType: "seller",
          actorId: seller.id,
          action: existing ? "seller_login" : "seller_first_login",
          entityType: "marketplace_seller",
          entityId: seller.id,
          metadata: { email: seller.email }
        });
        return done(null, seller);
      } catch (error) {
        return done(error);
      }
    }
  ));

  return passport;
}

function sellerSessionMiddleware() {
  if (!process.env.SELLER_SESSION_SECRET) {
    console.warn("SELLER_SESSION_SECRET is not set. Seller sessions will fail until it is configured.");
  }
  const isProduction = process.env.NODE_ENV === "production";

  return session({
    store: new PgSession({
      pool,
      tableName: "seller_sessions",
      createTableIfMissing: false
    }),
    name: "habesha_marketplace_seller.sid",
    secret: process.env.SELLER_SESSION_SECRET || "development-seller-session-secret-change-me",
    proxy: isProduction,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: {
      httpOnly: true,
      secure: isProduction,
      sameSite: "lax",
      path: "/",
      maxAge: 1000 * 60 * 60 * 24 * 14
    }
  });
}

function validateGoogleAuthConfig(req, res, next) {
  if (!googleAuthConfigured()) {
    return res.status(503).json({
      message: "Google seller authentication is not configured yet. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and GOOGLE_CALLBACK_URL."
    });
  }
  return next();
}

function sellerAuthStack() {
  const sellerPassport = configureSellerPassport();
  return [sellerSessionMiddleware(), sellerPassport.initialize(), sellerPassport.session()];
}

module.exports = {
  passport,
  sellerAuthStack,
  validateGoogleAuthConfig,
  googleAuthConfigured,
  signMobileSellerToken,
  getSellerFromMobileToken
};
