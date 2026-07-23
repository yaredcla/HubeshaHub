const paymentRepository = require("../repositories/paymentRepository");
const listingRepository = require("../repositories/listingRepository");
const sellerRepository = require("../repositories/sellerRepository");
const auditService = require("./auditService");
const chapaService = require("../payments/chapaService");
const notificationService = require("./notificationService");
const aiProductSearchService = require("./aiProductSearchService");
const { parsePagination, cleanSearch } = require("../validators/query");

function devPaymentLog(message, data = {}) {
  if (process.env.NODE_ENV === "production") return;
  console.log(`[marketplace-payment] ${message}`, data);
}

function listingPaymentContract() {
  return {
    owner: "system",
    permissions: ["record_payment_attempt", "verify_payment"],
    providerIntegrated: true,
    enabled: true
  };
}

async function initializeListingPayment(sellerId, listingId, feePlanId) {
  return initializeListingBatchPayment(sellerId, [listingId], feePlanId);
}

async function initializeListingBatchPayment(sellerId, listingIds, feePlanId) {
  if (!chapaService.configStatus().secretConfigured) {
    throw Object.assign(new Error("Chapa payment is not configured yet."), {
      status: 503,
      publicError: "Payment service unavailable",
      code: "CHAPA_NOT_CONFIGURED"
    });
  }
  const selectedListingIds = [...new Set((listingIds || []).map(String).filter(Boolean))];
  if (!selectedListingIds.length) throw Object.assign(new Error("Select at least one listing to pay for."), { status: 400 });
  if (selectedListingIds.length !== 1) throw Object.assign(new Error("Pay the listing fee for one listing at a time."), { status: 400 });
  const [seller, listing, feePlan] = await Promise.all([
    sellerRepository.findSellerById(sellerId),
    listingRepository.getSellerListing(sellerId, selectedListingIds[0]),
    feePlanId ? paymentRepository.getFeePlan(feePlanId, true) : paymentRepository.getActiveFeePlan()
  ]);
  if (!seller) throw Object.assign(new Error("Seller not found."), { status: 404 });
  if (!feePlan) throw Object.assign(new Error("Listing fee is not configured yet."), { status: 400 });
  if (!listing) throw Object.assign(new Error("Listing not found."), { status: 404 });
  if (Number(feePlan.listing_limit || 0) > 0 && selectedListingIds.length > Number(feePlan.listing_limit)) {
    throw Object.assign(new Error(`This listing fee allows up to ${feePlan.listing_limit} listing(s).`), { status: 400 });
  }
  const reusable = await paymentRepository.findReusablePendingBatch({ sellerId, listingIds: selectedListingIds });
  if (reusable) {
    return {
      checkout_url: reusable.checkout_url,
      transaction_reference: reusable.transaction_reference,
      payment_status: reusable.payment_status,
      listing_count: reusable.listing_count,
      total_amount_etb: reusable.total_amount_etb,
      reused: true
    };
  }
  const reference = chapaService.txRef();
  const batch = await paymentRepository.createPendingBatchPayment({
    sellerId,
    listingIds: selectedListingIds,
    feePlan,
    reference
  });
  let chapa;
  try {
    devPaymentLog("calling chapa initialize", {
      transaction_reference: reference,
      listing_count: batch.listing_count,
      amount_etb: Number(batch.total_amount_etb),
      callback_configured: Boolean(chapaService.configStatus().callbackUrl),
      return_configured: Boolean(chapaService.configStatus().returnUrl)
    });
    chapa = await chapaService.initializeTransaction({
      payment: {
        ...batch,
        amount_etb: batch.total_amount_etb,
        description: `${batch.listing_count} listing${batch.listing_count === 1 ? "" : "s"}`,
        batch_id: batch.id
      },
      seller,
      listing: batch.listings?.[0] || listing,
      feePlan
    });
  } catch (error) {
    devPaymentLog("chapa initialize failed", {
      transaction_reference: reference,
      status: error.status || 500,
      message: error.message,
      code: error.code || ""
    });
    await paymentRepository.markBatchFailed(reference, {
      providerStatus: "initialize_failed",
      providerResponse: error.providerResponse || {},
      failureReason: error.message
    });
    throw error;
  }
  const checkoutUrl = chapa.data?.checkout_url || chapa.data?.checkoutUrl || chapa.checkout_url || "";
  if (!/^https:\/\/.+/i.test(checkoutUrl)) {
    devPaymentLog("chapa initialize missing checkout url", { transaction_reference: reference });
    await paymentRepository.markBatchFailed(reference, {
      providerStatus: "missing_checkout_url",
      providerResponse: chapa,
      failureReason: "Chapa did not return a valid checkout URL."
    });
    throw Object.assign(new Error("Chapa did not return a valid checkout URL."), { status: 502, publicError: "Payment initialization failed" });
  }
  await paymentRepository.updateBatchCheckoutUrl(batch.id, checkoutUrl, chapa);
  await auditService.recordAuditLog({
    actorType: "seller",
    actorId: sellerId,
    action: "chapa_batch_payment_initialized",
    entityType: "marketplace_listing_payment_batch",
    entityId: batch.id,
    metadata: { listing_ids: selectedListingIds, fee_plan_id: feePlanId, listing_count: batch.listing_count }
  });
  return { checkout_url: checkoutUrl, transaction_reference: reference, payment_status: "pending", listing_count: batch.listing_count, total_amount_etb: batch.total_amount_etb };
}

