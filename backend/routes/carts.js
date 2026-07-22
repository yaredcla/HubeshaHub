const express = require("express");
const crypto = require("crypto");
const { query, pool } = require("../config/db");
const { requireAuth } = require("../middleware/auth");

const router = express.Router();
const statuses = new Set(["pending", "confirmed", "completed", "cancelled"]);

function makeCartCode() {
  const digits = String(crypto.randomInt(0, 1000000)).padStart(6, "0");
  return `HH-${new Date().getFullYear()}-${digits}`;
}

router.post("/", async (req, res, next) => {
  const client = await pool.connect();
  try {
    const { items, customerName = "", customerPhone = "", note = "" } = req.body;
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ message: "Cart items are required." });
    }

    await client.query("BEGIN");
    const productIds = items.map((item) => item.productId);
    const variantIds = items.map((item) => item.variantId).filter(Boolean);
    const { rows: products } = await client.query(
      "SELECT id, name, price FROM products WHERE id = ANY($1::uuid[]) AND is_visible = TRUE",
      [productIds]
    );
    const byId = Object.fromEntries(products.map((product) => [product.id, product]));
    const { rows: variants } = variantIds.length
      ? await client.query(
          `SELECT id, product_id, name, sku, size, color, model, price_adjustment, stock_status
           FROM product_variants
           WHERE id = ANY($1::uuid[]) AND is_active = TRUE`,
          [variantIds]
        )
      : { rows: [] };
    const variantById = Object.fromEntries(variants.map((variant) => [variant.id, variant]));
    const { rows: variantRequirements } = await client.query(
      `SELECT product_id, COUNT(*)::int AS count
       FROM product_variants
       WHERE product_id = ANY($1::uuid[]) AND is_active = TRUE
       GROUP BY product_id`,
      [productIds]
    );
    const activeVariantCount = Object.fromEntries(variantRequirements.map((row) => [row.product_id, row.count]));

    let total = 0;
    const normalizedItems = items.map((item) => {
      const product = byId[item.productId];
      const quantity = Math.max(Number(item.quantity) || 1, 1);
      if (!product) {
        throw Object.assign(new Error("One or more products are unavailable."), { status: 400 });
      }
      const variant = item.variantId ? variantById[item.variantId] : null;
      if (activeVariantCount[product.id] && !variant) {
        throw Object.assign(new Error(`Please choose a variant for ${product.name}.`), { status: 400 });
      }
      if (variant && variant.product_id !== product.id) {
        throw Object.assign(new Error("Selected variant does not match its product."), { status: 400 });
      }
      if (variant?.stock_status === "out_of_stock") {
        throw Object.assign(new Error(`${product.name} - ${variant.name} is out of stock.`), { status: 400 });
      }
      const unitPrice = Math.max(Number(product.price) + Number(variant?.price_adjustment || 0), 0);
      const variantLabel = variant ? [variant.name, variant.sku ? `SKU: ${variant.sku}` : ""].filter(Boolean).join(" | ") : "";
      total += unitPrice * quantity;
      return { product, variant, variantLabel, unitPrice, quantity };
    });

    let cartCode = makeCartCode();
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const exists = await client.query("SELECT 1 FROM carts WHERE LOWER(cart_code) = LOWER($1) OR LOWER(public_reference) = LOWER($1)", [cartCode]);
      if (exists.rowCount === 0) break;
      cartCode = makeCartCode();
    }

    const { rows } = await client.query(
      `INSERT INTO carts (cart_code, public_reference, customer_name, customer_phone, note, total)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [cartCode, cartCode, customerName.trim(), customerPhone.trim(), note.trim(), total]
    );

    for (const item of normalizedItems) {
      await client.query(
        `INSERT INTO cart_items (cart_id, product_id, variant_id, product_name, variant_label, unit_price, quantity)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [rows[0].id, item.product.id, item.variant?.id || null, item.product.name, item.variantLabel, item.unitPrice, item.quantity]
      );
    }

    await client.query("COMMIT");
    res.status(201).json({
      cart: rows[0],
      message: "Your request has been received. Please call us using either our Ethio Telecom or Safaricom phone number and provide your order reference."
    });
  } catch (error) {
    await client.query("ROLLBACK");
    next(error);
  } finally {
    client.release();
  }
});

router.get("/", requireAuth, async (req, res, next) => {
  try {
    const search = `%${(req.query.search || "").trim()}%`;
    const { rows } = await query(
      `SELECT * FROM carts
       WHERE $1 = '%%' OR cart_code ILIKE $1 OR public_reference ILIKE $1 OR customer_name ILIKE $1 OR customer_phone ILIKE $1
       ORDER BY created_at DESC`,
      [search]
    );
    res.json(rows);
  } catch (error) {
    next(error);
  }
});

router.get("/:id", requireAuth, async (req, res, next) => {
  try {
    const [cart, items] = await Promise.all([
      query("SELECT * FROM carts WHERE id::text = $1 OR cart_code = $1 OR public_reference = $1", [req.params.id]),
      query(
        `SELECT ci.*,
          p.slug AS product_slug,
          p.description AS product_description,
          c.name AS category_name,
          (
            SELECT pi.image_url
            FROM product_images pi
            WHERE pi.product_id = ci.product_id
            ORDER BY pi.display_order, pi.created_at
            LIMIT 1
          ) AS product_image_url
         FROM cart_items ci
         LEFT JOIN products p ON p.id = ci.product_id
         LEFT JOIN categories c ON c.id = p.category_id
         WHERE ci.cart_id = (SELECT id FROM carts WHERE id::text = $1 OR cart_code = $1 OR public_reference = $1)
         ORDER BY ci.created_at`,
        [req.params.id]
      )
    ]);
    if (!cart.rows[0]) return res.status(404).json({ message: "Cart not found." });
    res.json({ ...cart.rows[0], items: items.rows });
  } catch (error) {
    next(error);
  }
});

router.patch("/:id/status", requireAuth, async (req, res, next) => {
  try {
    if (!statuses.has(req.body.status)) {
      return res.status(400).json({ message: "Invalid cart status." });
    }
    const { rows } = await query(
      "UPDATE carts SET status = $1, updated_at = NOW() WHERE id = $2 RETURNING *",
      [req.body.status, req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ message: "Cart not found." });
    res.json(rows[0]);
  } catch (error) {
    next(error);
  }
});

module.exports = router;
