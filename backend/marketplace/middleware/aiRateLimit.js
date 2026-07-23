const rateLimit = require("express-rate-limit");

const aiListingLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: Number(process.env.AI_LISTING_RATE_LIMIT_MAX || 10),
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    const resetTime = req.rateLimit?.resetTime?.getTime?.() || 0;
    const retry_after_seconds = resetTime ? Math.max(Math.ceil((resetTime - Date.now()) / 1000), 1) : 60;
    res.set("Retry-After", String(retry_after_seconds));
    res.status(429).json({
      message: "Too many AI requests. Please wait a moment and try again.",
      retry_after_seconds
    });
  }
});

module.exports = { aiListingLimiter };
