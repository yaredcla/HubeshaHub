const crypto = require("crypto");
const { pool } = require("../config/db");
const notificationService = require("../marketplace/services/notificationService");

function cleanText(value, maxLength) {
  return String(value || "").trim().replace(/\s+/g, " ").slice(0, maxLength);
}

function isUuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value || ""));
}

function addFieldError(fields, field, message) {
  if (!fields[field]) fields[field] = message;
}

function fieldErrorsToArray(fields) {
  return Object.entries(fields).map(([field, message]) => ({ field, message }));
}

function createCartValidationError(fields) {
  const errors = fieldErrorsToArray(fields);
  return Object.assign(new Error("Cart validation failed."), {
    status: 400,
    code: "CART_VALIDATION_FAILED",
    publicError: "Please fix the highlighted cart details and try again.",
    fields,
    errors
  });
}

function logCartValidation({ payload, buyer, fields, firstPartyInput, marketplaceInput, marketplace }) {
  if (process.env.NODE_ENV === "production") return;
  const debugInfo = {
    submittedPayload: {
      buyer_name: payload?.buyer_name || payload?.customerName || "",
      buyer_phone: payload?.buyer_phone || payload?.customerPhone || "",
      buyer_note_present: Boolean(payload?.buyer_note || payload?.note),
      item_count: Array.isArray(payload?.items) ? payload.items.length : 0,
      items: Array.isArray(payload?.items)
        ? payload.items.map((item) => ({
          source: item.source || "habesha_hub",
          product_id: item.product_id || item.productId || null,
          listing_id: item.listing_id || item.listingId || null,
          variant_id: item.variant_id || item.variantId || null,
          quantity: item.quantity
        }))
        : []
    },
    validationErrors: fieldErrorsToArray(fields),
    buyer: {
      name: buyer?.buyer_name || "",
      phone: buyer?.buyer_phone || ""
    },
    productIds: firstPartyInput.map((item) => item.product_id || item.productId || null),
    listingIds: marketplaceInput.map((item) => item.listing_id || item.listingId || null),
    sellerIds: marketplace.map((item) => item.listing?.seller_id || null)
  };
  console.warn("[checkout] cart validation failed", JSON.stringify(debugInfo, null, 2));
}

function makeCode(prefix) {
  const digits = String(crypto.randomInt(0, 1000000)).padStart(6, "0");
  return `${prefix}-${new Date().getFullYear()}-${digits}`;
}

async function uniqueCode(client, table, prefix) {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const code = makeCode(prefix);
    const exists = await client.query(`SELECT 1 FROM ${table} WHERE cart_code = $1`, [code]);
    if (exists.rowCount === 0) return code;
  }
  throw new Error("Could not generate unique order reference.");
}

async function uniquePublicReference(client, table, prefix) {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const code = makeCode(prefix);
    const exists = await client.query(`SELECT 1 FROM ${table} WHERE LOWER(public_reference) = LOWER($1) OR LOWER(cart_code) = LOWER($1)`, [code]);
    if (exists.rowCount === 0) return code;
  }
  throw new Error("Could not generate unique public order reference.");
}

async function uniqueParentReference(client) {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const code = makeCode("HH");
    const [carts, orders] = await Promise.all([
      client.query("SELECT 1 FROM carts WHERE LOWER(public_reference) = LOWER($1) OR LOWER(cart_code) = LOWER($1)", [code]),
      client.query("SELECT 1 FROM marketplace_orders WHERE LOWER(public_reference) = LOWER($1) OR LOWER(parent_public_reference) = LOWER($1) OR LOWER(cart_code) = LOWER($1)", [code])
    ]);
    if (carts.rowCount === 0 && orders.rowCount === 0) return code;
  }
  throw new Error("Could not generate unique parent order reference.");
}

function validateBuyer(body) {
  const buyer = {
    buyer_name: cleanText(body.buyer_name || body.customerName, 160),
    buyer_phone: cleanText(body.buyer_phone || body.customerPhone, 40),
    buyer_note: cleanText(body.buyer_note || body.note, 1000),
    client_submission_id: cleanText(body.client_submission_id, 120)
  };
  const fields = {};
  if (!buyer.buyer_name) addFieldError(fields, "buyer_name", "Buyer name is required.");
  if (!buyer.buyer_phone) addFieldError(fields, "buyer_phone", "Buyer phone is required.");
  if (buyer.buyer_phone && !/^[+0-9()\-\s]{7,40}$/.test(buyer.buyer_phone)) addFieldError(fields, "buyer_phone", "Valid buyer phone is required.");
  if (!buyer.client_submission_id) buyer.client_submission_id = crypto.randomUUID();
  return { buyer, fields };
}

