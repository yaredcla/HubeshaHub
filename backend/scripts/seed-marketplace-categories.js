require("dotenv").config();

const { pool } = require("../config/db");

const categoryTree = [
  ["Electronics", ["Smartphones", "Tablets", "Laptops", "Desktop Computers", "Computer Accessories", "Monitors", "Printers & Scanners", "Networking Equipment", "Storage Devices", "Smartwatches", "Audio Equipment", "Cameras", "Gaming"]],
  ["Home Appliances", ["Refrigerators", "Washing Machines", "Microwaves", "Ovens", "Air Fryers", "Electric Kettles", "Blenders", "Vacuum Cleaners", "Air Conditioners", "Water Dispensers"]],
  ["Fashion & Clothing", ["Men's Clothing", "Women's Clothing", "Children's Clothing", "Traditional Wear", "Sportswear", "Jackets", "Jeans", "Dresses", "Shirts", "T-Shirts"]],
  ["Shoes", ["Men's Shoes", "Women's Shoes", "Children's Shoes", "Sneakers", "Boots", "Sandals", "Formal Shoes", "Sports Shoes"]],
  ["Bags & Luggage", ["Backpacks", "Handbags", "Travel Bags", "Wallets", "Suitcases", "Laptop Bags"]],
  ["Beauty & Personal Care", ["Makeup", "Skin Care", "Hair Care", "Perfumes", "Men's Grooming", "Electric Shavers", "Hair Dryers"]],
  ["Health & Wellness", ["Medical Equipment", "Fitness Equipment", "Massage Devices", "Health Monitors"]],
  ["Baby & Kids", ["Baby Clothing", "Baby Toys", "Strollers", "Car Seats", "Feeding", "Diapers"]],
  ["Furniture", ["Sofas", "Beds", "Mattresses", "Tables", "Chairs", "Wardrobes", "Office Furniture"]],
  ["Kitchen & Dining", ["Cookware", "Dinnerware", "Kitchen Tools", "Storage Containers", "Coffee Equipment", "Cutlery"]],
  ["Automotive", ["Car Accessories", "Car Electronics", "Tires", "Motor Oil", "Spare Parts", "Motorcycle Accessories"]],
  ["Sports & Outdoor", ["Gym Equipment", "Football", "Basketball", "Camping", "Cycling", "Outdoor Clothing"]],
  ["Toys & Games", ["Educational Toys", "Board Games", "RC Toys", "Dolls", "Action Figures", "Video Game Accessories"]],
  ["Books & Stationery", ["Books", "School Supplies", "Office Supplies", "Art Supplies", "Notebooks"]],
  ["Business & Industrial", ["Office Equipment", "Restaurant Equipment", "Manufacturing Tools", "Packaging", "Safety Equipment"]]
];

function slugify(value) {
  return String(value || "").toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "category";
}

function normalize(value) {
  return String(value || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ");
}

async function uniqueSlug(client, base) {
  const root = slugify(base);
  let candidate = root;
  let index = 2;
  while ((await client.query("SELECT 1 FROM categories WHERE slug = $1", [candidate])).rowCount) {
    candidate = `${root}-${index}`;
    index += 1;
  }
  return candidate;
}

async function loadCategories(client) {
  const { rows } = await client.query("SELECT * FROM categories WHERE deleted_at IS NULL");
  return rows;
}

async function findByName(client, name) {
  const categories = await loadCategories(client);
  return categories.find((category) => normalize(category.name) === normalize(name));
}

async function createCategory(client, { name, parentId, order }) {
  const { rows } = await client.query(
    `INSERT INTO categories (name, slug, parent_category_id, display_order, sort_order, is_active, allow_seller_listings)
     VALUES ($1, $2, $3, $4, $4, TRUE, TRUE)
     RETURNING *`,
    [name, await uniqueSlug(client, name), parentId || null, order]
  );
  return rows[0];
}

async function main() {
  const client = await pool.connect();
  const summary = { created: 0, reused: 0, linked: 0, skipped: 0, conflicted: 0 };
  try {
    await client.query("BEGIN");
    for (let parentIndex = 0; parentIndex < categoryTree.length; parentIndex += 1) {
      const [parentName, children] = categoryTree[parentIndex];
      let parent = await findByName(client, parentName);
      if (parent) {
        summary.reused += 1;
        if (parent.parent_category_id) {
          console.log(`conflict parent already has a parent: ${parentName}`);
          summary.conflicted += 1;
          continue;
        }
      } else {
        parent = await createCategory(client, { name: parentName, order: (parentIndex + 1) * 100 });
        console.log(`created parent: ${parentName}`);
        summary.created += 1;
      }
      for (let childIndex = 0; childIndex < children.length; childIndex += 1) {
        const childName = children[childIndex];
        let child = await findByName(client, childName);
        if (!child) {
          await createCategory(client, { name: childName, parentId: parent.id, order: (parentIndex + 1) * 100 + childIndex + 1 });
          console.log(`created subcategory: ${parentName} > ${childName}`);
          summary.created += 1;
          continue;
        }
        summary.reused += 1;
        if (child.parent_category_id === parent.id) continue;
        if (child.parent_category_id) {
          console.log(`conflict subcategory has another parent: ${childName}`);
          summary.conflicted += 1;
          continue;
        }
        const hasChildren = await client.query("SELECT 1 FROM categories WHERE parent_category_id = $1 AND deleted_at IS NULL LIMIT 1", [child.id]);
        if (hasChildren.rowCount) {
          console.log(`skipped linking category with children: ${childName}`);
          summary.skipped += 1;
          continue;
        }
        await client.query("UPDATE categories SET parent_category_id = $1, updated_at = NOW() WHERE id = $2", [parent.id, child.id]);
        console.log(`linked existing subcategory: ${parentName} > ${childName}`);
        summary.linked += 1;
      }
    }
    await client.query("COMMIT");
    console.log("Marketplace category seed complete:", summary);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((error) => {
  console.error("Marketplace category seed failed:", error.message);
  process.exitCode = 1;
});