function assertVerified(payment, verification, amountField = "amount_etb") {
  if (!verification.ok) throw Object.assign(new Error("Payment is not successful yet."), { status: 409, verification });
  if (verification.reference !== payment.transaction_reference) throw Object.assign(new Error("Transaction reference mismatch."), { status: 409, verification });
  if (Number(verification.amount).toFixed(2) !== Number(payment[amountField]).toFixed(2)) throw Object.assign(new Error("Payment amount mismatch."), { status: 409, verification });
  if (verification.currency !== "ETB") throw Object.assign(new Error("Payment currency mismatch."), { status: 409, verification });
}

async function verifyPayment(reference, sellerId = null) {
  const batch = await paymentRepository.findBatchByReference(reference);
  if (batch) {
    if (sellerId && batch.seller_id !== sellerId) throw Object.assign(new Error("Payment not found."), { status: 404 });
    if (batch.payment_status === "successful" && batch.publication_processed_at) {
      return { payment_status: "successful", listing_status: "published", transaction_reference: reference, already_processed: true, listing_count: batch.listing_count };
    }
    const verification = await chapaService.verifyTransaction(reference);
    try {
      assertVerified(batch, verification, "total_amount_etb");
    } catch (error) {
      await paymentRepository.markBatchFailed(reference, { ...verification, failureReason: error.message }, verification.providerStatus === "cancelled" ? "cancelled" : "failed");
      const failedListingId = Array.isArray(batch.listings) ? batch.listings[0]?.id : "";
      await notificationService.createNotification({
        recipientType: "seller",
        recipientId: batch.seller_id,
        actorType: "system",
        type: "payment_failed",
        title: "Payment could not be verified",
        message: "Payment could not be verified. You can try again without creating a new listing.",
        linkUrl: failedListingId ? `/sell/edit-listing.html?id=${failedListingId}` : `/sell/listings.html`,
        entityType: "marketplace_listing_payment_batch",
        entityId: batch.id,
        priority: "high",
        eventKey: `listing-payment-failed-${batch.id}-${verification.providerStatus || "failed"}`
      });
      throw error;
    }
    const result = await paymentRepository.processSuccessfulBatchPayment(reference, verification);
    if (!result.alreadyProcessed) {
      await notificationService.createMany((result.listings || []).map((listing) => ({
        recipientType: "seller",
        recipientId: batch.seller_id,
        actorType: "system",
        type: "payment_successful",
        title: "Payment received",
        message: `Payment received. Your listing "${listing.title}" has been published successfully.`,
        linkUrl: `/sell/edit-listing.html?id=${listing.id}`,
        entityType: "marketplace_listing",
        entityId: listing.id,
        priority: "high",
        eventKey: `listing-payment-success-${listing.id}-${reference}`
      })));
      await aiProductSearchService.refreshPublishedListings((result.listings || []).map((listing) => listing.id));
    }
    await auditService.recordAuditLog({
      actorType: "system",
      actorId: null,
      action: result.alreadyProcessed ? "batch_payment_verification_rechecked" : "batch_listings_published_after_verified_payment",
      entityType: "marketplace_listing_payment_batch",
      entityId: batch.id,
      metadata: { transaction_reference: reference, listing_count: batch.listing_count }
    });
    return {
      payment_status: "successful",
      listing_status: "published",
      transaction_reference: reference,
      published: Boolean(result.published),
      already_processed: Boolean(result.alreadyProcessed),
      listing_count: batch.listing_count
    };
  }

  const payment = await paymentRepository.findPaymentByReference(reference);
  if (!payment) throw Object.assign(new Error("Payment not found."), { status: 404 });
  if (sellerId && payment.seller_id !== sellerId) throw Object.assign(new Error("Payment not found."), { status: 404 });
  if (payment.payment_status === "successful" && payment.publication_processed_at) {
    return { payment_status: "successful", listing_status: "published", transaction_reference: reference, already_processed: true };
  }
  const verification = await chapaService.verifyTransaction(reference);
  try {
    assertVerified(payment, verification);
  } catch (error) {
    await paymentRepository.markPaymentFailed(reference, { ...verification, failureReason: error.message }, verification.providerStatus === "cancelled" ? "cancelled" : "failed");
    await notificationService.createNotification({
      recipientType: "seller",
      recipientId: payment.seller_id,
      actorType: "system",
      type: "payment_failed",
      title: "Payment could not be verified",
      message: "Payment could not be verified. You can try again without creating a new listing.",
      linkUrl: `/sell/listing-payment.html?id=${payment.listing_id}`,
      entityType: "marketplace_listing",
      entityId: payment.listing_id,
      priority: "high",
      eventKey: `listing-payment-failed-${payment.id}-${verification.providerStatus || "failed"}`
    });
    throw error;
  }
  const result = await paymentRepository.processSuccessfulPayment(reference, verification);
  if (!result.alreadyProcessed && result.listing) {
    await notificationService.createNotification({
      recipientType: "seller",
      recipientId: payment.seller_id,
      actorType: "system",
      type: "payment_successful",
      title: "Payment received",
      message: `Payment received. Your listing "${result.listing.title}" has been published successfully.`,
      linkUrl: `/sell/edit-listing.html?id=${result.listing.id}`,
      entityType: "marketplace_listing",
      entityId: result.listing.id,
      priority: "high",
      eventKey: `listing-payment-success-${result.listing.id}-${reference}`
    });
    await aiProductSearchService.refreshPublishedListings([result.listing.id]);
  }
  await auditService.recordAuditLog({ actorType: "system", actorId: null, action: result.alreadyProcessed ? "payment_verification_rechecked" : "listing_published_after_verified_payment", entityType: "marketplace_listing_payment", entityId: payment.id, metadata: { listing_id: payment.listing_id, transaction_reference: reference } });
  return { payment_status: "successful", listing_status: result.listing?.status || "published", transaction_reference: reference, published: Boolean(result.published), already_processed: Boolean(result.alreadyProcessed) };
}

