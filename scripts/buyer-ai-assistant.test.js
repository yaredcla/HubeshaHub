const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const assistant = require("../backend/marketplace/services/buyerAiAssistantService");

test("buyer AI assistant validates public chat payload limits", () => {
  const empty = assistant.validatePayload({ message: "" });
  assert.equal(empty.fields.message, "Message must be at least 2 characters.");

  const tooManySelected = assistant.validatePayload({
    message: "compare these",
    selectedListingIds: ["1", "2", "3", "4", "5"]
  });
  assert.match(tooManySelected.fields.selectedListingIds, /no more than 4/);

  const longConversation = assistant.validatePayload({
    message: "find shoes",
    conversation: Array.from({ length: 13 }, (_, index) => ({ role: index % 2 ? "assistant" : "user", content: "hello" }))
  });
  assert.match(longConversation.fields.conversation, /too long/);
});

test("buyer AI assistant comparison is grounded in provided listing summaries", () => {
  const comparison = assistant.comparisonFromListings([
    { id: "a", title: "Phone A", price_etb: 100, condition: "used", category_name: "Phones", seller_name: "Seller A", posted_at: "2026-07-01", attributes: [] },
    { id: "b", title: "Phone B", price_etb: 200, condition: "new", category_name: "Phones", seller_name: "Seller B", posted_at: "2026-07-02", attributes: [{ name: "Storage", value: "128GB" }] }
  ]);
  assert.equal(comparison.listings.length, 2);
  assert.equal(comparison.listings[0].source, undefined);
  assert.equal(comparison.listings[0].missing_information.includes("Detailed attributes were not provided by the seller."), true);
  assert.equal(comparison.listings[1].attributes[0].value, "128GB");
});

