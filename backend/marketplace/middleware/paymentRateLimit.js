const rateLimit = require("express-rate-limit");

function retrySeconds(req) {
  const resetTime = req.rateLimit?.resetTime?.getTime?.() || 0;
  if (!resetTime) return 60;
  return Math.max(Math.ceil((resetTime - Date.now()) / 1000), 1);
}

function paymentLimit({ windowMs, max, message, keySuffix }) {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => `${req.seller?.id || "authenticated-seller"}:${keySuffix(req)}`,
    handler: (req, res) => {
      const retry_after_seconds = retrySeconds(req);
      res.set("Retry-After", String(retry_after_seconds));
      res.status(429).json({
        error: "Too many payment attempts",
        message,
        retry_after_seconds
      });
    }
  });
}

const paymentInitializeLimiter = paymentLimit({
  windowMs: 5 * 60 * 1000,
  max: 10,
  message: "Too many payment attempts. Please wait before trying again.",
  keySuffix: () => "payment-initialize"
});

const paymentVerifyLimiter = paymentLimit({
  windowMs: 5 * 60 * 1000,
  max: 20,
  message: "Too many payment verification attempts. Please wait before trying again.",
  keySuffix: (req) => `payment-verify:${req.params.transactionReference || ""}`
});

module.exports = { paymentInitializeLimiter, paymentVerifyLimiter };
