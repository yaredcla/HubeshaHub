const express = require("express");
const { query } = require("../config/db");

const router = express.Router();

function rowsToSettings(rows) {
  return rows.reduce((settings, row) => {
    settings[row.key] = row.value;
    return settings;
  }, {});
}

function extractYouTubeVideoId(url) {
  if (!url || typeof url !== "string") return "";
  try {
    const parsed = new URL(url.trim());
    const hostname = parsed.hostname.replace(/^www\./, "").toLowerCase();
    let videoId = "";

    if (hostname === "youtu.be") {
      videoId = parsed.pathname.split("/").filter(Boolean)[0] || "";
    } else if (hostname === "youtube.com" || hostname.endsWith(".youtube.com")) {
      const parts = parsed.pathname.split("/").filter(Boolean);
      if (parsed.pathname === "/watch") {
        videoId = parsed.searchParams.get("v") || "";
      } else if (parts[0] === "shorts" || parts[0] === "embed") {
        videoId = parts[1] || "";
      }
    }

    return /^[A-Za-z0-9_-]{11}$/.test(videoId) ? videoId : "";
  } catch {
    return "";
  }
}

function youtubeEmbedUrl(url) {
  const videoId = extractYouTubeVideoId(url);
  return videoId ? `https://www.youtube.com/embed/${videoId}` : "";
}

function cloudinaryVideoPlaybackUrl(url) {
  if (!url || typeof url !== "string") return "";
  try {
    const parsed = new URL(url.trim());
    if (!parsed.hostname.endsWith("cloudinary.com") || !parsed.pathname.includes("/video/upload/")) {
      return "";
    }
    if (parsed.pathname.match(/\.(mp4|webm|mov)$/i)) return parsed.toString();
    parsed.pathname = `${parsed.pathname}.mp4`;
    return parsed.toString();
  } catch {
    return "";
  }
}

function cloudinaryVideoPosterUrl(url) {
  if (!url || typeof url !== "string") return "";
  try {
    const parsed = new URL(url.trim());
    if (!parsed.hostname.endsWith("cloudinary.com") || !parsed.pathname.includes("/video/upload/")) {
      return "";
    }
    parsed.pathname = parsed.pathname.replace(/\.(mp4|webm|mov)$/i, ".jpg");
    if (!parsed.pathname.match(/\.jpg$/i)) parsed.pathname = `${parsed.pathname}.jpg`;
    return parsed.toString();
  } catch {
    return "";
  }
}

async function getProductBySlugOrId(value) {
  const { rows } = await query(
    `SELECT p.*, c.name AS category_name, c.slug AS category_slug,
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
           'order', pv.display_order
         ) ORDER BY pv.display_order, pv.name)
         FROM product_variants pv
         WHERE pv.product_id = p.id AND pv.is_active = TRUE
       ), '[]') AS variants
     FROM products p
     LEFT JOIN categories c ON c.id = p.category_id
     WHERE p.is_visible = TRUE AND (p.slug = $1 OR p.id::text = $1)
     GROUP BY p.id, c.name, c.slug`,
    [value]
  );
  return rows[0];
}

router.get("/site", async (req, res, next) => {
  try {
    const [settings, socialLinks, announcements, phoneNumbers] = await Promise.all([
      query("SELECT key, value FROM site_settings"),
      query("SELECT * FROM social_links ORDER BY display_order, label"),
      query("SELECT * FROM announcements WHERE is_active = TRUE ORDER BY created_at DESC"),
      query("SELECT * FROM contact_phone_numbers WHERE is_active = TRUE ORDER BY display_order, label")
    ]);
    const settingsMap = rowsToSettings(settings.rows);
    const ethio = phoneNumbers.rows.find((item) => item.type === "ethio")?.phone_number || settingsMap.ethio_telecom || "";
    const safaricom = phoneNumbers.rows.find((item) => item.type === "safaricom")?.phone_number || settingsMap.safaricom || "";
    settingsMap.ethio_telecom = ethio;
    settingsMap.safaricom = safaricom;
    const cloudinaryVideoUrl = cloudinaryVideoPlaybackUrl(settingsMap.tutorial_video_cloudinary_url || "");
    const tutorialVideo = {
      title: settingsMap.tutorial_video_title || "",
      description: settingsMap.tutorial_video_description || "",
      url: cloudinaryVideoUrl || settingsMap.tutorial_video_url || "",
      video_url: cloudinaryVideoUrl,
      poster_url: cloudinaryVideoPosterUrl(cloudinaryVideoUrl),
      video_public_id: settingsMap.tutorial_video_public_id || "",
      duration: settingsMap.tutorial_video_duration || "",
      format: settingsMap.tutorial_video_format || "",
      youtube_url: settingsMap.tutorial_video_url || "",
      embed_url: youtubeEmbedUrl(settingsMap.tutorial_video_url || ""),
      visible: settingsMap.tutorial_video_enabled === "true",
      is_visible: settingsMap.tutorial_video_enabled === "true"
    };
    res.json({
      settings: settingsMap,
      socialLinks: socialLinks.rows,
      announcements: announcements.rows,
      phoneNumbers: phoneNumbers.rows,
      tutorialVideo
    });
  } catch (error) {
    next(error);
  }
});

