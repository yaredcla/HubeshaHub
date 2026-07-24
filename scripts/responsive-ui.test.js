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
    assert.match(html, /<header class="site-header"><nav class="container nav" data-nav><\/nav><\/header>/, page);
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

test("homepage has one hero and mobile hero image is in normal flow", () => {
  const html = read("frontend/index.html");
  const css = read("frontend/css/styles.css");
  assert.equal((html.match(/class="home-hero"/g) || []).length, 1);
  assert.doesNotMatch(html, /Trusted online marketplace for Ethiopia/);
  assert.doesNotMatch(html, /data-promo/);
  assert.match(css, /\.home-hero-grid\s*\{[\s\S]*display: grid/);
  assert.match(css, /\.home-hero-media img\s*\{[\s\S]*position: relative/);
  assert.match(css, /@media \(max-width: 899px\)[\s\S]*\.home-hero-grid\s*\{[\s\S]*grid-template-columns: 1fr/);
  assert.doesNotMatch(css, /@media \(max-width: 899px\)[\s\S]*\.home-hero-media img\s*\{[\s\S]*position: absolute/);
});

test("homepage browse categories section is dynamic and responsive", () => {
  const html = read("frontend/index.html");
  const js = read("frontend/js/app.js");
  const css = read("frontend/css/styles.css");
  assert.match(html, /Browse Categories/);
  assert.match(html, /data-featured-categories/);
  assert.match(js, /api\.get\("\/api\/categories"\)/);
  assert.match(js, /viewAllCategoriesCard/);
  assert.match(css, /\.home-category-grid\s*\{[\s\S]*repeat\(auto-fit, minmax\(150px, 1fr\)\)/);
  assert.match(css, /@media \(max-width: 640px\)[\s\S]*\.grid\.categories\s*\{[\s\S]*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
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
