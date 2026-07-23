const paymentRepository = require("../repositories/paymentRepository");

function normalizePlan(body = {}) {
  return {
    name: String(body.name || "Listing publishing fee").trim().slice(0, 160),
    description: String(body.description || "").trim().slice(0, 1000),
    price_etb: Number(body.price_etb),
    duration_days: Number(body.duration_days || 30),
    listing_limit: 1,
    is_featured_plan: body.is_featured_plan === true || body.is_featured_plan === "true",
    is_active: body.is_active !== false && body.is_active !== "false"
  };
}

function validatePlan(data) {
  if (!data.name) throw Object.assign(new Error("Plan name is required."), { status: 400 });
  if (!Number.isFinite(data.price_etb) || data.price_etb <= 0) throw Object.assign(new Error("Plan price must be positive."), { status: 400 });
  if (!Number.isInteger(data.duration_days) || data.duration_days <= 0) throw Object.assign(new Error("Duration days must be a positive integer."), { status: 400 });
  if (!Number.isInteger(data.listing_limit) || data.listing_limit <= 0) throw Object.assign(new Error("Listing limit must be a positive integer."), { status: 400 });
}

async function listFeePlans() {
  return paymentRepository.listFeePlansWithUsage();
}

async function listActiveFeePlans() {
  return paymentRepository.listActiveFeePlans();
}

async function getActiveFeePlan() {
  return paymentRepository.getActiveFeePlan();
}

async function createFeePlan(body) {
  const data = normalizePlan(body);
  validatePlan(data);
  return paymentRepository.createFeePlan(data);
}

async function updateFeePlan(id, body) {
  const data = normalizePlan(body);
  validatePlan(data);
  return paymentRepository.updateFeePlan(id, data);
}

async function deleteFeePlan(id) {
  return paymentRepository.deleteOrDeactivateFeePlan(id);
}

module.exports = { listFeePlans, listActiveFeePlans, getActiveFeePlan, createFeePlan, updateFeePlan, deleteFeePlan };