async function paymentStatus(reference, sellerId) {
  const batch = await paymentRepository.findBatchByReference(reference);
  if (batch) {
    if (batch.seller_id !== sellerId) throw Object.assign(new Error("Payment not found."), { status: 404 });
    if (batch.payment_status === "pending") {
      try {
        return await verifyPayment(reference, sellerId);
      } catch {
        return { payment_status: "pending", listing_status: "payment_pending", transaction_reference: reference, listing_count: batch.listing_count };
      }
    }
    return { payment_status: batch.payment_status, listing_status: batch.payment_status === "successful" ? "published" : "", transaction_reference: reference, failure_reason: batch.failure_reason || "", listing_count: batch.listing_count };
  }

  const payment = await paymentRepository.findPaymentByReference(reference);
  if (!payment || payment.seller_id !== sellerId) throw Object.assign(new Error("Payment not found."), { status: 404 });
  if (payment.payment_status === "pending") {
    try {
      return await verifyPayment(reference, sellerId);
    } catch {
      return { payment_status: "pending", listing_status: payment.listing_status, transaction_reference: reference };
    }
  }
  return { payment_status: payment.payment_status, listing_status: payment.listing_status, transaction_reference: reference, failure_reason: payment.failure_reason || "" };
}

async function listSellerPayments(sellerId, query) {
  return paymentRepository.listSellerPayments({ sellerId, status: cleanSearch(query.status), ...parsePagination(query) });
}

async function listAdminPayments(query) {
  return paymentRepository.listAdminPayments(query);
}

async function getAdminPayment(id) {
  return await paymentRepository.getAdminPayment(id) || await paymentRepository.getAdminBatchPayment(id);
}

async function verifyAdminPayment(id) {
  const payment = await getAdminPayment(id);
  if (!payment) throw Object.assign(new Error("Payment not found."), { status: 404 });
  return verifyPayment(payment.transaction_reference);
}

async function processWebhook(rawBody, headers) {
  const signature = headers["chapa-signature"] || headers["x-chapa-signature"];
  const valid = chapaService.verifyWebhookSignature(rawBody, signature);
  let payload = {};
  try { payload = JSON.parse(rawBody.toString("utf8")); } catch {}
  const reference = payload.tx_ref || payload.trx_ref || payload.data?.tx_ref || payload.data?.trx_ref || "";
  const event = await paymentRepository.recordWebhookEvent({
    fingerprint: chapaService.webhookFingerprint(rawBody, reference),
    reference,
    signatureValid: valid,
    payload
  });
  if (!event) return { duplicate: true };
  if (!valid) {
    await paymentRepository.updateWebhookEvent(event.id, "rejected", "Invalid signature");
    throw Object.assign(new Error("Invalid webhook signature."), { status: 401 });
  }
  try {
    if (reference) await verifyPayment(reference);
    await paymentRepository.updateWebhookEvent(event.id, "processed");
    return { processed: true };
  } catch (error) {
    await paymentRepository.updateWebhookEvent(event.id, "failed", error.message);
    return { processed: false };
  }
}

module.exports = {
  listingPaymentContract,
  initializeListingPayment,
  initializeListingBatchPayment,
  verifyPayment,
  paymentStatus,
  listSellerPayments,
  listAdminPayments,
  getAdminPayment,
  verifyAdminPayment,
  processWebhook
};
