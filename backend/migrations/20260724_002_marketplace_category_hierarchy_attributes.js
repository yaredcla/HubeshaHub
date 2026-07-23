module.exports = {
  name: "20260724_002_marketplace_category_hierarchy_attributes",
  async up(client) {
    await client.query(`ALTER TABLE categories ADD COLUMN IF NOT EXISTS parent_category_id UUID REFERENCES categories(id) ON DELETE RESTRICT`);
    await client.query(`ALTER TABLE categories ADD COLUMN IF NOT EXISTS icon_url TEXT NOT NULL DEFAULT ''`);
    await client.query(`ALTER TABLE categories ADD COLUMN IF NOT EXISTS banner_url TEXT NOT NULL DEFAULT ''`);
    await client.query(`ALTER TABLE categories ADD COLUMN IF NOT EXISTS seo_title TEXT NOT NULL DEFAULT ''`);
    await client.query(`ALTER TABLE categories ADD COLUMN IF NOT EXISTS seo_description TEXT NOT NULL DEFAULT ''`);
    await client.query(`ALTER TABLE categories ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ`);

    await client.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'categories_parent_not_self'
        ) THEN
          ALTER TABLE categories
          ADD CONSTRAINT categories_parent_not_self
          CHECK (parent_category_id IS NULL OR parent_category_id <> id);
        END IF;
      END $$;
    `);

    await client.query(`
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

    await client.query(`
      CREATE TABLE IF NOT EXISTS listing_attribute_values (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        listing_id UUID NOT NULL REFERENCES marketplace_listings(id) ON DELETE CASCADE,
        category_attribute_id UUID NOT NULL REFERENCES category_attributes(id) ON DELETE RESTRICT,
        value_text TEXT,
        value_number NUMERIC(14, 4),
        value_boolean BOOLEAN,
        value_json JSONB,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (listing_id, category_attribute_id)
      )
    `);

    await client.query(`CREATE INDEX IF NOT EXISTS idx_categories_parent_category_id ON categories(parent_category_id)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_categories_active_order ON categories(is_active, display_order, sort_order, name)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_categories_featured_order ON categories(is_featured, is_active, display_order, sort_order, name)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_category_attributes_category_active ON category_attributes(category_id, is_active, display_order, name)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_listing_attribute_values_listing ON listing_attribute_values(listing_id)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_listing_attribute_values_attribute ON listing_attribute_values(category_attribute_id)`);
  }
};
