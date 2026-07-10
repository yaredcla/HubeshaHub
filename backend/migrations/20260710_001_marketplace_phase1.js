module.exports = {
  name: "20260710_001_marketplace_phase1",
  async up(client) {
    await client.query(`CREATE EXTENSION IF NOT EXISTS pgcrypto`);

    await client.query(`ALTER TABLE categories ADD COLUMN IF NOT EXISTS allow_seller_listings BOOLEAN NOT NULL DEFAULT FALSE`);
    await client.query(`ALTER TABLE categories ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE`);
    await client.query(`ALTER TABLE categories ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0`);
    await client.query(`UPDATE categories SET sort_order = display_order WHERE sort_order = 0 AND display_order <> 0`);

    await client.query(`
      CREATE TABLE IF NOT EXISTS marketplace_sellers (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        google_sub TEXT NOT NULL UNIQUE,
        email TEXT NOT NULL UNIQUE,
        full_name TEXT NOT NULL DEFAULT '',
        profile_image_url TEXT NOT NULL DEFAULT '',
        phone_number TEXT NOT NULL DEFAULT '',
        whatsapp_number TEXT NOT NULL DEFAULT '',
        business_name TEXT NOT NULL DEFAULT '',
        location TEXT NOT NULL DEFAULT '',
        seller_status TEXT NOT NULL DEFAULT 'pending' CHECK (seller_status IN ('pending', 'active', 'suspended', 'rejected')),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        last_login_at TIMESTAMPTZ
      )
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS marketplace_category_requests (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        seller_id UUID NOT NULL REFERENCES marketplace_sellers(id) ON DELETE CASCADE,
        requested_name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
        admin_note TEXT NOT NULL DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        reviewed_at TIMESTAMPTZ,
        reviewed_by_admin_id UUID REFERENCES admins(id) ON DELETE SET NULL
      )
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS marketplace_listings (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        seller_id UUID NOT NULL REFERENCES marketplace_sellers(id) ON DELETE RESTRICT,
        category_id UUID NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
        title TEXT NOT NULL,
        slug TEXT NOT NULL UNIQUE,
        description TEXT NOT NULL DEFAULT '',
        condition TEXT NOT NULL DEFAULT 'new' CHECK (condition IN ('new', 'used', 'refurbished')),
        price_etb NUMERIC(12, 2) NOT NULL CHECK (price_etb >= 0),
        stock_quantity INTEGER NOT NULL DEFAULT 0 CHECK (stock_quantity >= 0),
        location TEXT NOT NULL DEFAULT '',
        brand TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'pending_review', 'approved_for_payment', 'payment_pending', 'published', 'paused', 'sold', 'rejected', 'expired')),
        rejection_reason TEXT NOT NULL DEFAULT '',
        is_featured BOOLEAN NOT NULL DEFAULT FALSE,
        featured_until TIMESTAMPTZ,
        published_at TIMESTAMPTZ,
        expires_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS marketplace_listing_images (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        listing_id UUID NOT NULL REFERENCES marketplace_listings(id) ON DELETE CASCADE,
        image_url TEXT NOT NULL,
        cloudinary_public_id TEXT NOT NULL DEFAULT '',
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS marketplace_listing_variants (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        listing_id UUID NOT NULL REFERENCES marketplace_listings(id) ON DELETE CASCADE,
        label TEXT NOT NULL,
        sku TEXT NOT NULL DEFAULT '',
        price_adjustment_etb NUMERIC(12, 2) NOT NULL DEFAULT 0,
        stock_quantity INTEGER NOT NULL DEFAULT 0 CHECK (stock_quantity >= 0),
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS marketplace_listing_fee_plans (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        price_etb NUMERIC(12, 2) NOT NULL CHECK (price_etb >= 0),
        duration_days INTEGER NOT NULL CHECK (duration_days > 0),
        listing_limit INTEGER NOT NULL DEFAULT 1 CHECK (listing_limit > 0),
        is_featured_plan BOOLEAN NOT NULL DEFAULT FALSE,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS marketplace_listing_payments (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        seller_id UUID NOT NULL REFERENCES marketplace_sellers(id) ON DELETE RESTRICT,
        listing_id UUID NOT NULL REFERENCES marketplace_listings(id) ON DELETE RESTRICT,
        fee_plan_id UUID NOT NULL REFERENCES marketplace_listing_fee_plans(id) ON DELETE RESTRICT,
        amount_etb NUMERIC(12, 2) NOT NULL CHECK (amount_etb >= 0),
        payment_provider TEXT NOT NULL DEFAULT '',
        transaction_reference TEXT UNIQUE,
        payment_status TEXT NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('pending', 'successful', 'failed', 'cancelled')),
        verified_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS marketplace_orders (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        cart_code TEXT NOT NULL UNIQUE,
        seller_id UUID REFERENCES marketplace_sellers(id) ON DELETE RESTRICT,
        buyer_name TEXT NOT NULL DEFAULT '',
        buyer_phone TEXT NOT NULL DEFAULT '',
        buyer_note TEXT NOT NULL DEFAULT '',
        total_etb NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (total_etb >= 0),
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'preparing', 'ready', 'completed', 'cancelled')),
        source TEXT NOT NULL DEFAULT 'marketplace' CHECK (source IN ('marketplace', 'habesha_hub')),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS marketplace_order_items (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        order_id UUID NOT NULL REFERENCES marketplace_orders(id) ON DELETE CASCADE,
        listing_id UUID NOT NULL REFERENCES marketplace_listings(id) ON DELETE RESTRICT,
        variant_id UUID REFERENCES marketplace_listing_variants(id) ON DELETE SET NULL,
        product_title_snapshot TEXT NOT NULL,
        variant_label_snapshot TEXT NOT NULL DEFAULT '',
        unit_price_etb NUMERIC(12, 2) NOT NULL CHECK (unit_price_etb >= 0),
        quantity INTEGER NOT NULL CHECK (quantity > 0),
        subtotal_etb NUMERIC(12, 2) NOT NULL CHECK (subtotal_etb >= 0),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS marketplace_audit_logs (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        actor_type TEXT NOT NULL CHECK (actor_type IN ('seller', 'admin', 'super_admin', 'system')),
        actor_id UUID,
        action TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_id UUID,
        metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    await client.query(`CREATE INDEX IF NOT EXISTS idx_marketplace_sellers_status ON marketplace_sellers(seller_status)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_marketplace_category_requests_seller_id ON marketplace_category_requests(seller_id)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_marketplace_category_requests_status ON marketplace_category_requests(status)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_marketplace_listings_seller_id ON marketplace_listings(seller_id)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_marketplace_listings_category_id ON marketplace_listings(category_id)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_marketplace_listings_status ON marketplace_listings(status)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_marketplace_listings_slug ON marketplace_listings(slug)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_marketplace_listings_created_at ON marketplace_listings(created_at)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_marketplace_listings_title_search ON marketplace_listings USING GIN (to_tsvector('simple', title))`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_marketplace_listing_images_listing_id ON marketplace_listing_images(listing_id)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_marketplace_listing_variants_listing_id ON marketplace_listing_variants(listing_id)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_marketplace_listing_payments_seller_id ON marketplace_listing_payments(seller_id)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_marketplace_listing_payments_listing_id ON marketplace_listing_payments(listing_id)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_marketplace_listing_payments_transaction_reference ON marketplace_listing_payments(transaction_reference)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_marketplace_orders_cart_code ON marketplace_orders(cart_code)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_marketplace_orders_seller_id ON marketplace_orders(seller_id)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_marketplace_orders_created_at ON marketplace_orders(created_at)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_marketplace_order_items_order_id ON marketplace_order_items(order_id)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_marketplace_order_items_listing_id ON marketplace_order_items(listing_id)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_marketplace_audit_logs_actor ON marketplace_audit_logs(actor_type, actor_id)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_marketplace_audit_logs_entity ON marketplace_audit_logs(entity_type, entity_id)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_marketplace_audit_logs_created_at ON marketplace_audit_logs(created_at)`);
  }
};
