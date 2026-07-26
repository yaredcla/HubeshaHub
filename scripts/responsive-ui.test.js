const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const publicPages = [
  "frontend/index.html",
  "frontend/products.html",
  "frontend/product.html",
  "frontend/marketplace.html",
  "frontend/marketplace-listing.html",
  "frontend/categories.html",
  "frontend/contact.html",
  "frontend/learn.html",
  "frontend/cart.html"
];

test("all public pages use the shared header and navigation scripts", () => {
  for (const page of publicPages) {
    const html = read(page);
    assert.match(html, /<div class="public-header">/, page);
    assert.match(html, /<header class="site-header"><nav class="container nav" data-nav><\/nav><\/header>/, page);
    assert.match(html, /data-support-phones/, page);
    assert.match(html, /<script src="js\/app\.js" defer><\/script>/, page);
    assert.match(html, /<script src="js\/storefront-boot\.js" defer><\/script>/, page);
  }
});

test("mobile menu button is accessible and updates expanded state", () => {
  const js = read("frontend/js/app.js");
  assert.match(js, /aria-controls="\$\{menuId\}"/);
  assert.match(js, /aria-expanded="false"/);
  assert.match(js, /aria-label="Open navigation menu"/);
  assert.match(js, /setAttribute\("aria-expanded", String\(isOpen\)\)/);
  assert.match(js, /setAttribute\("aria-expanded", "false"\)/);
});

