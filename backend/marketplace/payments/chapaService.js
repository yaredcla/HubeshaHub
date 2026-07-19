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

function normalizeChapaText(value, fallback, maxLength) {
  const text = String(value || fallback)
    .replace(/\s+/g, " ")
    .trim();
  return (text || fallback).slice(0, maxLength);
}

function extractProviderError(payload) {
  if (!payload) return "Chapa request failed.";
  if (typeof payload === "string") return payload;
  if (typeof payload.message === "string") return payload.message;
  if (typeof payload.error === "string") return payload.error;
  if (payload.error && typeof payload.error.message === "string") return payload.error.message;
  if (payload.data && typeof payload.data.message === "string") return payload.data.message;
  if (payload.message && typeof payload.message === "object") {
    const messages = [];
    for (const [field, value] of Object.entries(payload.message)) {
      if (Array.isArray(value)) {
        for (const item of value) {
          if (typeof item === "string") messages.push(`${field}: ${item}`);
        }
      } else if (typeof value === "string") {
        messages.push(`${field}: ${value}`);
      }
    }
    if (messages.length) return messages.join("; ");
  }
  return "Chapa rejected the payment request.";
}

function providerStatusToAppStatus(status) {
  if (status === 400 || status === 422) return status;
  if (status === 401 || status === 403) return 503;
  return 502;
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
      const providerMessage = extractProviderError(body);
      const error = new Error(providerMessage);
      error.status = providerStatusToAppStatus(res.status);
      error.providerHttpStatus = res.status;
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
  const listingCount = Number(payment.listing_count || 1);
  const title = normalizeChapaText("Habesha Hub", "Habesha Hub", 16);
  const description = normalizeChapaText(
    `Payment for ${listingCount} marketplace listing${listingCount === 1 ? "" : "s"}`,
    "Marketplace listing payment",
    100
  );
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
      title,
      description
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
  if (process.env.NODE_ENV !== "production") {
    console.log("[marketplace-payment] chapa initialize payload", {
      amount: payload.amount,
      currency: payload.currency,
      email: payload.email,
      first_name: payload.first_name,
      last_name: payload.last_name,
      tx_ref: payload.tx_ref,
      callback_url: payload.callback_url,
      return_url: payload.return_url,
      customization: payload.customization,
      listing_count: listingCount
    });
  }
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

module.exports = { txRef, initializeTransaction, verifyTransaction, verifyWebhookSignature, webhookFingerprint, configStatus, extractProviderError };
