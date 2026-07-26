const bcrypt = require("bcrypt");
const { query } = require("../config/db");

const defaultSuperAdmin = {
  fullname: "Super Admin",
  username: "superadmin",
  email: "admin@example.com",
  password: "ChangeMe123!",
  role: "super_admin"
};

const settingDefaults = [
  ["website_name", "Habesha China Imports"],
  ["logo_url", ""],
  ["favicon_url", ""],
  ["mobile_app_logo_url", ""],
  ["mobile_splash_screen_url", ""],
  ["mobile_notification_icon_url", ""],
  ["browser_title", "Habesha China Imports"],
  ["meta_description", "Premium China import products available in Ethiopia."],
  ["seo_keywords", "china imports, ethiopia, clothes, shoes, electronics, wholesale"],
  ["hero_title", "Reliable China Imports for Every Ethiopian Home"],
  ["hero_subtitle", "Shop clothes, shoes, electronics, beauty products, kitchen items, toys, blankets, and more from one trusted importer."],
  ["hero_button_text", "Explore Products"],
  ["hero_button_link", "products.html"],
  ["hero_background_image", "https://images.unsplash.com/photo-1555529669-e69e7aa0ba9a?auto=format&fit=crop&w=1800&q=80"],
  ["promotional_banner", "New arrivals land every week. Reserve fast-moving products early."],
  ["home_heading_visible", "true"],
  ["home_heading", "Habesha Hub Marketplace"],
  ["home_supporting_sentence", "Browse products and marketplace listings from sellers across Ethiopia."],
  ["home_search_placeholder", "Search phones, shoes, beauty, home goods"],
  ["home_search_button_label", "Search"],
  ["home_categories_visible", "true"],
  ["home_categories_heading", "Shop by category"],
  ["home_category_limit", "11"],
  ["home_show_category_counts", "true"],
  ["home_products_visible", "true"],
  ["home_products_heading", "Fresh picks for you"],
  ["home_products_limit", "8"],
  ["home_marketplace_visible", "true"],
  ["home_marketplace_heading", "Latest seller listings"],
  ["home_marketplace_limit", "8"],
  ["show_public_posted_dates", "true"],
  ["home_trust_visible", "true"],
  ["home_trust_heading", "Simple, trusted, supported."],
  ["home_trust_subtitle", ""],
  ["home_trust_1_number", "01"],
  ["home_trust_1_title", "Trusted Sellers"],
  ["home_trust_1_description", "Approved marketplace sellers"],
  ["home_trust_1_visible", "true"],
  ["home_trust_1_order", "1"],
  ["home_trust_2_number", "02"],
  ["home_trust_2_title", "Secure Shopping"],
  ["home_trust_2_description", "Clear cart and order references"],
  ["home_trust_2_visible", "true"],
  ["home_trust_2_order", "2"],
  ["home_trust_3_number", "03"],
  ["home_trust_3_title", "Fast Support"],
  ["home_trust_3_description", "Phone and social support"],
  ["home_trust_3_visible", "true"],
  ["home_trust_3_order", "3"],
  ["home_seller_cta_visible", "true"],
  ["home_learn_cta_visible", "true"],
  ["support_header_visible", "true"],
  ["support_header_message", "Call us with your Cart ID for support."],
  ["buyer_ai_assistant_enabled", "true"],
  ["buyer_ai_assistant_name", "Habesha Hub AI Shopping Assistant"],
  ["buyer_ai_assistant_welcome", "Tell me what you want to buy and I will search published marketplace listings."],
  ["buyer_ai_assistant_prompts", "[\"Find phones under 50,000 ETB\",\"Show laptops suitable for programming\",\"Compare these products\",\"Find a gift for a child\",\"Show recently posted electronics\"]"],
  ["buyer_ai_assistant_max_products", "6"],
  ["buyer_ai_assistant_search_products", "true"],
  ["buyer_ai_assistant_search_marketplace", "true"],
  ["buyer_ai_assistant_show_home", "true"],
  ["buyer_ai_assistant_show_listing_pages", "true"],
  ["buyer_ai_assistant_show_search_pages", "true"],
  ["announcement_banner", "Call us with your order reference to confirm availability and pickup details."],
  ["about_title", "Your direct bridge to quality China imports"],
  ["about_description", "We source broad product categories for Ethiopian households, retailers, offices, and growing businesses with clear pricing and practical support."],
  ["about_images", "[]"],
  ["ethio_telecom", ""],
  ["safaricom", ""],
  ["email", "sales@example.com"],
  ["physical_address", "Addis Ababa, Ethiopia"],
  ["google_maps_link", ""],
  ["telegram_url", ""],
  ["whatsapp_url", ""],
  ["instagram_url", ""],
  ["tiktok_url", ""],
  ["tutorial_video_title", "How to use Habesha Hub"],
  ["tutorial_video_description", "Watch this quick guide before submitting your cart request."],
  ["tutorial_button_text", "Press here for tutorial on how to use Habesha Hub"],
  ["tutorial_video_url", ""],
  ["tutorial_video_enabled", "false"],
  ["tutorial_videos_heading", "Learn Habesha Hub in Minutes"],
  ["tutorial_videos_description", "Everything you need to know about buying, selling, contacting sellers, and delivery."],
  ["tutorial_how_to_order_title", "How to Order"],
  ["tutorial_how_to_order_description", "Learn how to browse products, select available options, add items to your cart, and place an order."],
  ["tutorial_how_to_order_youtube_url", ""],
  ["tutorial_how_to_order_youtube_id", ""],
  ["tutorial_how_to_order_visible", "true"],
  ["tutorial_how_to_order_order", "1"],
  ["tutorial_how_to_sell_title", "How to Sell on Habesha Hub"],
  ["tutorial_how_to_sell_description", "Learn how to create a seller account, upload product photos, complete a listing, and submit it for review."],
  ["tutorial_how_to_sell_youtube_url", ""],
  ["tutorial_how_to_sell_youtube_id", ""],
  ["tutorial_how_to_sell_visible", "true"],
  ["tutorial_how_to_sell_order", "2"],
  ["tutorial_contact_seller_title", "How to Contact a Seller"],
  ["tutorial_contact_seller_description", "Learn how to ask questions, discuss product details, and contact a seller safely."],
  ["tutorial_contact_seller_youtube_url", ""],
  ["tutorial_contact_seller_youtube_id", ""],
  ["tutorial_contact_seller_visible", "true"],
  ["tutorial_contact_seller_order", "3"],
  ["tutorial_delivery_title", "How Delivery Works"],
  ["tutorial_delivery_description", "Learn how delivery arrangements, order confirmation, and product collection work on Habesha Hub."],
  ["tutorial_delivery_youtube_url", ""],
  ["tutorial_delivery_youtube_id", ""],
  ["tutorial_delivery_visible", "true"],
  ["tutorial_delivery_order", "4"],
  ["footer_text", "Quality import products for homes, shops, and businesses across Ethiopia."],
  ["copyright", "2026 Habesha China Imports. All rights reserved."],
  ["quick_links", "[{\"label\":\"Products\",\"url\":\"products.html\"},{\"label\":\"Categories\",\"url\":\"categories.html\"},{\"label\":\"Contact\",\"url\":\"contact.html\"}]"]
];