test("buyer AI assistant route is public, rate limited, and mounted before listing slug route", () => {
  const routes = read("backend/marketplace/routes/public.js");
  assert.match(routes, /buyerAiAssistantLimiter/);
  assert.match(routes, /router\.get\("\/buyer\/ai-assistant\/status"/);
  assert.match(routes, /router\.post\("\/buyer\/ai-assistant", buyerAiAssistantLimiter, publicController\.buyerAiAssistant\)/);
  assert.ok(routes.indexOf('"/buyer/ai-assistant"') < routes.indexOf('"/listings/:slug"'));
});

test("buyer AI assistant uses existing search and public listing eligibility", () => {
  const service = read("backend/marketplace/services/buyerAiAssistantService.js");
  const repo = read("backend/marketplace/repositories/listingRepository.js");
  assert.match(service, /searchStoreProducts/);
  assert.match(service, /mergeRankResults/);
  assert.match(service, /listingService\.getPublishedListingsByIds/);
  assert.match(service, /PostgreSQL Store products and Marketplace listings are the unified source of truth/);
  assert.doesNotMatch(service, /aiProductSearchService\.search/);
  assert.match(repo, /l\.status = 'published'/);
  assert.match(repo, /l\.deleted_at IS NULL/);
  assert.match(repo, /s\.seller_status = 'active'/);
  assert.match(repo, /c\.allow_seller_listings = TRUE/);
});

test("buyer AI assistant searches products, marketplace, and both sources", () => {
  const service = read("backend/marketplace/services/buyerAiAssistantService.js");
  assert.match(service, /settings\.searchProducts[\s\S]*searchStoreProducts/);
  assert.match(service, /Promise\.all\(\[/);
  assert.match(service, /settings\.searchMarketplace[\s\S]*searchMarketplaceListings/);
  assert.match(service, /source: "store"/);
  assert.match(service, /source: "marketplace"/);
  assert.match(service, /source_label: "Store"/);
  assert.match(service, /source_label: "Marketplace"/);
});

test("buyer AI assistant removes duplicate merged results", () => {
  const service = read("backend/marketplace/services/buyerAiAssistantService.js");
  assert.match(service, /function dedupeResults/);
  assert.match(service, /comparableIdentity/);
  assert.match(service, /seen\.has\(sourceKey\)/);
});

test("buyer AI assistant normalizes plurals, synonyms, Amharic phone terms, and 50k price shorthand", () => {
  assert.equal(assistant.normalizeSearchText("  Phones, under 50k ETB! "), "phones under 50k birr");
  assert.ok(assistant.expandedTerms("smartphones").includes("phone"));
  assert.ok(assistant.expandedTerms("sneakers").includes("footwear"));
  assert.ok(assistant.expandedTerms("\u1235\u120d\u12ad under 30000").includes("phone"));
  assert.ok(assistant.expandedTerms("beauty products").includes("skincare"));
  assert.ok(assistant.expandedTerms("beauty products").includes("perfume"));
  assert.ok(assistant.expandedTerms("beauty products").includes("soap"));
  assert.equal(assistant.parsePriceExpression("phone under 50k").maxPrice, 50000);
  assert.equal(assistant.parsePriceExpression("budget 50,000 birr").maxPrice, 50000);
  assert.equal(assistant.parsePriceExpression("cheap phone").maxPrice, null);
});

test("buyer AI assistant local parsing keeps vague terms soft and price boundaries inclusive", () => {
  const cheap = assistant.localInterpretQuery("cheap quality phone");
  assert.equal(cheap.maxPrice, null);
  assert.equal(cheap.minPrice, null);

  const boundary = assistant.localInterpretQuery("Samsung mobile under 50000");
  const candidate = { source: "store", id: "p1", title: "Samsung Phone", category_name: "Phones", description: "mobile", price_etb: 50000, attributes: [] };
  assert.ok(assistant.scoreCandidate(candidate, boundary, "stage3_keyword") > 0);
  assert.equal(Number(candidate.price_etb) <= Number(boundary.maxPrice), true);
});

test("buyer AI assistant scores simple shoes and exact soap product names for catalog retrieval", () => {
  const shoeIntent = assistant.localInterpretQuery("shoe");
  const shoe = { source: "store", id: "shoe-1", title: "Black Leather Shoe", category_name: "Shoes", description: "", price_etb: 4000, attributes: [] };
  assert.ok(assistant.scoreCandidate(shoe, shoeIntent, "broad_catalog") > 0);
  assert.equal(
    assistant.shouldAskClarifyingQuestion({ message: "shoe", conversation: [], intent: shoeIntent }),
    null
  );

  const soapIntent = assistant.localInterpretQuery("Choice Bath Soap 60g - Fruity Fragrance");
  const soap = { source: "store", id: "soap-1", title: "Choice Bath Soap 60g - Fruity Fragrance", category_name: "Beauty", description: "Fruity fragrance soap", price_etb: 100, attributes: [] };
  assert.ok(assistant.scoreCandidate(soap, soapIntent, "broad_catalog") > 0);
  assert.ok(assistant.expandedTerms("Choice Bath Soap 60g - Fruity Fragrance").includes("soap"));
});

test("buyer AI assistant source-aware dedupe keeps distinct same-title products from different sources when unsure", () => {
  const distinct = assistant.dedupeResults([
    { source: "store", id: "p1", title: "Samsung Phone", category_name: "Phones", price_etb: 30000 },
    { source: "marketplace", id: "m1", title: "Samsung Phone", category_name: "Phones", price_etb: 34000 }
  ]);
  assert.equal(distinct.length, 2);

  const duplicateRetry = assistant.dedupeResults([
    { source: "store", id: "p1", title: "Samsung Phone", category_name: "Phones", price_etb: 30000 },
    { source: "store", id: "p1", title: "Samsung Phone", category_name: "Phones", price_etb: 30000 }
  ]);
  assert.equal(duplicateRetry.length, 1);
});

test("buyer AI assistant ranks and limits only after both product sources are merged", () => {
  const products = Array.from({ length: 6 }, (_, index) => ({ source: "store", id: `p${index}`, title: `Store Phone ${index}`, final_score: 10 + index, posted_at: "2026-07-01" }));
  const marketplace = Array.from({ length: 6 }, (_, index) => ({ source: "marketplace", id: `m${index}`, title: `Seller Phone ${index}`, final_score: 20 + index, posted_at: "2026-07-02" }));
  const merged = assistant.mergeRankResults({ products, marketplace, limit: 8 });
  assert.equal(merged.length, 8);
  assert.ok(merged.some((item) => item.source === "store"));
  assert.ok(merged.some((item) => item.source === "marketplace"));
});

test("buyer AI assistant implements staged retrieval and safe diagnostics", () => {
  const service = read("backend/marketplace/services/buyerAiAssistantService.js");
  assert.match(service, /stage1_hybrid/);
  assert.match(service, /name: "stage1_hybrid", terms, category: ""/);
  assert.match(service, /stage2_relaxed/);
  assert.match(service, /stage3_keyword/);
  assert.match(service, /stage4_category/);
  assert.match(service, /broad_catalog/);
  assert.match(service, /loadStoreCatalogCandidates/);
  assert.match(service, /loadMarketplaceCatalogCandidates/);
  assert.match(service, /retrieval diagnostics/);
  assert.doesNotMatch(service, /GEMINI_API_KEY.*console|apiKey.*console|Authorization.*console/);
});

test("buyer AI assistant asks concise clarification questions and remembers previous user preferences", () => {
  const phoneIntent = assistant.rememberedIntent([{ role: "user", content: "I need a phone" }], "Around 40,000 birr");
  assert.equal(phoneIntent.category, "phone");
  assert.ok(phoneIntent.maxPrice >= 40000);
  assert.equal(
    assistant.shouldAskClarifyingQuestion({ message: "I need a phone", conversation: [{ role: "user", content: "I need a phone" }], intent: assistant.rememberedIntent([], "I need a phone") }),
    "Sure, I can help with phones. What's your approximate budget?"
  );
  assert.match(
    assistant.shouldAskClarifyingQuestion({ message: "Around 40,000 birr", conversation: [{ role: "user", content: "I need a phone" }], intent: phoneIntent }),
    /Samsung, Tecno, Xiaomi, iPhone/
  );
  const fullIntent = assistant.rememberedIntent([
    { role: "user", content: "I need a phone" },
    { role: "user", content: "Around 40,000 birr" },
    { role: "user", content: "Samsung" }
  ], "Photography");
  assert.equal(assistant.shouldAskClarifyingQuestion({
    message: "Photography",
    conversation: [
      { role: "user", content: "I need a phone" },
      { role: "user", content: "Around 40,000 birr" },
      { role: "user", content: "Samsung" }
    ],
    intent: fullIntent
  }), null);
  assert.equal(assistant.shouldAskClarifyingQuestion({
    message: "beauty products",
    conversation: [
      { role: "user", content: "I want something nice" },
      { role: "assistant", content: "Sure, what kind of product are you looking for?" }
    ],
    intent: assistant.rememberedIntent([{ role: "user", content: "I want something nice" }], "beauty products")
  }), null);
  assert.equal(
    assistant.shouldAskClarifyingQuestion({ message: "I need a phone", conversation: [], intent: assistant.rememberedIntent([], "I need a phone") }),
    "Sure, I can help with phones. What's your approximate budget?"
  );
  const phoneBudgetConversation = [
    { role: "user", content: "I need a phone" },
    { role: "assistant", content: "Sure, I can help with phones. What's your approximate budget?" }
  ];
  const budgetIntent = assistant.rememberedIntent(phoneBudgetConversation, "40000");
  assert.equal(budgetIntent.category, "phone");
  assert.equal(budgetIntent.maxPrice, 40000);
  assert.match(
    assistant.shouldAskClarifyingQuestion({ message: "40000", conversation: phoneBudgetConversation, intent: budgetIntent }),
    /Samsung, Tecno, Xiaomi, iPhone/
  );
  const samsungIntent = assistant.rememberedIntent([
    ...phoneBudgetConversation,
    { role: "user", content: "40000" },
    { role: "assistant", content: "Great. Do you prefer Samsung, Tecno, Xiaomi, iPhone, or are you open to any brand?" }
  ], "Samsung");
  assert.equal(samsungIntent.category, "phone");
  assert.equal(samsungIntent.maxPrice, 40000);
  assert.equal(samsungIntent.brand, "samsung");
  assert.doesNotMatch(
    assistant.shouldAskClarifyingQuestion({ message: "Samsung", conversation: phoneBudgetConversation, intent: samsungIntent }) || "",
    /budget/
  );
  assert.equal(
    assistant.shouldAskClarifyingQuestion({ message: "beauty products", conversation: [], intent: assistant.rememberedIntent([], "beauty products") }),
    "Sure. Are you looking for perfume, skincare, soap, or makeup?"
  );
  assert.equal(
    assistant.shouldAskClarifyingQuestion({ message: "perfume", conversation: [], intent: assistant.rememberedIntent([], "perfume") }),
    null
  );
});

test("buyer AI assistant public copy is neutral catalog language", () => {
  const service = read("backend/marketplace/services/buyerAiAssistantService.js");
  const app = read("frontend/js/app.js");
  const schema = read("backend/models/schema.js");
  assert.doesNotMatch(`${service}\n${app}\n${schema}`, /published marketplace listings|Searching published listings|Clear conversation/);
  assert.match(service, /catalogItems/);
  assert.match(app, /Typing/);
  assert.match(app, /typing-dots/);
  assert.match(app, /Start New Conversation/);
  assert.match(schema, /Tell me what you want to buy and I will search and let u know/);
});

test("buyer AI assistant widget falls back to normal catalog APIs when AI returns no cards", () => {
  const app = read("frontend/js/app.js");
  assert.match(app, /function productToAssistantItem/);
  assert.match(app, /function marketplaceToAssistantItem/);
  assert.match(app, /async function assistantCatalogFallback/);
  assert.match(app, /\/api\/products\?page=1&limit=8&search=/);
  assert.match(app, /\/api\/marketplace\/listings\?page=1&limit=8&search=/);
  assert.match(app, /beauty skin care soap perfume fragrance/);
  assert.match(app, /phone mobile smartphone/);
  assert.match(app, /conversationQuery/);
  assert.match(app, /I found these available products in the Habesha Hub catalog/);
});

test("buyer AI assistant gives category-specific no-result recovery", () => {
  assert.match(assistant.fallbackAnswer("I need a phone", []), /Try smartphone, mobile, Samsung, Tecno/);
  assert.match(assistant.fallbackAnswer("beauty products", []), /Try perfume, fragrance, skincare, soap, or makeup/);
  assert.match(assistant.fallbackAnswer("shoe", []), /Try shoes, sneakers/);
});

test("buyer AI assistant rewrites marketplace-only no-result wording to catalog wording", () => {
  const answer = assistant.normalizeAssistantAnswer("I couldn't find this perfume in our current marketplace listings.");
  assert.equal(answer.includes("marketplace listings"), false);
  assert.match(answer, /current Habesha Hub catalog/);
});

test("buyer AI assistant preserves eligibility checks for store and marketplace sources", () => {
  const service = read("backend/marketplace/services/buyerAiAssistantService.js");
  assert.match(service, /p\.is_visible = TRUE/);
  assert.match(service, /l\.status = 'published'/);
  assert.match(service, /l\.deleted_at IS NULL/);
  assert.match(service, /s\.seller_status = 'active'/);
  assert.match(service, /c\.allow_seller_listings = TRUE/);
});

test("buyer AI diagnostic command is registered", () => {
  const pkg = read("package.json");
  const script = read("scripts/buyer-ai-search-diagnostic.js");
  assert.match(pkg, /"test:buyer-ai-search": "node scripts\/buyer-ai-search-diagnostic\.js"/);
  assert.match(script, /Store candidate count/);
  assert.match(script, /Marketplace candidate count/);
  assert.match(script, /Final results/);
});

test("buyer AI assistant supports mixed store and marketplace comparison", () => {
  const comparison = assistant.comparisonFromListings([
    { id: "p1", source: "store", source_label: "Store", title: "Store Phone", price_etb: 100, condition: "", category_name: "Phones", seller_name: "Habesha Hub", posted_at: "2026-07-01", attributes: [], description: "Store product" },
    { id: "m1", source: "marketplace", source_label: "Marketplace", title: "Seller Phone", price_etb: 90, condition: "used", category_name: "Phones", seller_name: "Seller", posted_at: "2026-07-02", attributes: [], description: "Seller listing" }
  ]);
  assert.equal(comparison.listings[0].source, "store");
  assert.equal(comparison.listings[1].source, "marketplace");
});

test("buyer AI assistant settings seed non-destructively and render only in web storefront/admin", () => {
  const schema = read("backend/models/schema.js");
  const admin = read("frontend/js/admin.js");
  const app = read("frontend/js/app.js");
  assert.match(schema, /\["buyer_ai_assistant_enabled", "true"\]/);
  assert.match(schema, /\["buyer_ai_assistant_search_products", "true"\]/);
  assert.match(schema, /\["buyer_ai_assistant_search_marketplace", "true"\]/);
  assert.match(schema, /ON CONFLICT \(key\) DO NOTHING/);
  assert.match(admin, /Buyer AI Shopping Assistant/);
  assert.match(admin, /buyer_ai_assistant_search_products/);
  assert.match(admin, /buyer_ai_assistant_search_marketplace/);
  assert.match(app, /data-buyer-ai-assistant/);
  assert.match(app, /buyerAssistantAllowedOnPage/);
  assert.match(app, /page === "initCart"/);
});

test("Expo mobile app is not modified for buyer AI assistant", () => {
  const mobileFiles = fs.existsSync(path.join(root, "mobile-app"))
    ? fs.readdirSync(path.join(root, "mobile-app"), { recursive: true }).map(String).join("\n")
    : "";
  assert.doesNotMatch(mobileFiles, /buyer-ai-assistant|Buyer AI Shopping Assistant/);
});
