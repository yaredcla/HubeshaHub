const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

function tagContent(html, selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const regex = new RegExp(`<meta\\s+[^>]*(?:name|property)=["']${escaped}["'][^>]*content=["']([^"']+)["'][^>]*>`, "i");
  return html.match(regex)?.[1] || "";
}

function canonical(html) {
  return html.match(/<link\s+rel="canonical"\s+href="([^"]+)"/i)?.[1] || "";
}

function title(html) {
  return html.match(/<title>([^<]+)<\/title>/i)?.[1] || "";
}

test("homepage has brand-focused title, description, canonical, and one H1", () => {
  const html = read("frontend/index.html");
  assert.equal(title(html), "Habesha Hub | Online Marketplace in Ethiopia");
  assert.match(title(html), /Habesha Hub/);
  assert.ok(tagContent(html, "description").length > 40);
  assert.equal(canonical(html), "https://hubeshahub.onrender.com/");
  assert.equal((html.match(/<h1\b/g) || []).length, 1);
  assert.match(html, /Habesha Hub Marketplace/);
  assert.match(html, /Browse products and marketplace listings from sellers across Ethiopia/);
});

test("homepage JSON-LD parses and contains organization and website alternate names", () => {
  const html = read("frontend/index.html");
  const json = html.match(/<script type="application\/ld\+json">\s*([\s\S]*?)\s*<\/script>/)?.[1];
  assert.ok(json);
  const data = JSON.parse(json);
  const graph = data["@graph"];
  assert.equal(graph[0]["@type"], "Organization");
  assert.equal(graph[1]["@type"], "WebSite");
  assert.ok(graph[0].alternateName.includes("HabeshaHub"));
  assert.ok(graph[0].alternateName.includes("HubeshaHub"));
  assert.equal(graph[1].potentialAction["@type"], "SearchAction");
});

test("important public pages have unique titles and descriptions", () => {
  const pages = [
    "frontend/index.html",
    "frontend/products.html",
    "frontend/marketplace.html",
    "frontend/categories.html",
    "frontend/contact.html",
    "frontend/learn.html"
  ];
  const titles = pages.map((page) => title(read(page)));
  assert.equal(new Set(titles).size, titles.length);
  for (const page of pages) {
    const html = read(page);
    assert.ok(tagContent(html, "description"), `${page} needs a description`);
    assert.match(html, /<meta name="robots" content="index, follow">/);
    assert.ok(canonical(html).startsWith("https://hubeshahub.onrender.com"));
  }
});

test("Open Graph and Twitter metadata exist on important pages", () => {
  for (const page of ["frontend/index.html", "frontend/products.html", "frontend/marketplace.html", "frontend/learn.html"]) {
    const html = read(page);
    assert.equal(tagContent(html, "og:site_name"), "Habesha Hub");
    assert.ok(tagContent(html, "og:title"));
    assert.ok(tagContent(html, "og:description"));
    assert.ok(tagContent(html, "og:url").startsWith("https://hubeshahub.onrender.com"));
    assert.ok(tagContent(html, "og:image").startsWith("https://hubeshahub.onrender.com/assets/"));
    assert.equal(tagContent(html, "twitter:card"), "summary_large_image");
  }
});

test("robots.txt exists, references sitemap, and does not block public assets", () => {
  const robots = read("frontend/robots.txt");
  assert.match(robots, /Allow: \//);
  assert.match(robots, /Disallow: \/admin\//);
  assert.match(robots, /Disallow: \/sell\//);
  assert.match(robots, /Disallow: \/api\//);
  assert.match(robots, /Sitemap: https:\/\/hubeshahub\.onrender\.com\/sitemap\.xml/);
  assert.doesNotMatch(robots, /Disallow: \/css|Disallow: \/js|Disallow: \/assets/);
});

test("sitemap includes canonical public pages and excludes private/state URLs", () => {
  const sitemap = read("frontend/sitemap.xml");
  assert.match(sitemap, /<loc>https:\/\/hubeshahub\.onrender\.com\/<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/hubeshahub\.onrender\.com\/products\.html<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/hubeshahub\.onrender\.com\/marketplace\.html<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/hubeshahub\.onrender\.com\/learn\.html<\/loc>/);
  assert.doesNotMatch(sitemap, /\/admin\//);
  assert.doesNotMatch(sitemap, /\/sell\/dashboard/);
  assert.doesNotMatch(sitemap, /\/api\//);
  assert.doesNotMatch(sitemap, /cart\.html/);
  assert.doesNotMatch(sitemap, /payment-/);
});

test("private and state pages have noindex controls", () => {
  assert.match(read("frontend/cart.html"), /<meta name="robots" content="noindex, nofollow">/);
  assert.match(read("frontend/404.html"), /<meta name="robots" content="noindex, nofollow">/);
  const server = read("backend/server.js");
  assert.match(server, /X-Robots-Tag/);
  assert.match(server, /req\.path\.startsWith\("\/admin\/"\)/);
  assert.match(server, /req\.path\.startsWith\("\/sell\/"\)/);
});

test("important images and logo link are SEO accessible", () => {
  const index = read("frontend/index.html");
  const app = read("frontend/js/app.js");
  assert.match(index, /data-featured-categories/);
  assert.match(app, /alt="\$\{escapeHtml\(category\.name\)\} category"/);
  assert.match(app, /loading="lazy" decoding="async"/);
  assert.match(app, /aria-label="Habesha Hub homepage"/);
  assert.match(app, /alt="Habesha Hub"/);
});

test("server serves real 404 and supports Google verification injection", () => {
  const server = read("backend/server.js");
  assert.match(server, /GOOGLE_SITE_VERIFICATION/);
  assert.match(server, /sendSeoHtml\(res, "404\.html", 404\)/);
  assert.match(server, /PUBLIC_SITE_URL/);
});
