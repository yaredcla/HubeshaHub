const express = require("express");
const bcrypt = require("bcrypt");
const { query, pool } = require("../config/db");
const { requireAuth, requireSuperAdmin } = require("../middleware/auth");
const notificationService = require("../marketplace/services/notificationService");
const categoryRepository = require("../marketplace/repositories/categoryRepository");

const router = express.Router();
router.use(requireAuth);

const stockStatuses = new Set(["in_stock", "low_stock", "out_of_stock"]);
const roles = new Set(["super_admin", "admin"]);

function slugify(value) {
  return String(value || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

function bool(value) {
  return value === true || value === "true" || value === 1 || value === "1";
}

function cleanText(value, max = 500) {
  return String(value || "").trim().replace(/\s+/g, " ").slice(0, max);
}

function cleanUrl(value) {
  const url = cleanText(value, 1000);
  if (!url) return "";
  if (!isValidExternalUrl(url)) {
    const error = new Error("Image, icon, banner, and SEO URLs must be valid http or https URLs.");
    error.status = 400;
    throw error;
  }
  return url;
}

function normalizeAttributeKey(value) {
  return cleanText(value, 80).toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
}

function parseAttributeOptions(value) {
  if (Array.isArray(value)) return value.map((item) => cleanText(item, 80)).filter(Boolean).slice(0, 50);
  return String(value || "")
    .split(/\r?\n|,/)
    .map((item) => cleanText(item, 80))
    .filter(Boolean)
    .slice(0, 50);
}

function validateAttributePayload(body = {}) {
  const inputTypes = new Set(["text", "number", "select", "multi_select", "boolean"]);
  const data = {
    name: cleanText(body.name, 120),
    key: normalizeAttributeKey(body.key || body.name),
    input_type: cleanText(body.input_type || "text", 40),
    is_required: bool(body.is_required),
    is_filterable: bool(body.is_filterable),
    is_searchable: body.is_searchable === undefined ? true : bool(body.is_searchable),
    display_order: Number(body.display_order) || 0,
    options: parseAttributeOptions(body.options ?? body.options_json),
    is_active: body.is_active === undefined ? true : bool(body.is_active)
  };
  const fields = {};
  if (!data.name) fields.name = "Attribute name is required.";
  if (!data.key) fields.key = "Attribute key is required.";
  if (!inputTypes.has(data.input_type)) fields.input_type = "Invalid attribute input type.";
  if (["select", "multi_select"].includes(data.input_type) && !data.options.length) fields.options = "Select attributes need at least one option.";
  if (!["select", "multi_select"].includes(data.input_type)) data.options = [];
  if (Object.keys(fields).length) {
    const error = new Error("Category attribute validation failed.");
    error.status = 400;
    error.fields = fields;
    throw error;
  }
  return data;
}

async function normalizeCategoryPayload(body = {}, existingId = null) {
  const data = {
    name: cleanText(body.name, 140),
    description: cleanText(body.description, 1200),
    image_url: cleanUrl(body.image_url),
    icon_url: cleanUrl(body.icon_url),
    banner_url: cleanUrl(body.banner_url),
    parent_category_id: cleanText(body.parent_category_id, 80) || null,
    display_order: Number(body.display_order) || 0,
    sort_order: Number(body.sort_order) || Number(body.display_order) || 0,
    is_featured: bool(body.is_featured),
    is_active: body.is_active === undefined ? true : bool(body.is_active),
    seo_title: cleanText(body.seo_title, 180),
    seo_description: cleanText(body.seo_description, 300)
  };
  if (!data.name) {
    const error = new Error("Category name is required.");
    error.status = 400;
    throw error;
  }
  await categoryRepository.assertValidParent(existingId, data.parent_category_id);
  return data;
}

function isValidExternalUrl(url) {
  if (!url || typeof url !== "string") return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function extractYouTubeVideoId(value) {
  const text = String(value || "").trim();
  if (!text) return "";
  if (/^[A-Za-z0-9_-]{11}$/.test(text)) return text;
  try {
    const parsed = new URL(text);
    const host = parsed.hostname.replace(/^www\./, "").toLowerCase();
    if (host === "youtu.be") return parsed.pathname.split("/").filter(Boolean)[0] || "";
    if (!["youtube.com", "m.youtube.com", "music.youtube.com", "youtube-nocookie.com"].includes(host)) return "";
    if (parsed.searchParams.get("v")) return parsed.searchParams.get("v");
    const parts = parsed.pathname.split("/").filter(Boolean);
    const marker = parts.findIndex((part) => ["embed", "shorts", "live"].includes(part));
    return marker >= 0 ? parts[marker + 1] || "" : "";
  } catch {
    return "";
  }
}

function isTutorialYouTubeSetting(key) {
  return /^tutorial_(how_to_order|how_to_sell|contact_seller|delivery)_youtube_(url|id)$/.test(key);
}

async function uniqueSlug(table, base, id) {
  let slug = slugify(base) || "item";
  let candidate = slug;
  let count = 2;
  while (true) {
    const params = id ? [candidate, id] : [candidate];
    const sql = id ? `SELECT 1 FROM ${table} WHERE slug = $1 AND id <> $2` : `SELECT 1 FROM ${table} WHERE slug = $1`;
    const exists = await query(sql, params);
    if (exists.rowCount === 0) return candidate;
    candidate = `${slug}-${count}`;
    count += 1;
  }
}

router.get("/overview", async (req, res, next) => {
  try {
    const [products, categories, carts, pending, admins] = await Promise.all([
      query("SELECT COUNT(*)::int AS count FROM products"),
      query("SELECT COUNT(*)::int AS count FROM categories"),
      query("SELECT COUNT(*)::int AS count FROM carts"),
      query("SELECT COUNT(*)::int AS count FROM carts WHERE status = 'pending'"),
      query("SELECT COUNT(*)::int AS count FROM admins")
    ]);
    res.json({
      products: products.rows[0].count,
      categories: categories.rows[0].count,
      carts: carts.rows[0].count,
      pendingCarts: pending.rows[0].count,
      admins: admins.rows[0].count
    });
  } catch (error) {
    next(error);
  }
});

router.get("/settings", async (req, res, next) => {
  try {
    const { rows } = await query("SELECT key, value FROM site_settings ORDER BY key");
    res.json(Object.fromEntries(rows.map((row) => [row.key, row.value])));
  } catch (error) {
    next(error);
  }
});

function adminNotificationOwner(req) {
  return {
    type: "admin",
    id: req.admin.id,
    role: req.admin.role === "super_admin" ? "super_admin" : "admin",
    email: req.admin.email,
    username: req.admin.username
  };
}

router.get("/notifications", async (req, res, next) => {
  try {
    res.json(await notificationService.listNotifications(adminNotificationOwner(req), req.query));
  } catch (error) {
    next(error);
  }
});

router.get("/notifications/unread-count", async (req, res, next) => {
  try {
    res.json({ count: await notificationService.unreadCount(adminNotificationOwner(req)) });
  } catch (error) {
    next(error);
  }
});

router.get("/notifications/pending-summary", async (req, res, next) => {
  try {
    const [sellers, listings] = await Promise.all([
      query(
        `SELECT COUNT(*)::int AS count
         FROM marketplace_sellers
         WHERE seller_status = 'pending'
           AND onboarding_complete = TRUE
           AND deleted_at IS NULL`
      ),
      query(
        `SELECT COUNT(*)::int AS count
         FROM marketplace_listings
         WHERE status = 'pending_review'
           AND deleted_at IS NULL`
      )
    ]);
    const pendingSellers = Number(sellers.rows[0]?.count || 0);
    const pendingListings = Number(listings.rows[0]?.count || 0);
    res.json({
      pendingSellers,
      pendingListings,
      totalPending: pendingSellers + pendingListings
    });
  } catch (error) {
    next(error);
  }
});

router.patch("/notifications/read-all", async (req, res, next) => {
  try {
    res.json(await notificationService.markAllRead(adminNotificationOwner(req)));
  } catch (error) {
    next(error);
  }
});

router.delete("/notifications/read", async (req, res, next) => {
  try {
    res.json(await notificationService.deleteRead(adminNotificationOwner(req)));
  } catch (error) {
    next(error);
  }
});

router.patch("/notifications/:id/read", async (req, res, next) => {
  try {
    const row = await notificationService.markRead(adminNotificationOwner(req), req.params.id);
    if (!row) return res.status(404).json({ message: "Notification not found." });
    return res.json(row);
  } catch (error) {
    next(error);
  }
});

router.delete("/notifications/:id", async (req, res, next) => {
  try {
    const deleted = await notificationService.deleteNotification(adminNotificationOwner(req), req.params.id);
    if (!deleted) return res.status(404).json({ message: "Notification not found." });
    return res.status(204).end();
  } catch (error) {
    next(error);
  }
});

router.post("/notifications/announcement", async (req, res, next) => {
  try {
    res.status(201).json(await notificationService.createAnnouncement({ admin: req.admin, body: req.body }));
  } catch (error) {
    next(error);
  }
});

router.put("/settings", async (req, res, next) => {
  try {
    const entries = Object.entries(req.body || {});
    for (const [key, value] of entries) {
      if (key === "tutorial_video_url" && value && !isValidExternalUrl(value)) {
        return res.status(400).json({
          message: "Please enter a valid tutorial link starting with http:// or https://."
        });
      }
      if (isTutorialYouTubeSetting(key) && value && !extractYouTubeVideoId(value)) {
        return res.status(400).json({
          message: "Please enter a valid YouTube video URL or 11-character video ID for tutorial videos."
        });
      }
      await query(
        `INSERT INTO site_settings (key, value, updated_at)
         VALUES ($1, $2, NOW())
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
        [key, typeof value === "string" ? value : JSON.stringify(value)]
      );
    }
    const { rows } = await query("SELECT key, value FROM site_settings ORDER BY key");
    res.json(Object.fromEntries(rows.map((row) => [row.key, row.value])));
  } catch (error) {
    next(error);
  }
});

router.get("/phone-numbers", async (req, res, next) => {
  try {
    const { rows } = await query("SELECT * FROM contact_phone_numbers ORDER BY display_order, label");
    res.json(rows);
  } catch (error) {
    next(error);
  }
});

router.post("/phone-numbers", async (req, res, next) => {
  try {
    const { label, phone_number, type = "other", display_order = 0, is_active = true } = req.body;
    if (!label || !phone_number) return res.status(400).json({ message: "Label and phone number are required." });
    const { rows } = await query(
      `INSERT INTO contact_phone_numbers (label, phone_number, type, display_order, is_active)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [label.trim(), phone_number.trim(), type.trim(), Number(display_order) || 0, bool(is_active)]
    );
    await syncPhoneSettings();
    res.status(201).json(rows[0]);
  } catch (error) {
    next(error);
  }
});

router.put("/phone-numbers/:id", async (req, res, next) => {
  try {
    const { label, phone_number, type = "other", display_order = 0, is_active = true } = req.body;
    if (!label || !phone_number) return res.status(400).json({ message: "Label and phone number are required." });
    const { rows } = await query(
      `UPDATE contact_phone_numbers
       SET label = $1, phone_number = $2, type = $3, display_order = $4, is_active = $5, updated_at = NOW()
       WHERE id = $6
       RETURNING *`,
      [label.trim(), phone_number.trim(), type.trim(), Number(display_order) || 0, bool(is_active), req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ message: "Phone number not found." });
    await syncPhoneSettings();
    res.json(rows[0]);
  } catch (error) {
    next(error);
  }
});

router.delete("/phone-numbers/:id", async (req, res, next) => {
  try {
    const { rowCount } = await query("DELETE FROM contact_phone_numbers WHERE id = $1", [req.params.id]);
    if (!rowCount) return res.status(404).json({ message: "Phone number not found." });
    await syncPhoneSettings();
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

async function syncPhoneSettings() {
  const { rows } = await query("SELECT type, phone_number FROM contact_phone_numbers WHERE is_active = TRUE ORDER BY display_order, label");
  const ethio = rows.find((row) => row.type === "ethio")?.phone_number || "";
  const safaricom = rows.find((row) => row.type === "safaricom")?.phone_number || "";
  for (const [key, value] of [["ethio_telecom", ethio], ["safaricom", safaricom]]) {
    await query(
      `INSERT INTO site_settings (key, value, updated_at)
       VALUES ($1, $2, NOW())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
      [key, value]
    );
  }
}

router.delete("/carts/:id", requireSuperAdmin, async (req, res, next) => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const cart = await client.query("SELECT id, cart_code, public_reference FROM carts WHERE id::text = $1 OR cart_code = $1 OR public_reference = $1", [req.params.id]);
    if (!cart.rows[0]) {
      await client.query("ROLLBACK");
      return res.status(404).json({ message: "Cart not found." });
    }
    await client.query("DELETE FROM cart_items WHERE cart_id = $1", [cart.rows[0].id]);
    await client.query("DELETE FROM carts WHERE id = $1", [cart.rows[0].id]);
    await client.query("COMMIT");
    res.json({ message: "Cart deleted successfully.", cart_code: cart.rows[0].cart_code });
  } catch (error) {
    await client.query("ROLLBACK");
    next(error);
  } finally {
    client.release();
  }
});

router.get("/categories", async (req, res, next) => {
  try {
    const { rows } = await query(`
      SELECT c.*,
        parent.name AS parent_category_name,
        parent.slug AS parent_category_slug,
        (SELECT COUNT(*)::int FROM categories child WHERE child.parent_category_id = c.id AND child.deleted_at IS NULL) AS child_count,
        (SELECT COUNT(*)::int FROM products p WHERE p.category_id = c.id) AS product_count,
        (SELECT COUNT(*)::int FROM marketplace_listings l WHERE l.category_id = c.id AND l.deleted_at IS NULL) AS listing_count
      FROM categories c
      LEFT JOIN categories parent ON parent.id = c.parent_category_id
      WHERE c.deleted_at IS NULL
      ORDER BY c.display_order, c.sort_order, c.name
    `);
    res.json(rows);
  } catch (error) {
    next(error);
  }
});

router.post("/categories", async (req, res, next) => {
  try {
    const data = await normalizeCategoryPayload(req.body);
    const slug = await uniqueSlug("categories", data.name);
    const { rows } = await query(
      `INSERT INTO categories (name, slug, description, image_url, icon_url, banner_url, parent_category_id, display_order, sort_order, is_featured, is_active, allow_seller_listings, seo_title, seo_description)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
       RETURNING *`,
      [data.name, slug, data.description, data.image_url, data.icon_url, data.banner_url, data.parent_category_id, data.display_order, data.sort_order, data.is_featured, data.is_active, true, data.seo_title, data.seo_description]
    );
    res.status(201).json(rows[0]);
  } catch (error) {
    next(error);
  }
});

router.put("/categories/:id", async (req, res, next) => {
  try {
    const data = await normalizeCategoryPayload(req.body, req.params.id);
    const slug = await uniqueSlug("categories", data.name, req.params.id);
    const { rows } = await query(
      `UPDATE categories
       SET name = $1, slug = $2, description = $3, image_url = $4, icon_url = $5, banner_url = $6,
         parent_category_id = $7, display_order = $8, sort_order = $9, is_featured = $10,
         is_active = $11, allow_seller_listings = $12, seo_title = $13, seo_description = $14, updated_at = NOW()
       WHERE id = $15
       RETURNING *`,
      [data.name, slug, data.description, data.image_url, data.icon_url, data.banner_url, data.parent_category_id, data.display_order, data.sort_order, data.is_featured, data.is_active, true, data.seo_title, data.seo_description, req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ message: "Category not found." });
    res.json(rows[0]);
  } catch (error) {
    next(error);
  }
});

router.delete("/categories/:id", async (req, res, next) => {
  try {
    const usage = await query(
      `SELECT
        (SELECT COUNT(*)::int FROM products WHERE category_id = $1) AS product_count,
        (SELECT COUNT(*)::int FROM marketplace_listings WHERE category_id = $1) AS listing_count,
        (SELECT COUNT(*)::int FROM marketplace_category_requests WHERE category_id = $1) AS request_count,
        (SELECT COUNT(*)::int FROM categories WHERE parent_category_id = $1 AND deleted_at IS NULL) AS child_count`,
      [req.params.id]
    );
    const used = Number(usage.rows[0].product_count) + Number(usage.rows[0].listing_count) + Number(usage.rows[0].request_count) + Number(usage.rows[0].child_count);
    if (used > 0) {
      const { rows } = await query(
        `UPDATE categories
         SET is_active = FALSE, allow_seller_listings = FALSE, updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [req.params.id]
      );
      if (!rows[0]) return res.status(404).json({ message: "Category not found." });
      return res.json({ action: "deactivated", category: rows[0], usage: usage.rows[0] });
    }
    const { rowCount } = await query("DELETE FROM categories WHERE id = $1", [req.params.id]);
    if (!rowCount) return res.status(404).json({ message: "Category not found." });
    return res.json({ action: "deleted" });
  } catch (error) {
    next(error);
  }
});

router.get("/categories/:id/attributes", async (req, res, next) => {
  try {
    const category = await categoryRepository.getCategoryById(req.params.id);
    if (!category) return res.status(404).json({ message: "Category not found." });
    res.json(await categoryRepository.listAttributes(req.params.id));
  } catch (error) {
    next(error);
  }
});

router.post("/categories/:id/attributes", async (req, res, next) => {
  try {
    const category = await categoryRepository.getCategoryById(req.params.id);
    if (!category) return res.status(404).json({ message: "Category not found." });
    const attribute = await categoryRepository.createAttribute(req.params.id, validateAttributePayload(req.body));
    res.status(201).json(attribute);
  } catch (error) {
    next(error);
  }
});

router.put("/categories/:categoryId/attributes/:attributeId", async (req, res, next) => {
  try {
    const attribute = await categoryRepository.updateAttribute(req.params.categoryId, req.params.attributeId, validateAttributePayload(req.body));
    if (!attribute) return res.status(404).json({ message: "Category attribute not found." });
    res.json(attribute);
  } catch (error) {
    next(error);
  }
});

router.delete("/categories/:categoryId/attributes/:attributeId", async (req, res, next) => {
  try {
    const attribute = await categoryRepository.disableAttribute(req.params.categoryId, req.params.attributeId);
    if (!attribute) return res.status(404).json({ message: "Category attribute not found." });
    res.json(attribute);
  } catch (error) {
    next(error);
  }
});

router.get("/products", async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT p.*, c.name AS category_name,
        COALESCE((
          SELECT json_agg(json_build_object('id', pi.id, 'url', pi.image_url, 'alt', pi.alt_text, 'order', pi.display_order) ORDER BY pi.display_order)
          FROM product_images pi
          WHERE pi.product_id = p.id
        ), '[]') AS images,
        COALESCE((
          SELECT json_agg(json_build_object(
            'id', pv.id,
            'name', pv.name,
            'sku', pv.sku,
            'size', pv.size,
            'color', pv.color,
            'model', pv.model,
            'price_adjustment', pv.price_adjustment,
            'stock_status', pv.stock_status,
            'display_order', pv.display_order,
            'is_active', pv.is_active
          ) ORDER BY pv.display_order, pv.name)
          FROM product_variants pv
          WHERE pv.product_id = p.id
        ), '[]') AS variants
       FROM products p
       LEFT JOIN categories c ON c.id = p.category_id
       GROUP BY p.id, c.name
       ORDER BY p.created_at DESC`
    );
    res.json(rows);
  } catch (error) {
    next(error);
  }
});

router.post("/products", async (req, res, next) => {
  const client = await pool.connect();
  try {
    const { name, description = "", price, category_id, stock_status = "in_stock", is_featured = false, is_visible = true, is_new_arrival = false, images = [], variants = [] } = req.body;
    if (!name || price === undefined) return res.status(400).json({ message: "Product name and price are required." });
    if (!stockStatuses.has(stock_status)) return res.status(400).json({ message: "Invalid stock status." });

    await client.query("BEGIN");
    const slug = await uniqueSlug("products", name);
    const { rows } = await client.query(
      `INSERT INTO products (name, slug, description, price, category_id, stock_status, is_featured, is_visible, is_new_arrival)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [name.trim(), slug, description.trim(), Number(price), category_id || null, stock_status, bool(is_featured), bool(is_visible), bool(is_new_arrival)]
    );
    await replaceProductImages(client, rows[0].id, images);
    await replaceProductVariants(client, rows[0].id, variants);
    await client.query("COMMIT");
    res.status(201).json(rows[0]);
  } catch (error) {
    await client.query("ROLLBACK");
    next(error);
  } finally {
    client.release();
  }
});

router.patch("/products/:id/status", async (req, res, next) => {
  try {
    const fields = [];
    const params = [];

    if (req.body.stock_status !== undefined) {
      if (!stockStatuses.has(req.body.stock_status)) {
        return res.status(400).json({ message: "Invalid stock status." });
      }
      params.push(req.body.stock_status);
      fields.push(`stock_status = $${params.length}`);
    }

    if (req.body.is_visible !== undefined) {
      params.push(bool(req.body.is_visible));
      fields.push(`is_visible = $${params.length}`);
    }

    if (!fields.length) {
      return res.status(400).json({ message: "Choose a product status or visibility value to update." });
    }

    params.push(req.params.id);
    const { rows } = await query(
      `UPDATE products
       SET ${fields.join(", ")}, updated_at = NOW()
       WHERE id = $${params.length}
       RETURNING id, stock_status, is_visible, updated_at`,
      params
    );
    if (!rows[0]) return res.status(404).json({ message: "Product not found." });
    res.json(rows[0]);
  } catch (error) {
    next(error);
  }
});

router.put("/products/:id", async (req, res, next) => {
  const client = await pool.connect();
  try {
    const { name, description = "", price, category_id, stock_status = "in_stock", is_featured = false, is_visible = true, is_new_arrival = false, images = [], variants = [] } = req.body;
    if (!name || price === undefined) return res.status(400).json({ message: "Product name and price are required." });
    if (!stockStatuses.has(stock_status)) return res.status(400).json({ message: "Invalid stock status." });

    await client.query("BEGIN");
    const slug = await uniqueSlug("products", name, req.params.id);
    const { rows } = await client.query(
      `UPDATE products
       SET name = $1, slug = $2, description = $3, price = $4, category_id = $5, stock_status = $6,
         is_featured = $7, is_visible = $8, is_new_arrival = $9, updated_at = NOW()
       WHERE id = $10
       RETURNING *`,
      [name.trim(), slug, description.trim(), Number(price), category_id || null, stock_status, bool(is_featured), bool(is_visible), bool(is_new_arrival), req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ message: "Product not found." });
    await replaceProductImages(client, req.params.id, images);
    await replaceProductVariants(client, req.params.id, variants);
    await client.query("COMMIT");
    res.json(rows[0]);
  } catch (error) {
    await client.query("ROLLBACK");
    next(error);
  } finally {
    client.release();
  }
});

router.delete("/products/:id", async (req, res, next) => {
  try {
    const { rowCount } = await query("DELETE FROM products WHERE id = $1", [req.params.id]);
    if (!rowCount) return res.status(404).json({ message: "Product not found." });
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

async function replaceProductImages(client, productId, images) {
  const normalized = Array.isArray(images) ? images.filter((image) => image.url || image.image_url).slice(0, 12) : [];
  if (normalized.length < 2) {
    throw Object.assign(new Error("Each product must have at least two images."), { status: 400 });
  }
  await client.query("DELETE FROM product_images WHERE product_id = $1", [productId]);
  for (let index = 0; index < normalized.length; index += 1) {
    const image = normalized[index];
    await client.query(
      `INSERT INTO product_images (product_id, image_url, alt_text, display_order)
       VALUES ($1, $2, $3, $4)`,
      [productId, image.url || image.image_url, image.alt || image.alt_text || "", index + 1]
    );
  }
}

async function replaceProductVariants(client, productId, variants) {
  const normalized = Array.isArray(variants)
    ? variants
        .filter((variant) => variant.name || variant.size || variant.color || variant.model || variant.sku)
        .map((variant, index) => ({
          name: String(variant.name || [variant.size, variant.color, variant.model].filter(Boolean).join(" / ") || variant.sku).trim(),
          sku: String(variant.sku || "").trim(),
          size: String(variant.size || "").trim(),
          color: String(variant.color || "").trim(),
          model: String(variant.model || "").trim(),
          priceAdjustment: Number(variant.price_adjustment ?? variant.priceAdjustment ?? 0) || 0,
          stockStatus: stockStatuses.has(variant.stock_status) ? variant.stock_status : "in_stock",
          displayOrder: Number(variant.display_order ?? variant.order ?? index + 1) || index + 1,
          isActive: variant.is_active === undefined ? true : bool(variant.is_active)
        }))
    : [];

  await client.query("DELETE FROM product_variants WHERE product_id = $1", [productId]);
  for (const variant of normalized) {
    await client.query(
      `INSERT INTO product_variants
       (product_id, name, sku, size, color, model, price_adjustment, stock_status, display_order, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        productId,
        variant.name,
        variant.sku,
        variant.size,
        variant.color,
        variant.model,
        variant.priceAdjustment,
        variant.stockStatus,
        variant.displayOrder,
        variant.isActive
      ]
    );
  }
}

router.get("/social-links", async (req, res, next) => {
  try {
    const { rows } = await query("SELECT * FROM social_links ORDER BY display_order, label");
    res.json(rows);
  } catch (error) {
    next(error);
  }
});

router.post("/social-links", async (req, res, next) => {
  try {
    const { label, platform, url = "", display_order = 0 } = req.body;
    if (!label || !platform) return res.status(400).json({ message: "Label and platform are required." });
    const { rows } = await query(
      `INSERT INTO social_links (label, platform, url, display_order)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [label.trim(), platform.trim(), url.trim(), Number(display_order) || 0]
    );
    res.status(201).json(rows[0]);
  } catch (error) {
    next(error);
  }
});

router.put("/social-links/:id", async (req, res, next) => {
  try {
    const { label, platform, url = "", display_order = 0 } = req.body;
    const { rows } = await query(
      `UPDATE social_links SET label = $1, platform = $2, url = $3, display_order = $4, updated_at = NOW()
       WHERE id = $5 RETURNING *`,
      [label.trim(), platform.trim(), url.trim(), Number(display_order) || 0, req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ message: "Social link not found." });
    res.json(rows[0]);
  } catch (error) {
    next(error);
  }
});

router.delete("/social-links/:id", async (req, res, next) => {
  try {
    const { rowCount } = await query("DELETE FROM social_links WHERE id = $1", [req.params.id]);
    if (!rowCount) return res.status(404).json({ message: "Social link not found." });
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

router.get("/announcements", async (req, res, next) => {
  try {
    const { rows } = await query("SELECT * FROM announcements ORDER BY created_at DESC");
    res.json(rows);
  } catch (error) {
    next(error);
  }
});

router.post("/announcements", async (req, res, next) => {
  try {
    const { title, body = "", is_active = true } = req.body;
    if (!title) return res.status(400).json({ message: "Announcement title is required." });
    const { rows } = await query(
      "INSERT INTO announcements (title, body, is_active) VALUES ($1, $2, $3) RETURNING *",
      [title.trim(), body.trim(), bool(is_active)]
    );
    res.status(201).json(rows[0]);
  } catch (error) {
    next(error);
  }
});

router.put("/announcements/:id", async (req, res, next) => {
  try {
    const { title, body = "", is_active = true } = req.body;
    const { rows } = await query(
      "UPDATE announcements SET title = $1, body = $2, is_active = $3, updated_at = NOW() WHERE id = $4 RETURNING *",
      [title.trim(), body.trim(), bool(is_active), req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ message: "Announcement not found." });
    res.json(rows[0]);
  } catch (error) {
    next(error);
  }
});

router.delete("/announcements/:id", async (req, res, next) => {
  try {
    const { rowCount } = await query("DELETE FROM announcements WHERE id = $1", [req.params.id]);
    if (!rowCount) return res.status(404).json({ message: "Announcement not found." });
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

router.get("/admins", requireSuperAdmin, async (req, res, next) => {
  try {
    const { rows } = await query("SELECT id, fullname, username, email, role, created_at FROM admins ORDER BY created_at DESC");
    res.json(rows);
  } catch (error) {
    next(error);
  }
});

router.post("/admins", requireSuperAdmin, async (req, res, next) => {
  try {
    const { fullname, username, email, password, role = "admin" } = req.body;
    if (!fullname || !username || !email || !password) return res.status(400).json({ message: "All admin fields are required." });
    if (!roles.has(role)) return res.status(400).json({ message: "Invalid admin role." });
    const hash = await bcrypt.hash(password, 12);
    const { rows } = await query(
      `INSERT INTO admins (fullname, username, email, password_hash, role)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, fullname, username, email, role, created_at`,
      [fullname.trim(), username.trim(), email.trim(), hash, role]
    );
    res.status(201).json(rows[0]);
  } catch (error) {
    next(error);
  }
});

router.put("/admins/:id", requireSuperAdmin, async (req, res, next) => {
  try {
    const { fullname, username, email, role = "admin", password = "" } = req.body;
    if (!roles.has(role)) return res.status(400).json({ message: "Invalid admin role." });
    const params = [fullname.trim(), username.trim(), email.trim(), role, req.params.id];
    let passwordSql = "";
    if (password) {
      params.push(await bcrypt.hash(password, 12));
      passwordSql = `, password_hash = $6`;
    }
    const { rows } = await query(
      `UPDATE admins SET fullname = $1, username = $2, email = $3, role = $4, updated_at = NOW() ${passwordSql}
       WHERE id = $5
       RETURNING id, fullname, username, email, role, created_at`,
      params
    );
    if (!rows[0]) return res.status(404).json({ message: "Admin not found." });
    res.json(rows[0]);
  } catch (error) {
    next(error);
  }
});

router.delete("/admins/:id", requireSuperAdmin, async (req, res, next) => {
  try {
    if (req.params.id === req.admin.id) {
      return res.status(400).json({ message: "You cannot delete your own account." });
    }
    const { rowCount } = await query("DELETE FROM admins WHERE id = $1", [req.params.id]);
    if (!rowCount) return res.status(404).json({ message: "Admin not found." });
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

module.exports = router;
