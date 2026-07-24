require("dotenv").config();

const express = require("express");
const path = require("path");
const fs = require("fs/promises");
const helmet = require("helmet");
const cors = require("cors");
const rateLimit = require("express-rate-limit");
const { query } = require("./config/db");
const { initializeDatabase } = require("./models/schema");
const { runMigrations } = require("./migrations/runner");
const { notFound, errorHandler } = require("./middleware/error");

const publicRoutes = require("./routes/public");
const authRoutes = require("./routes/auth");
const adminRoutes = require("./routes/admin");
const cartRoutes = require("./routes/carts");
const uploadRoutes = require("./routes/uploads");
const marketplaceRoutes = require("./marketplace");
const checkoutRoutes = require("./checkout/routes");
const { sellerAuthStack } = require("./marketplace/auth/sellerSession");
const chapaService = require("./marketplace/payments/chapaService");
const aiListingAssistantService = require("./marketplace/services/aiListingAssistantService");
const { googleAuthConfigured } = require("./marketplace/auth/sellerSession");

const app = express();
const PORT = process.env.PORT || 3000;
const API_BASE_URL = process.env.API_BASE_URL || process.env.RENDER_EXTERNAL_URL || `http://localhost:${PORT}`;
const PUBLIC_SITE_URL = (process.env.PUBLIC_SITE_URL || "https://hubeshahub.onrender.com").replace(/\/+$/, "");
const frontendPath = path.join(__dirname, "..", "frontend");

const publicHtmlPages = new Map([
  ["/", "index.html"],
  ["/index.html", "index.html"],
  ["/products.html", "products.html"],
  ["/product.html", "product.html"],
  ["/marketplace.html", "marketplace.html"],
  ["/marketplace-listing.html", "marketplace-listing.html"],
  ["/categories.html", "categories.html"],
  ["/contact.html", "contact.html"],
  ["/learn.html", "learn.html"],
  ["/cart.html", "cart.html"],
  ["/404.html", "404.html"]
]);

function escapeHtmlAttribute(value = "") {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function injectVerificationMeta(html) {
  const token = process.env.GOOGLE_SITE_VERIFICATION;
  if (!token || html.includes('name="google-site-verification"')) return html;
  const meta = `  <meta name="google-site-verification" content="${escapeHtmlAttribute(token)}">\n`;
  return html.replace("</head>", `${meta}</head>`);
}

async function sendSeoHtml(res, fileName, statusCode = 200) {
  const html = await fs.readFile(path.join(frontendPath, fileName), "utf8");
  res.status(statusCode).type("html").send(injectVerificationMeta(html));
}

app.set("trust proxy", 1);

if (!process.env.JWT_SECRET) {
  console.warn("JWT_SECRET is not set. Authentication will fail until it is configured.");
}

app.use(helmet({
  referrerPolicy: { policy: "strict-origin-when-cross-origin" },
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      imgSrc: ["'self'", "data:", "blob:", "https:", "https://i.ytimg.com", "https://i9.ytimg.com", "https://www.gstatic.com", "https://*.tawk.to", "https://tawk.to", "https://tawk.link", "https://cdn.jsdelivr.net", "https://s3.amazonaws.com"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com", "https://*.tawk.to", "https://tawk.to", "https://cdn.jsdelivr.net"],
      fontSrc: ["'self'", "https://fonts.gstatic.com", "https://*.tawk.to", "https://tawk.to"],
      scriptSrc: ["'self'", "https://www.youtube.com", "https://www.youtube-nocookie.com", "https://www.gstatic.com", "https://embed.tawk.to", "https://*.tawk.to", "https://tawk.to"],
      connectSrc: ["'self'", "https://www.youtube.com", "https://www.youtube-nocookie.com", "https://*.tawk.to", "https://tawk.to", "wss://*.tawk.to"],
      frameSrc: ["'self'", "https://www.youtube.com", "https://www.youtube-nocookie.com", "https://*.tawk.to", "https://tawk.to"],
      childSrc: ["'self'", "https://www.youtube.com", "https://www.youtube-nocookie.com", "https://*.tawk.to", "https://tawk.to"],
      workerSrc: ["'self'", "blob:", "https://*.tawk.to", "https://tawk.to"],
      mediaSrc: ["'self'", "https://*.tawk.to", "https://tawk.to"]
    }
  }
}));
app.use(cors());
app.use("/api/marketplace/payments/webhooks", express.raw({ type: "application/json", limit: "1mb" }), marketplaceRoutes.webhookRoutes);
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => req.path.startsWith("/api/marketplace/seller/payments")
    || /\/api\/marketplace\/seller\/listings\/[^/]+\/payments\/initialize$/.test(req.path),
  handler: (req, res) => {
    const resetTime = req.rateLimit?.resetTime?.getTime?.() || 0;
    const retry_after_seconds = resetTime ? Math.max(Math.ceil((resetTime - Date.now()) / 1000), 1) : 60;
    res.set("Retry-After", String(retry_after_seconds));
    res.status(429).json({
      error: "Too many requests",
      message: "Too many requests. Please try again later.",
      retry_after_seconds
    });
  }
}));
app.use("/api/marketplace", sellerAuthStack());

