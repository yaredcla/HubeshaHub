const crypto = require("crypto");
const { pool } = require("../config/db");

function cleanText(value, maxLength) {
  return String(value || "").trim().replace(/\s+/g, " ").slice(0, maxLength);
}

function makeCode(prefix) {
  return `${prefix}-${new Date().getFullYear()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
}

async function uniqueCode(client, table, prefix) {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const code = makeCode(prefix);
    const exists = await client.query(`SELECT 1 FROM ${table} WHERE cart_code = $1`, [code]);
    if (exists.rowCount === 0) return code;
  }
  throw new Error("Could not generate unique Cart ID.");
}

function validateBuyer(body) {
  const buyer = {
    buyer_name: cleanText(body.buyer_name || body.customerName, 160),
    buyer_phone: cleanText(body.buyer_phone || body.customerPhone, 40),
    buyer_note: cleanText(body.buyer_note || body.note, 1000),
    client_submission_id: cleanText(body.client_submission_id, 120)
  };
  const fields = {};
  if (!buyer.buyer_name) fields.buyer_name = "Buyer name is required.";
  if (!buyer.buyer_phone) fields.buyer_phone = "Buyer phone is required.";
  if (!/^[+0-9()\-\s]{7,40}$/.test(buyer.buyer_phone)) fields.buyer_phone = "Valid buyer phone is required.";
  if (!buyer.client_submission_id) buyer.client_submission_id = crypto.randomUUID();
  return { buyer, fields };
}

async function getExistingSubmission(client, id) {
  const { rows } = await client.query("SELECT response FROM marketplace_checkout_submissions WHERE client_submission_id = $1", [id]);
  return rows[0]?.response || null;
}

async function normalizeFirstPartyItems(client, items, fields) {
  const productIds = items.map((item) => item.product_id || item.productId).filter(Boolean);
  const variantIds = items.map((item) => item.variant_id || item.variantId).filter(Boolean);
  if (!productIds.length) return [];
  const products = await client.query("SELECT id, name, price FROM products WHERE id = ANY($1::uuid[]) AND is_visible = TRUE", [productIds]);
  const productById = Object.fromEntries(products.rows.map((product) => [product.id, product]));
  const variants = variantIds.length ? await client.query("SELECT id, product_id, name, sku, price_adjustment, stock_status FROM product_variants WHERE id = ANY($1::uuid[]) AND is_active = TRUE", [variantIds]) : { rows: [] };
  const variantById = Object.fromEntries(variants.rows.map((variant) => [variant.id, variant]));
  return items.map((item, index) => {
    const productId = item.product_id || item.productId;
    const variantId = item.variant_id || item.variantId || null;
    const product = productById[productId];
    const quantity = Math.max(Number(item.quantity) || 0, 0);
    if (!product) fields[`items.${index}`] = "Habesha Hub product is unavailable.";
    if (!quantity) fields[`items.${index}.quantity`] = "Quantity must be at least 1.";
    const variant = variantId ? variantById[variantId] : null;
    if (variantId && (!variant || variant.product_id !== productId)) fields[`items.${index}.variant_id`] = "Variant does not match product.";
    if (variant?.stock_status === "out_of_stock") fields[`items.${index}.stock`] = "Selected variant is out of stock.";
    const unitPrice = Math.max(Number(product?.price || 0) + Number(variant?.price_adjustment || 0), 0);
    return { product, variant, quantity, unitPrice, variantLabel: variant ? [variant.name, variant.sku ? `SKU: ${variant.sku}` : ""].filter(Boolean).join(" | ") : "" };
  });
}

async function normalizeMarketplaceItems(client, items, fields) {
  const listingIds = items.map((item) => item.listing_id || item.listingId).filter(Boolean);
  const variantIds = items.map((item) => item.variant_id || item.variantId).filter(Boolean);
  if (!listingIds.length) return [];
  const listings = await client.query(
    `SELECT l.*, COALESCE(NULLIF(s.business_name, ''), NULLIF(s.full_name, ''), s.email) AS seller_name,
      s.phone_number AS seller_phone, s.seller_status
     FROM marketplace_listings l
     JOIN marketplace_sellers s ON s.id = l.seller_id
     WHERE l.id = ANY($1::uuid[])`,
    [listingIds]
  );
  const listingById = Object.fromEntries(listings.rows.map((listing) => [listing.id, listing]));
  const variants = variantIds.length ? await client.query("SELECT * FROM marketplace_listing_variants WHERE id = ANY($1::uuid[]) AND is_active = TRUE", [variantIds]) : { rows: [] };
  const variantById = Object.fromEntries(variants.rows.map((variant) => [variant.id, variant]));
  return items.map((item, index) => {
    const listingId = item.listing_id || item.listingId;
    const listing = listingById[listingId];
    const variantId = item.variant_id || item.variantId || null;
    const quantity = Math.max(Number(item.quantity) || 0, 0);
    if (!listing || listing.status !== "published" || (listing.expires_at && new Date(listing.expires_at) <= new Date()) || listing.seller_status !== "active") fields[`items.${index}`] = "Marketplace listing is unavailable.";
    if (!quantity) fields[`items.${index}.quantity`] = "Quantity must be at least 1.";
    if (listing && quantity > Number(listing.stock_quantity)) fields[`items.${index}.stock`] = "Requested quantity exceeds available stock.";
    const variant = variantId ? variantById[variantId] : null;
    if (variantId && (!variant || variant.listing_id !== listingId)) fields[`items.${index}.variant_id`] = "Variant does not match listing.";
    if (variant && quantity > Number(variant.stock_quantity)) fields[`items.${index}.variant_stock`] = "Requested quantity exceeds variant stock.";
    const unitPrice = Math.max(Number(listing?.price_etb || 0) + Number(variant?.price_adjustment_etb || 0), 0);
    return { listing, variant, quantity, unitPrice, variantLabel: variant?.label || "" };
  });
}

async function submitMixedCart(body) {
  const client = await pool.connect();
  try {
    const { buyer, fields } = validateBuyer(body);
    const items = Array.isArray(body.items) ? body.items : [];
    if (!items.length) fields.items = "Cart items are required.";

    await client.query("BEGIN");
    const existing = await getExistingSubmission(client, buyer.client_submission_id);
    if (existing) {
      await client.query("COMMIT");
      return { ...existing, duplicate: true };
    }

    const firstPartyInput = items.filter((item) => (item.source || "habesha_hub") === "habesha_hub");
    const marketplaceInput = items.filter((item) => item.source === "marketplace");
    const firstParty = await normalizeFirstPartyItems(client, firstPartyInput, fields);
    const marketplace = await normalizeMarketplaceItems(client, marketplaceInput, fields);
    if (Object.keys(fields).length) throw Object.assign(new Error("Cart validation failed."), { status: 400, fields });

    const orders = [];
    if (firstParty.length) {
      const total = firstParty.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
      const code = await uniqueCode(client, "carts", "HH");
      const cart = await client.query("INSERT INTO carts (cart_code, customer_name, customer_phone, note, total) VALUES ($1,$2,$3,$4,$5) RETURNING *", [code, buyer.buyer_name, buyer.buyer_phone, buyer.buyer_note, total]);
      for (const item of firstParty) {
        await client.query("INSERT INTO cart_items (cart_id, product_id, variant_id, product_name, variant_label, unit_price, quantity) VALUES ($1,$2,$3,$4,$5,$6,$7)", [cart.rows[0].id, item.product.id, item.variant?.id || null, item.product.name, item.variantLabel, item.unitPrice, item.quantity]);
      }
      orders.push({ source: "habesha_hub", cart_code: code, seller_name: "Habesha Hub", seller_phone: "", total_etb: total, items: firstParty.map((item) => ({ title: item.product.name, quantity: item.quantity })) });
    }

    const orderGroupId = crypto.randomUUID();
    const groups = new Map();
    for (const item of marketplace) {
      const key = item.listing.seller_id;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(item);
    }
    for (const [sellerId, group] of groups) {
      const total = group.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
      const code = await uniqueCode(client, "marketplace_orders", "MKT");
      const first = group[0].listing;
      const order = await client.query(
        `INSERT INTO marketplace_orders (cart_code, seller_id, buyer_name, buyer_phone, buyer_note, total_etb, source, client_submission_id, order_group_id, sold_by_snapshot, seller_phone_snapshot)
         VALUES ($1,$2,$3,$4,$5,$6,'marketplace',$7,$8,$9,$10) RETURNING *`,
        [code, sellerId, buyer.buyer_name, buyer.buyer_phone, buyer.buyer_note, total, buyer.client_submission_id, orderGroupId, first.seller_name, first.seller_phone || ""]
      );
      for (const item of group) {
        await client.query(
          `INSERT INTO marketplace_order_items (order_id, listing_id, variant_id, product_title_snapshot, variant_label_snapshot, unit_price_etb, quantity, subtotal_etb, source)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'marketplace')`,
          [order.rows[0].id, item.listing.id, item.variant?.id || null, item.listing.title, item.variantLabel, item.unitPrice, item.quantity, item.unitPrice * item.quantity]
        );
      }
      orders.push({ source: "marketplace", cart_code: code, seller_id: sellerId, seller_name: first.seller_name, seller_phone: first.seller_phone || "", total_etb: total, items: group.map((item) => ({ title: item.listing.title, quantity: item.quantity })) });
    }

    const response = { message: "Your order request was submitted successfully. Each seller has a separate Cart ID.", orders };
    await client.query("INSERT INTO marketplace_checkout_submissions (client_submission_id, buyer_phone, response) VALUES ($1,$2,$3)", [buyer.client_submission_id, buyer.buyer_phone, response]);
    await client.query("COMMIT");
    return response;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

module.exports = { submitMixedCart };
