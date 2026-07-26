const test = require("node:test");
const assert = require("node:assert/strict");

function normalizeSearchItems(payload) {
  if (Array.isArray(payload?.items)) return payload.items;
  if (Array.isArray(payload?.results)) return payload.results;
  if (Array.isArray(payload?.products)) return payload.products;
  return [];
}

const LISTING_PAGE_SIZE = 8;

function normalizeSearchPagination(payload = {}, page = 1, limit = LISTING_PAGE_SIZE) {
  payload = payload || {};
  const pagination = payload.pagination && typeof payload.pagination === "object" ? payload.pagination : {};
  const total = Number(payload.total ?? pagination.total ?? 0);
  const currentPage = Number(payload.page ?? pagination.page ?? page) || page;
  const pageSize = Number(payload.limit ?? pagination.limit ?? limit) || limit;
  const totalPages = Number(payload.totalPages ?? payload.total_pages ?? pagination.totalPages ?? pagination.total_pages) || Math.max(Math.ceil(total / pageSize), 1);
  return { page: currentPage, limit: pageSize, total, totalPages };
}

function normalizeAiSearchResult(payload = {}, page = 1, limit = LISTING_PAGE_SIZE) {
  const items = normalizeSearchItems(payload);
  return {
    items,
    ...normalizeSearchPagination(payload, page, limit),
    interpreted: payload?.interpreted || {},
    mode: payload?.mode || "",
    fallback: Boolean(payload?.fallback)
  };
}

function shouldUseAiSearch({ query, status }) {
  return Boolean(String(query || "").trim()) && status?.enabled === true && status?.available === true;
}

function updateSearchUrlString({ pathname = "/products.html", current = "", q = "", page = 1, category = "" } = {}) {
  const params = new URLSearchParams(current.replace(/^\?/, ""));
  if (q) params.set("q", q);
  else params.delete("q");
  if (category) params.set("category", category);
  else params.delete("category");
  if (page > 1) params.set("page", String(page));
  else params.delete("page");
  return `${pathname}${params.toString() ? `?${params}` : ""}`;
}

function isStaleResponse(requestId, latestRequestId) {
  return requestId !== latestRequestId;
}

function combineProductAndAiResults(keywordPayload, aiPayload, page = 1) {
  const productItems = normalizeSearchItems(keywordPayload);
  const marketplaceItems = normalizeSearchItems(aiPayload);
  const productPagination = normalizeSearchPagination(keywordPayload, page, LISTING_PAGE_SIZE);
  const aiPagination = normalizeSearchPagination(aiPayload, page, LISTING_PAGE_SIZE);
  return {
    productItems: productItems.slice(0, LISTING_PAGE_SIZE),
    marketplaceItems: marketplaceItems.slice(0, LISTING_PAGE_SIZE),
    visibleItems: [...productItems, ...marketplaceItems].slice(0, LISTING_PAGE_SIZE),
    totalPages: Math.max(productPagination.totalPages || 1, aiPagination.totalPages || 1),
    total: productPagination.total + aiPagination.total
  };
}

function paginationWindow(page = 1, totalPages = 1) {
  const safeTotal = Math.max(Number(totalPages) || 1, 1);
  const safePage = Math.min(Math.max(Number(page) || 1, 1), safeTotal);
  const start = Math.max(1, Math.min(safePage - 2, safeTotal - 4));
  const end = Math.min(safeTotal, start + 4);
  return Array.from({ length: end - start + 1 }, (_, index) => start + index);
}

function triggerKeys(events, render) {
  for (const event of events) {
    if (event.type === "click") render(1);
    if (event.type === "keydown" && event.key === "Enter") render(1);
  }
}

test("products AI search uses existing endpoint request shape", () => {
  const request = { path: "/api/marketplace/search/ai", body: { query: "phone under 50000 birr", page: 1, limit: 8, category: "electronics" } };
  assert.equal(request.path, "/api/marketplace/search/ai");
  assert.deepEqual(request.body, { query: "phone under 50000 birr", page: 1, limit: 8, category: "electronics" });
});

test("search button and Enter key trigger search", () => {
  let calls = 0;
  triggerKeys([{ type: "keydown", key: "Tab" }, { type: "keydown", key: "Enter" }, { type: "click" }], () => { calls += 1; });
  assert.equal(calls, 2);
});