const socialDefaults = [
  ["Facebook", "facebook", ""],
  ["Instagram", "instagram", ""],
  ["Telegram", "telegram", ""],
  ["WhatsApp", "whatsapp", ""],
  ["TikTok", "tiktok", ""],
  ["YouTube", "youtube", ""]
];

async function initializeDatabase() {
  await query(`CREATE EXTENSION IF NOT EXISTS pgcrypto`);

  await query(`
    CREATE TABLE IF NOT EXISTS admins (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      fullname TEXT NOT NULL,
      username TEXT NOT NULL UNIQUE,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('super_admin', 'admin')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS categories (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      name TEXT NOT NULL UNIQUE,
      slug TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL DEFAULT '',
      image_url TEXT NOT NULL DEFAULT '',
      parent_category_id UUID REFERENCES categories(id) ON DELETE RESTRICT,
      icon_url TEXT NOT NULL DEFAULT '',
      banner_url TEXT NOT NULL DEFAULT '',
      display_order INTEGER NOT NULL DEFAULT 0,
      is_featured BOOLEAN NOT NULL DEFAULT FALSE,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      seo_title TEXT NOT NULL DEFAULT '',
      seo_description TEXT NOT NULL DEFAULT '',
      deleted_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT categories_parent_not_self CHECK (parent_category_id IS NULL OR parent_category_id <> id)
    )
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS category_attributes (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      category_id UUID NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      key TEXT NOT NULL,
      input_type TEXT NOT NULL CHECK (input_type IN ('text', 'number', 'select', 'multi_select', 'boolean')),
      is_required BOOLEAN NOT NULL DEFAULT FALSE,
      is_filterable BOOLEAN NOT NULL DEFAULT FALSE,
      is_searchable BOOLEAN NOT NULL DEFAULT TRUE,
      display_order INTEGER NOT NULL DEFAULT 0,
      options_json JSONB NOT NULL DEFAULT '[]'::jsonb,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (category_id, key)
    )
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS products (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      category_id UUID REFERENCES categories(id) ON DELETE SET NULL,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL DEFAULT '',
      price NUMERIC(12, 2) NOT NULL CHECK (price >= 0),
      stock_status TEXT NOT NULL CHECK (stock_status IN ('in_stock', 'low_stock', 'out_of_stock')),
      is_featured BOOLEAN NOT NULL DEFAULT FALSE,
      is_visible BOOLEAN NOT NULL DEFAULT TRUE,
      is_new_arrival BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS product_images (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      image_url TEXT NOT NULL,
      alt_text TEXT NOT NULL DEFAULT '',
      display_order INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS product_variants (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      sku TEXT NOT NULL DEFAULT '',
      size TEXT NOT NULL DEFAULT '',
      color TEXT NOT NULL DEFAULT '',
      model TEXT NOT NULL DEFAULT '',
      price_adjustment NUMERIC(12, 2) NOT NULL DEFAULT 0,
      stock_status TEXT NOT NULL CHECK (stock_status IN ('in_stock', 'low_stock', 'out_of_stock')) DEFAULT 'in_stock',
      display_order INTEGER NOT NULL DEFAULT 0,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS carts (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      cart_code TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL CHECK (status IN ('pending', 'confirmed', 'completed', 'cancelled')) DEFAULT 'pending',
      customer_name TEXT NOT NULL DEFAULT '',
      customer_phone TEXT NOT NULL DEFAULT '',
      note TEXT NOT NULL DEFAULT '',
      total NUMERIC(12, 2) NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS cart_items (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      cart_id UUID NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
      product_id UUID REFERENCES products(id) ON DELETE SET NULL,
      variant_id UUID REFERENCES product_variants(id) ON DELETE SET NULL,
      product_name TEXT NOT NULL,
      variant_label TEXT NOT NULL DEFAULT '',
      unit_price NUMERIC(12, 2) NOT NULL CHECK (unit_price >= 0),
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await query(`ALTER TABLE cart_items ADD COLUMN IF NOT EXISTS variant_id UUID REFERENCES product_variants(id) ON DELETE SET NULL`);
  await query(`ALTER TABLE cart_items ADD COLUMN IF NOT EXISTS variant_label TEXT NOT NULL DEFAULT ''`);

  await query(`
    CREATE TABLE IF NOT EXISTS site_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL DEFAULT '',
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS social_links (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      label TEXT NOT NULL,
      platform TEXT NOT NULL,
      url TEXT NOT NULL DEFAULT '',
      display_order INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS contact_phone_numbers (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      label TEXT NOT NULL,
      phone_number TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'other',
      display_order INTEGER NOT NULL DEFAULT 0,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS announcements (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      title TEXT NOT NULL,
      body TEXT NOT NULL DEFAULT '',
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS homepage_sections (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      section_key TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL DEFAULT '',
      content JSONB NOT NULL DEFAULT '{}'::jsonb,
      display_order INTEGER NOT NULL DEFAULT 0,
      is_visible BOOLEAN NOT NULL DEFAULT TRUE,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS notifications (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      recipient_type TEXT NOT NULL CHECK (recipient_type IN ('customer', 'seller', 'admin', 'super_admin', 'all_admins', 'all_sellers', 'system')),
      recipient_id TEXT NOT NULL DEFAULT '',
      actor_type TEXT NOT NULL DEFAULT 'system',
      actor_id TEXT NOT NULL DEFAULT '',
      notification_type TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL DEFAULT '',
      link_url TEXT NOT NULL DEFAULT '',
      entity_type TEXT NOT NULL DEFAULT '',
      entity_id TEXT NOT NULL DEFAULT '',
      priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
      is_read BOOLEAN NOT NULL DEFAULT FALSE,
      read_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      expires_at TIMESTAMPTZ,
      metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
      event_key TEXT NOT NULL DEFAULT ''
    )
  `);

  await query("CREATE INDEX IF NOT EXISTS idx_notifications_recipient_read ON notifications (recipient_type, recipient_id, is_read)");
  await query("CREATE INDEX IF NOT EXISTS idx_notifications_recipient_created ON notifications (recipient_type, recipient_id, created_at DESC)");
  await query("CREATE INDEX IF NOT EXISTS idx_notifications_entity ON notifications (entity_type, entity_id)");
  await query("CREATE INDEX IF NOT EXISTS idx_notifications_created ON notifications (created_at DESC)");
  await query("CREATE INDEX IF NOT EXISTS idx_notifications_expires ON notifications (expires_at)");
  await query("CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_event_key ON notifications (event_key) WHERE event_key <> ''");

  console.log("Tables created");
  await seedInitialData();
}

async function seedInitialData() {
  await ensureDefaultSuperAdmin();

  for (const [key, value] of settingDefaults) {
    await query(
      `INSERT INTO site_settings (key, value)
       VALUES ($1, $2)
       ON CONFLICT (key) DO NOTHING`,
      [key, value]
    );
  }

  const { rows: socialCount } = await query("SELECT COUNT(*)::int AS count FROM social_links");
  if (socialCount[0].count === 0) {
    for (let index = 0; index < socialDefaults.length; index += 1) {
      const [label, platform, url] = socialDefaults[index];
      await query(
        `INSERT INTO social_links (label, platform, url, display_order)
         VALUES ($1, $2, $3, $4)`,
        [label, platform, url, index + 1]
      );
    }
  }

  const { rows: phoneCount } = await query("SELECT COUNT(*)::int AS count FROM contact_phone_numbers");
  if (phoneCount[0].count === 0) {
    const ethio = settingDefaults.find(([key]) => key === "ethio_telecom")?.[1] || "";
    const safaricom = settingDefaults.find(([key]) => key === "safaricom")?.[1] || "";
    await query(
      `INSERT INTO contact_phone_numbers (label, phone_number, type, display_order)
       VALUES
        ('Ethio Telecom', $1, 'ethio', 1),
        ('Safaricom', $2, 'safaricom', 2)`,
      [ethio, safaricom]
    );
  }

  const { rows: categoryCount } = await query("SELECT COUNT(*)::int AS count FROM categories");
  if (categoryCount[0].count === 0) {
    const categories = [
      ["Clothes", "clothes", "Everyday clothing and fashion essentials.", "https://images.unsplash.com/photo-1489987707025-afc232f7ea0f?auto=format&fit=crop&w=1000&q=80", 1, true],
      ["Shoes", "shoes", "Comfortable shoes for adults and children.", "https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=1000&q=80", 2, true],
      ["Electronics", "electronics", "Practical electronics, accessories, and gadgets.", "https://images.unsplash.com/photo-1516321318423-f06f85e504b3?auto=format&fit=crop&w=1000&q=80", 3, true],
      ["Home & Kitchen", "home-kitchen", "Useful home, kitchen, and organization items.", "https://images.unsplash.com/photo-1556911220-bff31c812dba?auto=format&fit=crop&w=1000&q=80", 4, true],
      ["Children's Toys", "childrens-toys", "Colorful toys and learning products.", "https://images.unsplash.com/photo-1566576912321-d58ddd7a6088?auto=format&fit=crop&w=1000&q=80", 5, false],
      ["Beauty Products", "beauty-products", "Beauty, care, and personal accessories.", "https://images.unsplash.com/photo-1596462502278-27bfdc403348?auto=format&fit=crop&w=1000&q=80", 6, false]
    ];

    for (const item of categories) {
      await query(
        `INSERT INTO categories (name, slug, description, image_url, display_order, is_featured)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        item
      );
    }
  }

  const { rows: productCount } = await query("SELECT COUNT(*)::int AS count FROM products");
  if (productCount[0].count === 0) {
    const { rows: categories } = await query("SELECT id, slug FROM categories");
    const categoryBySlug = Object.fromEntries(categories.map((category) => [category.slug, category.id]));
    const products = [
      ["Women's Casual Jacket", "womens-casual-jacket", "Lightweight jacket suitable for everyday wear and retail resale.", 1850, "clothes", true, true],
      ["Comfort Sport Sneakers", "comfort-sport-sneakers", "Durable casual sneakers with soft inner support.", 2200, "shoes", true, true],
      ["Rechargeable LED Desk Lamp", "rechargeable-led-desk-lamp", "Compact lamp with adjustable brightness for home and office.", 1450, "electronics", true, false],
      ["Kitchen Storage Set", "kitchen-storage-set", "Stackable storage containers for tidy kitchen organization.", 980, "home-kitchen", false, true]
    ];

    for (const [name, slug, description, price, categorySlug, featured, newest] of products) {
      const { rows } = await query(
        `INSERT INTO products (name, slug, description, price, category_id, stock_status, is_featured, is_new_arrival)
         VALUES ($1, $2, $3, $4, $5, 'in_stock', $6, $7)
         RETURNING id`,
        [name, slug, description, price, categoryBySlug[categorySlug], featured, newest]
      );
      const productId = rows[0].id;
      const imageBase = categorySlug === "electronics" ? "photo-1516321318423-f06f85e504b3" : categorySlug === "shoes" ? "photo-1542291026-7eec264c27ff" : categorySlug === "home-kitchen" ? "photo-1556911220-bff31c812dba" : "photo-1489987707025-afc232f7ea0f";
      await query(
        `INSERT INTO product_images (product_id, image_url, alt_text, display_order)
         VALUES ($1, $2, $3, 1), ($1, $4, $3, 2)`,
        [
          productId,
          `https://images.unsplash.com/${imageBase}?auto=format&fit=crop&w=1000&q=80`,
          name,
          `https://images.unsplash.com/${imageBase}?auto=format&fit=crop&w=1200&q=70`
        ]
      );
      if (categorySlug === "shoes") {
        await query(
          `INSERT INTO product_variants (product_id, name, sku, size, color, display_order)
           VALUES
            ($1, 'Size 39 / Black', 'SHOE-39-BLK', '39', 'Black', 1),
            ($1, 'Size 40 / Black', 'SHOE-40-BLK', '40', 'Black', 2),
            ($1, 'Size 41 / White', 'SHOE-41-WHT', '41', 'White', 3),
            ($1, 'Size 42 / Brown', 'SHOE-42-BRN', '42', 'Brown', 4)`,
          [productId]
        );
      }
    }
  }
}

async function ensureDefaultSuperAdmin(options = {}) {
  const { resetPassword = false } = options;
  const { rows } = await query(
    `SELECT id, username, email, role
     FROM admins
     WHERE username = $1 OR email = $2
     ORDER BY username = $1 DESC
     LIMIT 1`,
    [defaultSuperAdmin.username, defaultSuperAdmin.email]
  );

  const passwordHash = await bcrypt.hash(defaultSuperAdmin.password, 12);
  const existing = rows[0];

  if (!existing) {
    await query(
      `INSERT INTO admins (fullname, username, email, password_hash, role)
       VALUES ($1, $2, $3, $4, $5)`,
      [
        defaultSuperAdmin.fullname,
        defaultSuperAdmin.username,
        defaultSuperAdmin.email,
        passwordHash,
        defaultSuperAdmin.role
      ]
    );
    console.log("Super admin created");
    return { action: "created", username: defaultSuperAdmin.username };
  }

  if (resetPassword || existing.username !== defaultSuperAdmin.username || existing.role !== defaultSuperAdmin.role) {
    await query(
      `UPDATE admins
       SET fullname = $1, username = $2, email = $3, password_hash = $4, role = $5, updated_at = NOW()
       WHERE id = $6`,
      [
        defaultSuperAdmin.fullname,
        defaultSuperAdmin.username,
        defaultSuperAdmin.email,
        passwordHash,
        defaultSuperAdmin.role,
        existing.id
      ]
    );
    console.log(resetPassword ? "Super admin password reset" : "Super admin repaired");
    return { action: resetPassword ? "reset" : "repaired", username: defaultSuperAdmin.username };
  }

  console.log("Super admin already exists");
  return { action: "exists", username: defaultSuperAdmin.username };
}

module.exports = { initializeDatabase, ensureDefaultSuperAdmin, defaultSuperAdmin };