async function getExistingSubmission(client, id) {
  const { rows } = await client.query("SELECT response FROM marketplace_checkout_submissions WHERE client_submission_id = $1", [id]);
  return rows[0]?.response || null;
}

async function normalizeFirstPartyItems(client, items, fields) {
  items.forEach((item, index) => {
    const fieldIndex = item._cartIndex ?? index;
    const productId = item.product_id || item.productId;
    const variantId = item.variant_id || item.variantId;
    const quantity = Math.max(Number(item.quantity) || 0, 0);
    if (!productId) addFieldError(fields, `items.${fieldIndex}.product_id`, "Product ID is required.");
    else if (!isUuid(productId)) addFieldError(fields, `items.${fieldIndex}.product_id`, "Product ID is invalid.");
    if (variantId && !isUuid(variantId)) addFieldError(fields, `items.${fieldIndex}.variant_id`, "Variant ID is invalid.");
    if (!quantity) addFieldError(fields, `items.${fieldIndex}.quantity`, "Quantity must be at least 1.");
  });
  const productIds = items.map((item) => item.product_id || item.productId).filter(isUuid);
  const variantIds = items.map((item) => item.variant_id || item.variantId).filter(isUuid);
  if (!productIds.length) return [];
  const products = await client.query("SELECT id, name, price FROM products WHERE id = ANY($1::uuid[]) AND is_visible = TRUE", [productIds]);
  const productById = Object.fromEntries(products.rows.map((product) => [product.id, product]));
  const variants = variantIds.length ? await client.query("SELECT id, product_id, name, sku, price_adjustment, stock_status FROM product_variants WHERE id = ANY($1::uuid[]) AND is_active = TRUE", [variantIds]) : { rows: [] };
  const variantById = Object.fromEntries(variants.rows.map((variant) => [variant.id, variant]));
  return items.map((item, index) => {
    const fieldIndex = item._cartIndex ?? index;
    const productId = item.product_id || item.productId;
    const variantId = item.variant_id || item.variantId || null;
    const product = productById[productId];
    const quantity = Math.max(Number(item.quantity) || 0, 0);
    if (productId && !product) addFieldError(fields, `items.${fieldIndex}`, "Habesha Hub product is unavailable.");
    if (!quantity) addFieldError(fields, `items.${fieldIndex}.quantity`, "Quantity must be at least 1.");
    const variant = variantId ? variantById[variantId] : null;
    if (variantId && (!variant || String(variant.product_id) !== String(productId))) addFieldError(fields, `items.${fieldIndex}.variant_id`, "Variant does not match product.");
    if (variant?.stock_status === "out_of_stock") addFieldError(fields, `items.${fieldIndex}.stock`, "Selected variant is out of stock.");
    const unitPrice = Math.max(Number(product?.price || 0) + Number(variant?.price_adjustment || 0), 0);
    return { product, variant, quantity, unitPrice, variantLabel: variant ? [variant.name, variant.sku ? `SKU: ${variant.sku}` : ""].filter(Boolean).join(" | ") : "" };
  });
}