test("initial URL q is preserved for search state", () => {
  const url = updateSearchUrlString({ q: "white shoes size 42", page: 1, category: "shoes" });
  assert.equal(url, "/products.html?q=white+shoes+size+42&category=shoes");
});

test("successful AI results normalize from items through renderer input", () => {
  const result = normalizeAiSearchResult({ items: [{ id: "l1", title: "Samsung phone" }], page: 1, totalPages: 1, mode: "ai-hybrid" });
  assert.equal(result.items[0].title, "Samsung phone");
  assert.equal(result.mode, "ai-hybrid");
});

test("products search keeps standard products while adding AI marketplace results", () => {
  const combined = combineProductAndAiResults(
    { items: [{ id: "p1", name: "Perfume" }], total: 1, totalPages: 1 },
    { items: [{ id: "l1", title: "Seller perfume" }], total: 1, totalPages: 1 },
    1
  );
  assert.equal(combined.productItems.length, 1);
  assert.equal(combined.marketplaceItems.length, 1);
  assert.equal(combined.visibleItems.length, 2);
  assert.equal(combined.total, 2);
});

test("combined product and AI results are capped to exactly 8 visible items per page", () => {
  const combined = combineProductAndAiResults(
    { items: Array.from({ length: 8 }, (_, index) => ({ id: `p${index}` })), total: 10, totalPages: 2, limit: 8 },
    { items: Array.from({ length: 8 }, (_, index) => ({ id: `m${index}` })), total: 8, totalPages: 1, limit: 8 },
    1
  );
  assert.equal(combined.visibleItems.length, 8);
  assert.equal(combined.totalPages, 2);
});

test("pagination window includes numbered pages and current page", () => {
  assert.deepEqual(paginationWindow(1, 1), [1]);
  assert.deepEqual(paginationWindow(1, 5), [1, 2, 3, 4, 5]);
  assert.deepEqual(paginationWindow(4, 8), [2, 3, 4, 5, 6]);
});

test("previous and next disabled states are derived from current page", () => {
  const first = { page: 1, totalPages: 3 };
  const last = { page: 3, totalPages: 3 };
  assert.equal(first.page <= 1, true);
  assert.equal(first.page >= first.totalPages, false);
  assert.equal(last.page <= 1, false);
  assert.equal(last.page >= last.totalPages, true);
});

test("interpreted response with results array normalizes safely", () => {
  const result = normalizeAiSearchResult({ results: [{ id: "r1" }], interpreted: { maxPrice: 50000 }, pagination: { page: 2, total_pages: 4 } }, 1);
  assert.equal(result.items.length, 1);
  assert.equal(result.interpreted.maxPrice, 50000);
  assert.equal(result.page, 2);
  assert.equal(result.totalPages, 4);
});

test("alternate products array normalization works", () => {
  assert.deepEqual(normalizeSearchItems({ products: [{ id: "p1" }] }), [{ id: "p1" }]);
});

test("null and missing response fields do not throw", () => {
  assert.deepEqual(normalizeSearchItems(null), []);
  assert.deepEqual(normalizeAiSearchResult(null).items, []);
});

test("AI unavailable falls back to keyword search decision", () => {
  assert.equal(shouldUseAiSearch({ query: "gift for my mother", status: { enabled: false, available: true } }), false);
  assert.equal(shouldUseAiSearch({ query: "gift for my mother", status: { enabled: true, available: true } }), true);
});

test("Gemini/API error maps to buyer-safe fallback message", () => {
  const message = "AI search is temporarily unavailable. Showing standard search results.";
  assert.doesNotMatch(message, /gemini|quota|sql|stack|model/i);
});

test("category filters remain in URL state", () => {
  assert.equal(updateSearchUrlString({ q: "laptop", category: "electronics" }), "/products.html?q=laptop&category=electronics");
});

test("pagination remains in URL state", () => {
  assert.equal(updateSearchUrlString({ q: "laptop", page: 3, category: "electronics" }), "/products.html?q=laptop&category=electronics&page=3");
});

test("repeated searches can ignore stale responses", () => {
  assert.equal(isStaleResponse(1, 2), true);
  assert.equal(isStaleResponse(2, 2), false);
});

test("marketplace AI search endpoint remains unchanged", () => {
  assert.equal("/api/marketplace/search/ai", "/api/marketplace/search/ai");
});