test("mobile menu closes on link click, outside click, Escape, and sell action", () => {
  const js = read("frontend/js/app.js");
  assert.match(js, /querySelectorAll\("a"\)\.forEach/);
  assert.match(js, /document\.addEventListener\("click"/);
  assert.match(js, /event\.key === "Escape"/);
  assert.match(js, /closeMenu\(\);\s*try/);
});

test("homepage hero system is removed and compact search remains first", () => {
  const html = read("frontend/index.html");
  const css = read("frontend/css/styles.css");
  assert.equal((html.match(/class="home-hero"/g) || []).length, 0);
  assert.equal((html.match(/<h1\b/g) || []).length, 1);
  assert.match(html, /class="home-intro"/);
  assert.match(html, /data-home-search/);
  assert.match(html, /data-featured-categories/);
  assert.ok(html.indexOf("data-home-search") < html.indexOf("data-featured-categories"));
  assert.doesNotMatch(html, /Trusted online marketplace for Ethiopia/);
  assert.doesNotMatch(html, /data-promo/);
  assert.doesNotMatch(html, /data-hero/);
  assert.doesNotMatch(css, /home-hero/);
  assert.match(css, /\.home-search\s*\{[\s\S]*grid-template-columns: minmax\(0, 1fr\) auto/);
});

test("homepage browse categories section is dynamic and responsive", () => {
  const html = read("frontend/index.html");
  const js = read("frontend/js/app.js");
  const css = read("frontend/css/styles.css");
  assert.match(html, /Browse Categories/);
  assert.match(html, /data-featured-categories/);
  assert.match(js, /api\.get\("\/api\/categories"\)/);
  assert.match(js, /viewAllCategoriesCard/);
  assert.match(css, /\.home-category-grid\s*\{[\s\S]*repeat\(auto-fit, minmax\(156px, 1fr\)\)/);
  assert.match(css, /\.home-category-card a\s*\{[\s\S]*grid-template-rows: minmax\(0, 1fr\) auto/);
  assert.match(css, /\.home-category-image img\s*\{[\s\S]*object-fit: cover/);
  assert.match(css, /@media \(max-width: 640px\)[\s\S]*\.grid\.categories\s*\{[\s\S]*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
});

test("posted dates and admin homepage settings are wired", () => {
  const app = read("frontend/js/app.js");
  const admin = read("frontend/js/admin.js");
  const publicRoutes = read("backend/routes/public.js");
  const listingRepo = read("backend/marketplace/repositories/listingRepository.js");
  assert.match(app, /function postedDateHtml/);
  assert.match(app, /<time class="posted-date"/);
  assert.match(publicRoutes, /p\.created_at AS posted_at/);
  assert.match(listingRepo, /COALESCE\(l\.published_at, l\.created_at\) AS posted_at/);
  assert.match(admin, /homepageFields/);
  assert.doesNotMatch(admin, /Upload Hero Background/);
  assert.doesNotMatch(admin, /"hero_title"/);
});

test("public listing pagination uses 8 item pages with numbered controls", () => {
  const app = read("frontend/js/app.js");
  const publicRoutes = read("backend/routes/public.js");
  const listingService = read("backend/marketplace/services/listingService.js");
  assert.match(app, /const LISTING_PAGE_SIZE = 8/);
  assert.match(app, /function renderPaginationControls/);
  assert.match(app, /class="btn secondary page-number/);
  assert.match(app, /aria-current="page"/);
  assert.match(app, /limit=\$\{LISTING_PAGE_SIZE\}/);
  assert.match(publicRoutes, /Number\(req\.query\.limit\) \|\| 8[\s\S]*, 8\)/);
  assert.match(listingService, /parsePagination\(query, \{ defaultLimit: 8, maxLimit: 8 \}\)/);
});

test("homepage defaults seed without overwriting admin-edited settings", () => {
  const schema = read("backend/models/schema.js");
  assert.match(schema, /\["hero_title",/);
  assert.match(schema, /\["hero_background_image",/);
  assert.match(schema, /\["promotional_banner",/);
  assert.match(schema, /\["home_trust_1_title",/);
  assert.match(schema, /\["support_header_message",/);
  assert.match(schema, /\["home_categories_visible",/);
  assert.match(schema, /INSERT INTO site_settings \(key, value\)[\s\S]*ON CONFLICT \(key\) DO NOTHING/);
  assert.doesNotMatch(schema, /INSERT INTO site_settings \(key, value\)[\s\S]*ON CONFLICT \(key\) DO UPDATE/);
});

test("announcement strip uses shared Ethiopian brand treatment", () => {
  const css = read("frontend/css/styles.css");
  assert.match(css, /\.topbar\s*\{[\s\S]*var\(--brand-dark\)/);
  assert.match(css, /\.topbar\s*\{[\s\S]*border-bottom: 3px solid var\(--gold\)/);
  assert.match(css, /\.topbar\s*\{[\s\S]*box-shadow: inset 0 -1px 0 var\(--red\)/);
});

test("public responsive rules use shared breakpoints and avoid fixed overflow layouts", () => {
  const css = read("frontend/css/styles.css");
  assert.match(css, /@media \(max-width: 899px\)/);
  assert.match(css, /@media \(max-width: 640px\)/);
  assert.match(css, /@media \(min-width: 641px\) and \(max-width: 899px\)/);
  assert.match(css, /@media \(min-width: 900px\) and \(max-width: 1199px\)/);
  assert.match(css, /\.grid\.products\s*\{ grid-template-columns: repeat\(auto-fill, minmax\(220px, 1fr\)\); \}/);
  assert.match(css, /\.grid\.categories\s*\{ grid-template-columns: repeat\(auto-fill, minmax\(240px, 1fr\)\); \}/);
  assert.doesNotMatch(css, /width:\s*100vw/);
});

test("desktop navigation is visible from laptop widths while mobile menu is scoped below 900px", () => {
  const css = read("frontend/css/styles.css");
  assert.match(css, /@media \(max-width: 899px\)[\s\S]*\.mobile-toggle \{ display: inline-flex; \}/);
  assert.match(css, /@media \(min-width: 900px\)[\s\S]*\.mobile-toggle \{ display: none; \}/);
  assert.match(css, /@media \(min-width: 900px\)[\s\S]*\.nav-links \{ display: flex !important; \}/);
});

test("existing SEO metadata remains present after UI repair", () => {
  for (const page of publicPages.filter((page) => page !== "frontend/cart.html")) {
    const html = read(page);
    assert.match(html, /<link rel="canonical"/, page);
    assert.match(html, /<meta name="description"/, page);
  }
});
