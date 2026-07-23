require("dotenv").config();

const { pool } = require("../config/db");

const templates = {
  Smartphones: [["Brand", "text"], ["Model", "text"], ["RAM", "text"], ["Storage", "text"], ["Color", "text"], ["Condition", "select", ["New", "Used", "Refurbished"]], ["Warranty", "text"]],
  Laptops: [["Brand", "text"], ["Processor", "text"], ["RAM", "text"], ["Storage", "text"], ["Graphics", "text"], ["Screen Size", "text"], ["Operating System", "text"], ["Condition", "select", ["New", "Used", "Refurbished"]], ["Warranty", "text"]],
  Shoes: [["Brand", "text"], ["Size", "text"], ["Color", "text"], ["Material", "text"], ["Gender", "select", ["Men", "Women", "Children", "Unisex"]], ["Condition", "select", ["New", "Used"]]],
  Furniture: [["Material", "text"], ["Color", "text"], ["Dimensions", "text"], ["Room Type", "text"], ["Condition", "select", ["New", "Used", "Refurbished"]]],
  "Home Appliances": [["Brand", "text"], ["Model", "text"], ["Power Rating", "text"], ["Capacity", "text"], ["Color", "text"], ["Warranty", "text"], ["Condition", "select", ["New", "Used", "Refurbished"]]]
};

function keyFromName(value) {
  return String(value || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
}

async function findCategory(client, name) {
  const { rows } = await client.query(
    "SELECT * FROM categories WHERE regexp_replace(lower(name), '[^a-z0-9]+', ' ', 'g') = regexp_replace(lower($1), '[^a-z0-9]+', ' ', 'g') AND deleted_at IS NULL LIMIT 1",
    [name]
  );
  return rows[0];
}

async function main() {
  const client = await pool.connect();
  const summary = { created: 0, reused: 0, skipped: 0 };
  try {
    await client.query("BEGIN");
    for (const [categoryName, attributes] of Object.entries(templates)) {
      const category = await findCategory(client, categoryName);
      if (!category) {
        console.log(`skipped missing category: ${categoryName}`);
        summary.skipped += 1;
        continue;
      }
      for (let index = 0; index < attributes.length; index += 1) {
        const [name, inputType, options = []] = attributes[index];
        const key = keyFromName(name);
        const exists = await client.query("SELECT 1 FROM category_attributes WHERE category_id = $1 AND key = $2", [category.id, key]);
        if (exists.rowCount) {
          summary.reused += 1;
          continue;
        }
        await client.query(
          `INSERT INTO category_attributes (category_id, name, key, input_type, is_required, is_filterable, is_searchable, display_order, options_json, is_active)
           VALUES ($1, $2, $3, $4, FALSE, TRUE, TRUE, $5, $6::jsonb, TRUE)`,
          [category.id, name, key, inputType, index + 1, JSON.stringify(options)]
        );
        console.log(`created attribute: ${categoryName} > ${name}`);
        summary.created += 1;
      }
    }
    await client.query("COMMIT");
    console.log("Marketplace category attribute seed complete:", summary);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((error) => {
  console.error("Marketplace category attribute seed failed:", error.message);
  process.exitCode = 1;
});
