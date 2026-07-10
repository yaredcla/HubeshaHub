const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const conditions = new Set(["new", "used", "refurbished"]);

function cleanText(value, maxLength) {
  return String(value || "").trim().replace(/\s+/g, " ").slice(0, maxLength);
}

function isUuid(value) {
  return uuidPattern.test(String(value || ""));
}

function parseMoney(value) {
  const normalized = String(value || "").replace(/,/g, "").trim();
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const number = Number(normalized);
  return Number.isFinite(number) ? number : null;
}

function parseInteger(value) {
  const number = Number(value);
  return Number.isInteger(number) ? number : null;
}

function validateListing(body = {}) {
  const data = {
    title: cleanText(body.title, 180),
    description: cleanText(body.description, 5000),
    category_id: cleanText(body.category_id, 80),
    condition: cleanText(body.condition || "new", 30),
    price_etb: parseMoney(body.price_etb),
    stock_quantity: parseInteger(body.stock_quantity),
    location: cleanText(body.location, 180),
    brand: cleanText(body.brand, 120)
  };
  const fields = {};
  if (!data.title) fields.title = "Title is required.";
  if (!data.description) fields.description = "Description is required.";
  if (!isUuid(data.category_id)) fields.category_id = "Valid category is required.";
  if (!conditions.has(data.condition)) fields.condition = "Invalid condition.";
  if (data.price_etb === null || data.price_etb <= 0) fields.price_etb = "Price must be a positive number.";
  if (data.stock_quantity === null || data.stock_quantity < 0) fields.stock_quantity = "Stock quantity must be 0 or higher.";
  if (!data.location) fields.location = "Location is required.";
  return { data, fields };
}

function validateVariant(body = {}) {
  const data = {
    label: cleanText(body.label, 160),
    sku: cleanText(body.sku, 80),
    price_adjustment_etb: parseMoney(body.price_adjustment_etb ?? 0),
    stock_quantity: parseInteger(body.stock_quantity ?? 0),
    is_active: body.is_active !== false && body.is_active !== "false"
  };
  const fields = {};
  if (!data.label) fields.label = "Variant label is required.";
  if (data.price_adjustment_etb === null) fields.price_adjustment_etb = "Price adjustment must be a valid number.";
  if (data.stock_quantity === null || data.stock_quantity < 0) fields.stock_quantity = "Variant stock must be 0 or higher.";
  return { data, fields };
}

function validateCategoryRequest(body = {}) {
  const data = {
    requested_name: cleanText(body.requested_name, 140),
    description: cleanText(body.description, 1000)
  };
  const fields = {};
  if (!data.requested_name) fields.requested_name = "Category name is required.";
  if (!data.description) fields.description = "Reason or description is required.";
  return { data, fields };
}

module.exports = { isUuid, validateListing, validateVariant, validateCategoryRequest };
