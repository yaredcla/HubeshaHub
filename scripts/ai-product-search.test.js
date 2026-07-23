const test = require("node:test");
const assert = require("node:assert/strict");

const {
  normalizeListingDocument,
  normalizeInterpretedFilters,
  validateSearchPayload,
  validateVector
} = require("../backend/marketplace/services/aiProductSearchService");

test("normalizes birr and price interpretation into ETB filters", () => {
  const filters = normalizeInterpretedFilters({
    semanticQuery: "affordable gaming laptop",
    maxPrice: 80000,
    currency: "ETB",
    sortPreference: "relevance",
    inStockOnly: true
  }, "Affordable gaming laptop under 80,000 birr");
  assert.equal(filters.maxPrice, 80000);
  assert.equal(filters.currency, "ETB");
  assert.equal(filters.semanticQuery, "affordable gaming laptop");
});

test("normalizes category and size extraction safely", () => {
  const filters = normalizeInterpretedFilters({
    category: "Shoes",
    size: "42",
    color: "white",
    condition: "new",
    sortPreference: "relevance",
    inStockOnly: true
  }, "Nike-style white sneakers size 42");
  assert.equal(filters.category, "Shoes");
  assert.equal(filters.size, "42");
  assert.equal(filters.color, "white");
  assert.equal(filters.condition, "new");
});

test("validates query length and clamps pagination", () => {
  const { data, fields } = validateSearchPayload({ query: "phone", page: -4, limit: 999 });
  assert.deepEqual(fields, {});
  assert.equal(data.page, 1);
  assert.equal(data.limit, 48);
  const invalid = validateSearchPayload({ query: "x" });
  assert.equal(invalid.fields.query, "Search query must be at least 2 characters.");
});

test("rejects invalid embedding dimensions", () => {
  assert.throws(() => validateVector([1, 2, 3]), /768/);
});

test("query injection text remains plain search data", () => {
  const { data } = validateSearchPayload({ query: "phone'; DROP TABLE marketplace_listings; --" });
  assert.equal(data.query, "phone'; DROP TABLE marketplace_listings; --");
});

test("listing search document includes category hierarchy and attributes", () => {
  const document = normalizeListingDocument({
    title: "Leather sneaker",
    category_name: "Sneakers",
    parent_category_name: "Shoes",
    attributes: [{ name: "Color", key: "color", value_text: "White" }]
  });
  assert.match(document, /Parent Category: Shoes/);
  assert.match(document, /Category: Sneakers/);
  assert.match(document, /Attributes: Color: White/);
});
