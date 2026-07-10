const paymentService = require("../services/paymentService");
const feePlanService = require("../services/feePlanService");

async function activeFeePlans(req, res, next) {
  try { res.json(await feePlanService.listActiveFeePlans()); } catch (error) { next(error); }
}

async function initialize(req, res, next) {
  try { res.status(201).json(await paymentService.initializeListingPayment(req.seller.id, req.params.id, req.body.fee_plan_id)); } catch (error) { next(error); }
}

async function initializeBatch(req, res, next) {
  try { res.status(201).json(await paymentService.initializeListingBatchPayment(req.seller.id, req.body.listing_ids, req.body.fee_plan_id)); } catch (error) { next(error); }
}

async function status(req, res, next) {
  try { res.json(await paymentService.paymentStatus(req.params.transactionReference, req.seller.id)); } catch (error) { next(error); }
}

async function verify(req, res, next) {
  try { res.json(await paymentService.verifyPayment(req.params.transactionReference, req.seller.id)); } catch (error) { next(error); }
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
