const paymentService = require("../services/paymentService");
const feePlanService = require("../services/feePlanService");

function devPaymentLog(message, data = {}) {
  if (process.env.NODE_ENV === "production") return;
  console.log(`[marketplace-payment] ${message}`, data);
}

async function activeFeePlans(req, res, next) {
  try { res.json(await feePlanService.listActiveFeePlans()); } catch (error) { next(error); }
}

async function initialize(req, res, next) {
  try {
    devPaymentLog("initialize single requested", { route: req.originalUrl, seller_id: req.seller.id, listing_count: 1 });
    const result = await paymentService.initializeListingPayment(req.seller.id, req.params.id, req.body.fee_plan_id);
    devPaymentLog("initialize single completed", { transaction_reference: result.transaction_reference, listing_count: result.listing_count, reused: Boolean(result.reused) });
    res.status(result.reused ? 200 : 201).json(result);
  } catch (error) {
    devPaymentLog("initialize single failed", { status: error.status || 500, message: error.message, code: error.code || "" });
    next(error);
  }
}

async function initializeBatch(req, res, next) {
  try {
    const listingCount = Array.isArray(req.body.listing_ids) ? req.body.listing_ids.length : 0;
    devPaymentLog("initialize batch requested", { route: req.originalUrl, seller_id: req.seller.id, listing_count: listingCount });
    const result = await paymentService.initializeListingBatchPayment(req.seller.id, req.body.listing_ids, req.body.fee_plan_id);
    devPaymentLog("initialize batch completed", { transaction_reference: result.transaction_reference, listing_count: result.listing_count, reused: Boolean(result.reused) });
    res.status(result.reused ? 200 : 201).json(result);
  } catch (error) {
    devPaymentLog("initialize batch failed", { status: error.status || 500, message: error.message, code: error.code || "" });
    next(error);
  }
}

async function status(req, res, next) {
  try { res.json(await paymentService.paymentStatus(req.params.transactionReference, req.seller.id)); } catch (error) { next(error); }
}

async function verify(req, res, next) {
  try {
    devPaymentLog("verify requested", { route: req.originalUrl, seller_id: req.seller.id, transaction_reference: req.params.transactionReference });
    res.json(await paymentService.verifyPayment(req.params.transactionReference, req.seller.id));
  } catch (error) {
    devPaymentLog("verify failed", { status: error.status || 500, message: error.message, code: error.code || "", transaction_reference: req.params.transactionReference });
    next(error);
  }
}

async function sellerPayments(req, res, next) {
  try { res.json(await paymentService.listSellerPayments(req.seller.id, req.query)); } catch (error) { next(error); }
}

async function webhook(req, res, next) {
  try {
    res.json(await paymentService.processWebhook(req.body, req.headers));
  } catch (error) {
    next(error);
  }
}

module.exports = { activeFeePlans, initialize, initializeBatch, status, verify, sellerPayments, webhook };