async function normalizeMarketplaceItems(client, items, fields) {
  items.forEach((item, index) => {
    const fieldIndex = item._cartIndex ?? index;
    const listingId = item.listing_id || item.listingId;
    const variantId = item.variant_id || item.variantId;
    const quantity = Math.max(Number(item.quantity) || 0, 0);
    if (!listingId) addFieldError(fields, `items.${fieldIndex}.listing_id`, "Listing ID is required.");
    else if (!isUuid(listingId)) addFieldError(fields, `items.${fieldIndex}.listing_id`, "Listing ID is invalid.");
    if (variantId && !isUuid(variantId)) addFieldError(fields, `items.${fieldIndex}.variant_id`, "Variant ID is invalid.");
    if (!quantity) addFieldError(fields, `items.${fieldIndex}.quantity`, "Quantity must be at least 1.");
  });
  const listingIds = items.map((item) => item.listing_id || item.listingId).filter(isUuid);
  const variantIds = items.map((item) => item.variant_id || item.variantId).filter(isUuid);
  if (!listingIds.length) return [];
  const listings = await client.query(
    `SELECT l.*, COALESCE(NULLIF(s.business_name, ''), NULLIF(s.full_name, ''), s.email) AS seller_name,
      s.phone_number AS seller_phone, s.seller_status, s.deleted_at AS seller_deleted_at,
      c.is_active AS category_is_active, c.allow_seller_listings AS category_allows_seller_listings,
      primary_image.image_url AS listing_image_url
     FROM marketplace_listings l
     JOIN marketplace_sellers s ON s.id = l.seller_id
     JOIN categories c ON c.id = l.category_id
     LEFT JOIN LATERAL (
       SELECT image_url
       FROM marketplace_listing_images image
       WHERE image.listing_id = l.id
       ORDER BY image.sort_order, image.created_at
       LIMIT 1
     ) primary_image ON TRUE
     WHERE l.id = ANY($1::uuid[])`,
    [listingIds]
  );
  const listingById = Object.fromEntries(listings.rows.map((listing) => [listing.id, listing]));
  const variants = variantIds.length ? await client.query("SELECT * FROM marketplace_listing_variants WHERE id = ANY($1::uuid[]) AND is_active = TRUE", [variantIds]) : { rows: [] };
  const variantById = Object.fromEntries(variants.rows.map((variant) => [variant.id, variant]));
  return items.map((item, index) => {
    const fieldIndex = item._cartIndex ?? index;
    const listingId = item.listing_id || item.listingId;
    const listing = listingById[listingId];
    const variantId = item.variant_id || item.variantId || null;
    const quantity = Math.max(Number(item.quantity) || 0, 0);
    if (listingId && !listing) addFieldError(fields, `items.${fieldIndex}.listing_id`, "Marketplace listing was not found.");
    if (listing?.deleted_at) addFieldError(fields, `items.${fieldIndex}.listing_id`, "Marketplace listing was deleted.");
    if (listing && listing.status !== "published") addFieldError(fields, `items.${fieldIndex}.status`, "Marketplace listing is not published.");
    if (listing?.expires_at && new Date(listing.expires_at) <= new Date()) addFieldError(fields, `items.${fieldIndex}.expires_at`, "Marketplace listing has expired.");
    if (listing?.seller_deleted_at || listing?.seller_status !== "active") addFieldError(fields, `items.${fieldIndex}.seller_id`, "Marketplace seller is not active.");
    if (listing && (!listing.category_is_active || !listing.category_allows_seller_listings)) addFieldError(fields, `items.${fieldIndex}.category_id`, "Marketplace listing category is not available.");
    if (!quantity) addFieldError(fields, `items.${fieldIndex}.quantity`, "Quantity must be at least 1.");
    if (listing && quantity > Number(listing.stock_quantity)) addFieldError(fields, `items.${fieldIndex}.stock`, "Requested quantity exceeds available stock.");
    const variant = variantId ? variantById[variantId] : null;
    if (variantId && (!variant || String(variant.listing_id) !== String(listingId))) addFieldError(fields, `items.${fieldIndex}.variant_id`, "Variant does not match listing.");
    if (variant && quantity > Number(variant.stock_quantity)) addFieldError(fields, `items.${fieldIndex}.variant_stock`, "Requested quantity exceeds variant stock.");
    const unitPrice = Math.max(Number(listing?.price_etb || 0) + Number(variant?.price_adjustment_etb || 0), 0);
    return { listing, variant, quantity, unitPrice, variantLabel: variant?.label || "" };
  });
}

