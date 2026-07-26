const rateLimit = require("express-rate-limit");

const aiProductSearchLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: Number(process.env.AI_PRODUCT_SEARCH_RATE_LIMIT_PER_MINUTE || 20),
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    const resetTime = req.rateLimit?.resetTime?.getTime?.() || 0;
    const retry_after_seconds = resetTime ? Math.max(Math.ceil((resetTime - Date.now()) / 1000), 1) : 60;
    res.set("Retry-After", String(retry_after_seconds));
    res.status(429).json({
      message: "Too many AI searches. Please wait a moment and try again.",
      retry_after_seconds
    });
  }
});

const buyerAiAssistantLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: Number(process.env.AI_BUYER_ASSISTANT_RATE_LIMIT_PER_MINUTE || 12),
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    const resetTime = req.rateLimit?.resetTime?.getTime?.() || 0;
    const retry_after_seconds = resetTime ? Math.max(Math.ceil((resetTime - Date.now()) / 1000), 1) : 60;
    res.set("Retry-After", String(retry_after_seconds));
    res.status(429).json({
      message: "Too many assistant messages. Please wait a moment and try again.",
      retry_after_seconds
    });
  }
});

module.exports = { aiProductSearchLimiter, buyerAiAssistantLimiter };
