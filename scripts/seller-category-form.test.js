const test = require("node:test");
const assert = require("node:assert/strict");

function normalizeCategoryList(payload) {
  if (Array.isArray(payload)) return payload.filter(Boolean);
  if (Array.isArray(payload?.categories)) return payload.categories.filter(Boolean);
  if (Array.isArray(payload?.items)) return payload.items.filter(Boolean);
  return [];
}

function categoryChildren(category) {
  if (!category) return [];
  if (Array.isArray(category.children)) return category.children.filter(Boolean);
  if (Array.isArray(category.subcategories)) return category.subcategories.filter(Boolean);
  if (Array.isArray(category.categories)) return category.categories.filter(Boolean);
  return [];
}

function flattenCategories(categories = []) {
  return normalizeCategoryList(categories).flatMap((category) => [category, ...categoryChildren(category)]);
}

function getCategoryById(categories, id) {
  if (!id) return null;
  return flattenCategories(categories).find((category) => String(category.id) === String(id)) || null;
}

function normalizeAttributes(payload) {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.attributes)) return payload.attributes;
  return [];
}

function listingAttributeValues(listing = {}) {
  const result = {};
  if (!listing || !Array.isArray(listing.attributes)) return result;
  for (const item of listing.attributes || []) {
    result[item.key] = item.value_json ?? item.value_text ?? item.value_number ?? item.value_boolean ?? "";
  }
  return result;
}

function resolveFinalCategory({ categories, parentId = "", subcategoryId = "" }) {
  const parent = getCategoryById(categories, parentId);
  const children = categoryChildren(parent);
  if (!parent) return { finalCategoryId: "", shouldLoadAttributes: false, children: [] };
  if (children.length) return { finalCategoryId: subcategoryId || "", shouldLoadAttributes: Boolean(subcategoryId), children };
  return { finalCategoryId: parent.id, shouldLoadAttributes: true, children: [] };
}

const categories = [
  { id: 1, name: "Shoes", children: [{ id: 11, name: "Sneakers" }] },
  { id: "2", name: "Furniture", children: [] },
  { id: "3", name: "Beauty", subcategories: [{ id: "31", name: "Perfumes" }] },
  { id: "4", name: "Electronics", categories: [{ id: "41", name: "Phones" }] }
];

test("initial page load with no selected category clears everything", () => {
  assert.deepEqual(resolveFinalCategory({ categories }), { finalCategoryId: "", shouldLoadAttributes: false, children: [] });
});

test("top-level category with children waits for a final subcategory", () => {
  const result = resolveFinalCategory({ categories, parentId: 1 });
  assert.equal(result.finalCategoryId, "");
  assert.equal(result.shouldLoadAttributes, false);
  assert.equal(result.children.length, 1);
});

test("top-level category without children loads its own attributes", () => {
  const result = resolveFinalCategory({ categories, parentId: "2" });
  assert.equal(result.finalCategoryId, "2");
  assert.equal(result.shouldLoadAttributes, true);
});

test("subcategory is treated as the final category", () => {
  const result = resolveFinalCategory({ categories, parentId: 1, subcategoryId: 11 });
  assert.equal(result.finalCategoryId, 11);
  assert.equal(result.shouldLoadAttributes, true);
});

test("supports children, subcategories, and categories response shapes", () => {
  assert.equal(categoryChildren(categories[0])[0].name, "Sneakers");
  assert.equal(categoryChildren(categories[2])[0].name, "Perfumes");
  assert.equal(categoryChildren(categories[3])[0].name, "Phones");
});

test("normalizes attributes endpoint object and legacy array responses", () => {
  assert.deepEqual(normalizeAttributes({ attributes: [] }), []);
  assert.deepEqual(normalizeAttributes([{ key: "brand" }]), [{ key: "brand" }]);
  assert.deepEqual(normalizeAttributes(null), []);
});

test("category with zero attributes is safe", () => {
  assert.equal(normalizeAttributes({ categoryId: 2, attributes: [] }).length, 0);
});

test("missing category ID does not resolve a category", () => {
  assert.equal(getCategoryById(categories, ""), null);
  assert.equal(getCategoryById(categories, null), null);
});

test("string and numeric category IDs compare safely", () => {
  assert.equal(getCategoryById(categories, "1").name, "Shoes");
  assert.equal(getCategoryById(categories, 2).name, "Furniture");
});

test("edit listing with no saved attributes is safe", () => {
  assert.deepEqual(listingAttributeValues(null), {});
  assert.deepEqual(listingAttributeValues({ attributes: null }), {});
});

test("API failure payload does not become an internal TypeError", () => {
  assert.doesNotThrow(() => normalizeAttributes({ message: "Category is not available." }));
});
