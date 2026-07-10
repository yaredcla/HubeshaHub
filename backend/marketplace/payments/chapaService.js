const crypto = require("crypto");

const CHAPA_BASE_URL = "https://api.chapa.co/v1";

function assertChapaReady() {
  if (!process.env.CHAPA_SECRET_KEY) {
    const error = new Error("Chapa payment is not configured yet.");
    error.status = 503;
    error.code = "CHAPA_NOT_CONFIGURED";
    error.publicError = "Payment service unavailable";
    throw error;
  }
}

function txRef() {
  return `HH-MKT-${Date.now()}-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;
}

async function chapaFetch(path, options = {}) {
  assertChapaReady();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(`${CHAPA_BASE_URL}${path}`, {
      ...options,
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${process.env.CHAPA_SECRET_KEY}`,
        "Content-Type": "application/json",
        ...(options.headers || {})
      }
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      const providerMessage = body.message || body.error || body.data?.message || "Chapa request failed.";
      const error = new Error(providerMessage);
      error.status = 502;
      error.publicError = "Payment initialization failed";
      error.providerResponse = body;
      throw error;
    }
    return body;
  } finally {
    clearTimeout(timeout);
  }
}

async function initializeTransaction({ payment, seller, listing, feePlan }) {
  const title = listing?.title || payment.description || `${payment.listing_count || 1} Habesha Hub listing(s)`;
  const paymentId = payment.id;
  const baseUrl = process.env.APP_BASE_URL || process.env.RENDER_EXTERNAL_URL || "http://localhost:3000";
  const returnUrl = process.env.MARKETPLACE_PAYMENT_RETURN_URL || `${baseUrl}/sell/payment-success.html`;
  const callbackUrl = process.env.MARKETPLACE_PAYMENT_CALLBACK_URL || `${baseUrl}/api/marketplace/payments/webhooks/chapa`;
  const cancelUrl = process.env.MARKETPLACE_PAYMENT_CANCEL_URL || `${baseUrl}/sell/payment-failed.html`;
  const payload = {
    amount: String(payment.amount_etb),
    currency: "ETB",
    email: seller.email,
    first_name: seller.full_name || seller.business_name || "Habesha",
    last_name: "Seller",
    phone_number: seller.phone_number || "",
    tx_ref: payment.transaction_reference,
    callback_url: callbackUrl,
    return_url: `${returnUrl}?tx_ref=${encodeURIComponent(payment.transaction_reference)}`,
    customization: {
      title: "Habesha Hub Listing Fee",
      description: `${feePlan.name} for ${title}`
    },
    meta: {
      payment_id: paymentId,
      listing_id: listing?.id || "",
      batch_id: payment.batch_id || (payment.listing_count ? payment.id : ""),
      seller_id: seller.id,
      fee_plan_id: feePlan.id,
      cancel_url: cancelUrl
    }
  };
  return chapaFetch("/transaction/initialize", { method: "POST", body: JSON.stringify(payload) });
}

async function verifyTransaction(reference) {
  const body = await chapaFetch(`/transaction/verify/${encodeURIComponent(reference)}`, { method: "GET" });
  const data = body.data || {};
  return {
    ok: String(body.status || "").toLowerCase() === "success" && String(data.status || "").toLowerCase() === "success",
    reference: data.tx_ref || reference,
    amount: Number(data.amount),
    currency: data.currency || "",
    providerStatus: data.status || body.status || "",
    providerResponse: body
  };
}

function verifyWebhookSignature(rawBody, signature) {
  if (!process.env.CHAPA_WEBHOOK_SECRET) return false;
  const expected = crypto.createHmac("sha256", process.env.CHAPA_WEBHOOK_SECRET).update(rawBody).digest("hex");
  if (!signature || Buffer.byteLength(signature) !== Buffer.byteLength(expected)) return false;
  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature));
}

function webhookFingerprint(rawBody, reference = "") {
  return crypto.createHash("sha256").update(`${reference}:${rawBody}`).digest("hex");
}

function configStatus() {
  const baseUrl = process.env.APP_BASE_URL || process.env.RENDER_EXTERNAL_URL || "http://localhost:3000";
  return {
    secretConfigured: Boolean(process.env.CHAPA_SECRET_KEY),
    webhookSecretConfigured: Boolean(process.env.CHAPA_WEBHOOK_SECRET),
    callbackUrl: process.env.MARKETPLACE_PAYMENT_CALLBACK_URL || `${baseUrl}/api/marketplace/payments/webhooks/chapa`,
    returnUrl: process.env.MARKETPLACE_PAYMENT_RETURN_URL || `${baseUrl}/sell/payment-success.html`,
    cancelUrl: process.env.MARKETPLACE_PAYMENT_CANCEL_URL || `${baseUrl}/sell/payment-failed.html`,
    appBaseUrl: baseUrl
  };
}

module.exports = { txRef, initializeTransaction, verifyTransaction, verifyWebhookSignature, webhookFingerprint, configStatus };