async function submitMixedCart(body) {
  const client = await pool.connect();
  try {
    const { buyer, fields } = validateBuyer(body);
    const items = Array.isArray(body.items) ? body.items : [];
    if (!items.length) addFieldError(fields, "items", "Cart items are required.");

    await client.query("BEGIN");
    const existing = await getExistingSubmission(client, buyer.client_submission_id);
    if (existing) {
      await client.query("COMMIT");
      return { ...existing, duplicate: true };
    }

    const indexedItems = items.map((item, index) => ({ ...item, _cartIndex: index }));
    indexedItems.forEach((item, index) => {
      const source = item.source || "habesha_hub";
      if (!["habesha_hub", "marketplace"].includes(source)) addFieldError(fields, `items.${index}.source`, "Cart item source is invalid.");
    });
    const firstPartyInput = indexedItems.filter((item) => (item.source || "habesha_hub") === "habesha_hub");
    const marketplaceInput = indexedItems.filter((item) => item.source === "marketplace");
    const firstParty = await normalizeFirstPartyItems(client, firstPartyInput, fields);
    const marketplace = await normalizeMarketplaceItems(client, marketplaceInput, fields);
    if (Object.keys(fields).length) {
      logCartValidation({ payload: body, buyer, fields, firstPartyInput, marketplaceInput, marketplace });
      throw createCartValidationError(fields);
    }

    const orders = [];
    const notificationPayloads = [];
    const parentReference = await uniqueParentReference(client);
    if (firstParty.length) {
      const total = firstParty.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
      const code = `${parentReference}-HH`;
      const cart = await client.query("INSERT INTO carts (cart_code, public_reference, customer_name, customer_phone, note, total) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *", [code, code, buyer.buyer_name, buyer.buyer_phone, buyer.buyer_note, total]);
      for (const item of firstParty) {
        await client.query("INSERT INTO cart_items (cart_id, product_id, variant_id, product_name, variant_label, unit_price, quantity) VALUES ($1,$2,$3,$4,$5,$6,$7)", [cart.rows[0].id, item.product.id, item.variant?.id || null, item.product.name, item.variantLabel, item.unitPrice, item.quantity]);
      }
      orders.push({ source: "habesha_hub", cart_code: code, public_reference: code, parent_public_reference: parentReference, seller_name: "Habesha Hub", seller_phone: "", total_etb: total, items: firstParty.map((item) => ({ title: item.product.name, quantity: item.quantity, unit_price_etb: item.unitPrice, subtotal_etb: item.unitPrice * item.quantity })) });
    }

    const orderGroupId = crypto.randomUUID();
    const groups = new Map();
    for (const item of marketplace) {
      const key = item.listing.seller_id;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(item);
    }
    let sellerIndex = 0;
    for (const [sellerId, group] of groups) {
      sellerIndex += 1;
      const total = group.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
      const code = `${parentReference}-S${sellerIndex}`;
      const first = group[0].listing;
      const order = await client.query(
        `INSERT INTO marketplace_orders (cart_code, public_reference, parent_public_reference, seller_id, buyer_name, buyer_phone, buyer_note, total_etb, source, client_submission_id, order_group_id, sold_by_snapshot, seller_phone_snapshot)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'marketplace',$9,$10,$11,$12) RETURNING *`,
        [code, code, parentReference, sellerId, buyer.buyer_name, buyer.buyer_phone, buyer.buyer_note, total, buyer.client_submission_id, orderGroupId, first.seller_name, first.seller_phone || ""]
      );
      for (const item of group) {
        await client.query(
          `INSERT INTO marketplace_order_items (order_id, listing_id, variant_id, product_title_snapshot, listing_image_url_snapshot, variant_label_snapshot, unit_price_etb, quantity, subtotal_etb, source)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'marketplace')`,
          [order.rows[0].id, item.listing.id, item.variant?.id || null, item.listing.title, item.listing.listing_image_url || "", item.variantLabel, item.unitPrice, item.quantity, item.unitPrice * item.quantity]
        );
      }
      orders.push({ source: "marketplace", cart_code: code, public_reference: code, parent_public_reference: parentReference, seller_id: sellerId, seller_name: first.seller_name, seller_phone: first.seller_phone || "", total_etb: total, items: group.map((item) => ({ title: item.listing.title, quantity: item.quantity, unit_price_etb: item.unitPrice, subtotal_etb: item.unitPrice * item.quantity })) });
      notificationPayloads.push(
        {
          recipientType: "seller",
          recipientId: sellerId,
          actorType: "customer",
          type: "new_order",
          title: "New marketplace order",
          message: `New order ${code} was submitted for ${total.toLocaleString()} ETB.`,
          linkUrl: `/sell/order-details.html?id=${order.rows[0].id}`,
          entityType: "marketplace_order",
          entityId: order.rows[0].id,
          priority: "high",
          eventKey: `marketplace-order-seller-${order.rows[0].id}`
        },
        {
          recipientType: "all_admins",
          actorType: "customer",
          type: "new_order",
          title: "New marketplace order",
          message: `Order ${code} was submitted for seller ${first.seller_name || "Marketplace seller"}.`,
          linkUrl: `/admin/marketplace-orders.html?id=${order.rows[0].id}`,
          entityType: "marketplace_order",
          entityId: order.rows[0].id,
          priority: "normal",
          eventKey: `marketplace-order-admin-${order.rows[0].id}`
        }
      );
    }

    const response = { message: "Your order request was submitted successfully. Keep your main order reference for support.", order_reference: parentReference, parent_public_reference: parentReference, orders };
    await client.query("INSERT INTO marketplace_checkout_submissions (client_submission_id, buyer_phone, response) VALUES ($1,$2,$3)", [buyer.client_submission_id, buyer.buyer_phone, response]);
    await client.query("COMMIT");
    await notificationService.createMany(notificationPayloads);
    return response;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

module.exports = { submitMixedCart };