router.get("/categories", async (req, res, next) => {
  try {
    const search = `%${(req.query.search || "").trim()}%`;
    const { rows } = await query(
      `SELECT c.*,
        COUNT(p.id)::int AS product_count
       FROM categories c
       LEFT JOIN products p ON p.category_id = c.id AND p.is_visible = TRUE
       WHERE ($1 = '%%' OR c.name ILIKE $1 OR c.description ILIKE $1)
       GROUP BY c.id
       ORDER BY c.display_order, c.name`,
      [search]
    );
    res.json(rows);
  } catch (error) {
    next(error);
  }
});

router.get("/products", async (req, res, next) => {
  try {
    const page = Math.max(Number(req.query.page) || 1, 1);
    const limit = Math.min(Math.max(Number(req.query.limit) || 12, 1), 48);
    const offset = (page - 1) * limit;
    const search = `%${(req.query.search || "").trim()}%`;
    const category = (req.query.category || "").trim();
    const featuredOnly = req.query.featured === "true";
    const newOnly = req.query.new === "true";

    const params = [search, category, featuredOnly, newOnly, limit, offset];
    const where = `
      p.is_visible = TRUE
      AND ($1 = '%%' OR p.name ILIKE $1 OR p.description ILIKE $1 OR c.name ILIKE $1)
      AND ($2 = '' OR c.slug = $2 OR c.id::text = $2)
      AND ($3 = FALSE OR p.is_featured = TRUE)
      AND ($4 = FALSE OR p.is_new_arrival = TRUE)
    `;

    const [items, count] = await Promise.all([
      query(
        `SELECT p.*, c.name AS category_name, c.slug AS category_slug,
          COALESCE((
            SELECT json_agg(json_build_object('id', pi.id, 'url', pi.image_url, 'alt', pi.alt_text, 'order', pi.display_order) ORDER BY pi.display_order)
            FROM product_images pi
            WHERE pi.product_id = p.id
          ), '[]') AS images,
          COALESCE((
            SELECT json_agg(json_build_object('id', pv.id, 'name', pv.name, 'sku', pv.sku, 'size', pv.size, 'color', pv.color, 'model', pv.model, 'price_adjustment', pv.price_adjustment, 'stock_status', pv.stock_status, 'order', pv.display_order) ORDER BY pv.display_order, pv.name)
            FROM product_variants pv
            WHERE pv.product_id = p.id AND pv.is_active = TRUE
          ), '[]') AS variants
         FROM products p
         LEFT JOIN categories c ON c.id = p.category_id
         WHERE ${where}
         GROUP BY p.id, c.name, c.slug
         ORDER BY p.created_at DESC
         LIMIT $5 OFFSET $6`,
        params
      ),
      query(
        `SELECT COUNT(*)::int AS total
         FROM products p
         LEFT JOIN categories c ON c.id = p.category_id
         WHERE ${where}`,
        params.slice(0, 4)
      )
    ]);

    res.json({
      items: items.rows,
      page,
      limit,
      total: count.rows[0].total,
      totalPages: Math.ceil(count.rows[0].total / limit)
    });
  } catch (error) {
    next(error);
  }
});

router.get("/products/:value", async (req, res, next) => {
  try {
    const product = await getProductBySlugOrId(req.params.value);
    if (!product) {
      return res.status(404).json({ message: "Product not found." });
    }
    res.json(product);
  } catch (error) {
    next(error);
  }
});

module.exports = router;