app.get("/health", (req, res) => {
  res.json({ status: "ok" });
});

app.use("/api", publicRoutes);
console.log("Public routes loaded");
app.use("/api/marketplace/auth", marketplaceRoutes.authRoutes);
app.use("/api/marketplace", marketplaceRoutes.publicRoutes);
app.use("/api/marketplace/seller", marketplaceRoutes.sellerRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/admin/marketplace", marketplaceRoutes.adminRoutes);
app.use("/api/admin", adminRoutes);
console.log("Admin routes loaded");
console.log("Marketplace routes loaded");
console.log("Notification routes loaded");
app.use("/api/carts", cartRoutes);
app.use("/api/checkout", checkoutRoutes);
app.use("/api/uploads", uploadRoutes);

app.use((req, res, next) => {
  if (req.path.startsWith("/admin/")
    || req.path.startsWith("/sell/")
    || req.path === "/cart.html"
    || req.path.includes("payment-")) {
    res.set("X-Robots-Tag", "noindex, nofollow");
  }
  next();
});

app.get([...publicHtmlPages.keys()], async (req, res, next) => {
  try {
    await sendSeoHtml(res, publicHtmlPages.get(req.path));
  } catch (error) {
    next(error);
  }
});

app.use(express.static(frontendPath));

app.get(["/admin", "/admin/", "/sell", "/sell/"], (req, res) => {
  const target = req.path.startsWith("/admin") ? "/admin/login.html" : "/sell/login.html";
  res.redirect(target);
});

app.get(["/admin/*", "/sell/*"], (req, res) => {
  sendSeoHtml(res, "404.html", 404).catch(() => res.status(404).send("Page not found"));
});

app.get("*", (req, res, next) => {
  if (req.path.startsWith("/api")) return next();
  return sendSeoHtml(res, "404.html", 404).catch(() => res.status(404).send("Page not found"));
});

app.use("/api", notFound);
app.use(errorHandler);

async function start() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is required.");
  }
  if (!process.env.JWT_SECRET) {
    throw new Error("JWT_SECRET is required.");
  }
  await query("SELECT 1");
  console.log("Database connected");
  await initializeDatabase();
  await runMigrations();
  app.listen(PORT, () => {
    const chapaConfig = chapaService.configStatus();
    const aiConfig = aiListingAssistantService.startupSummary();
    console.log("Express started");
    console.log(`Server running on port ${PORT}`);
    console.log(`Server running at http://localhost:${PORT}`);
    console.log(`API base URL: ${API_BASE_URL}`);
    console.log(`Public site URL: ${PUBLIC_SITE_URL}`);
    console.log(`Google site verification configured: ${process.env.GOOGLE_SITE_VERIFICATION ? "yes" : "no"}`);
    console.log(`Google seller auth configured: ${googleAuthConfigured() ? "yes" : "no"}`);
    console.log(`Google callback URL: ${process.env.GOOGLE_CALLBACK_URL || "(missing)"}`);
    console.log(`Chapa secret configured: ${chapaConfig.secretConfigured ? "yes" : "no"}`);
    console.log(`Chapa webhook secret configured: ${chapaConfig.webhookSecretConfigured ? "yes" : "no"}`);
    console.log(`AI listing assistant enabled: ${aiConfig.enabled ? "yes" : "no"}; provider: ${aiConfig.provider}; model: ${aiConfig.model}; key configured: ${aiConfig.configured ? "yes" : "no"}`);
    console.log(`Marketplace payment callback URL: ${chapaConfig.callbackUrl}`);
    console.log(`Marketplace payment return URL: ${chapaConfig.returnUrl}`);
    console.log(`Marketplace payment cancel URL: ${chapaConfig.cancelUrl}`);
    if (!chapaConfig.secretConfigured) console.warn("CHAPA_SECRET_KEY is missing; marketplace Chapa checkout will be disabled until configured.");
    if (!chapaConfig.webhookSecretConfigured) console.warn("CHAPA_WEBHOOK_SECRET is missing; Chapa webhooks will be rejected until configured.");
  });
}

if (require.main === module) {
  start().catch((error) => {
    console.error("Failed to start application:", error);
    process.exit(1);
  });
}

module.exports = { app, start };
