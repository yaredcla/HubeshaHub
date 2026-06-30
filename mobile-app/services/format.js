export function money(value) {
  return `${Number(value || 0).toLocaleString()} ETB`;
}

export function variantLabel(variant) {
  if (!variant) return "";
  return [variant.name, variant.sku ? `SKU: ${variant.sku}` : ""].filter(Boolean).join(" | ");
}

export function variantPrice(product, variant) {
  return Math.max(Number(product?.price || 0) + Number(variant?.price_adjustment || 0), 0);
}
