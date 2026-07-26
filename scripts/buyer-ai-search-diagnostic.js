const assistant = require("../backend/marketplace/services/buyerAiAssistantService");

const fixtures = [
  { id: "store-phone", source: "store", source_label: "Store", title: "Samsung Galaxy Phone", category_name: "Phones", description: "Android smartphone with dual sim", price_etb: 28000, seller_name: "Habesha Hub", posted_at: "2026-07-01", image_url: "phone.jpg", attributes: [] },
  { id: "store-laptop", source: "store", source_label: "Store", title: "Lenovo Programming Laptop", category_name: "Electronics", description: "Fast notebook computer for students and developers", price_etb: 72000, seller_name: "Habesha Hub", posted_at: "2026-07-02", image_url: "laptop.jpg", attributes: [] },
  { id: "store-fridge", source: "store", source_label: "Store", title: "Double Door Refrigerator", category_name: "Home Appliances", description: "Energy saving fridge", price_etb: 56000, seller_name: "Habesha Hub", posted_at: "2026-07-03", image_url: "fridge.jpg", attributes: [] },
  { id: "market-shoes", source: "marketplace", source_label: "Marketplace", title: "Men's Leather Shoes", category_name: "Footwear", description: "Brown formal shoe from approved seller", price_etb: 4500, seller_name: "YW sales", posted_at: "2026-07-04", image_url: "shoe.jpg", attributes: [] },
  { id: "market-phone", source: "marketplace", source_label: "Marketplace", title: "Used Samsung Mobile", category_name: "Phones", description: "Clean used phone", price_etb: 24000, condition: "used", seller_name: "Tech Seller", posted_at: "2026-07-05", image_url: "mobile.jpg", attributes: [] }
];

const queries = [
  "phones",
  "phone under 50000",
  "Samsung phones",
  "laptop for programming",
  "refrigerator",
  "men's shoes",
  "\u1235\u120d\u12ad",
  "\u12a830000 \u1265\u122d \u1260\u1273\u127d \u1235\u120d\u12ad",
  "Lenovo Programming Laptop",
  "Used Samsung Mobile",
  "nonexistent product"
];

function runFixtureSearch(query) {
  const intent = assistant.localInterpretQuery(query);
  const scored = fixtures
    .map((item) => ({ ...item, final_score: assistant.scoreCandidate(item, intent, "stage3_keyword") }))
    .filter((item) => item.final_score > 0)
    .filter((item) => intent.maxPrice === null || Number(item.price_etb || 0) <= intent.maxPrice)
    .sort((a, b) => b.final_score - a.final_score);
  const products = scored.filter((item) => item.source === "store");
  const marketplace = scored.filter((item) => item.source === "marketplace");
  const final = assistant.mergeRankResults({ products, marketplace, limit: 6 });
  return { query, intent, products, marketplace, fallbackStage: final.length ? "fixture_keyword" : "none", final };
}

for (const query of queries) {
  const result = runFixtureSearch(query);
  console.log("\nQuery:", result.query);
  console.log("Interpreted intent:", {
    terms: result.intent.searchTerms,
    category: result.intent.category,
    maxPrice: result.intent.maxPrice
  });
  console.log("Store candidate count:", result.products.length);
  console.log("Marketplace candidate count:", result.marketplace.length);
  console.log("Fallback stage:", result.fallbackStage);
  console.log("Final results:", result.final.map((item) => `${item.title} (${item.source_label})`).join(", ") || "No eligible fixture match");
}
