const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

test("learn.html exists and boots through the storefront Learn initializer", () => {
  const html = read("frontend/learn.html");
  assert.match(html, /<title>Learn How to Use Habesha Hub \| Video Guides<\/title>/);
  assert.match(html, /data-storefront-page="initLearn"/);
  assert.match(html, /data-tutorial-videos-section/);
});

test("homepage contains compact tutorial CTA without full tutorial grid", () => {
  const html = read("frontend/index.html");
  assert.match(html, /home-learn-cta/);
  assert.match(html, /href="learn\.html"/);
  assert.doesNotMatch(html, /data-tutorial-video-grid/);
  assert.doesNotMatch(html, /data-tutorial-videos-section/);
});

test("public navigation includes Learn link and active state", () => {
  const js = read("frontend/js/app.js");
  assert.match(js, /href="learn\.html"/);
  assert.match(js, /active === "learn"/);
  assert.match(js, /initLearn/);
});

test("learn page uses existing dynamic tutorial source", () => {
  const js = read("frontend/js/app.js");
  assert.match(js, /const tutorialVideos = \[/);
  assert.match(js, /siteState\.settings/);
  assert.match(js, /tutorialVideoSettings\(\)\.filter/);
});

test("empty tutorial state is friendly", () => {
  const js = read("frontend/js/app.js");
  assert.match(js, /Tutorials are being prepared\. Please check back soon\./);
  assert.doesNotMatch(js, /Cannot read properties/);
});

test("YouTube tutorial cards use safe external links and lazy thumbnails", () => {
  const js = read("frontend/js/app.js");
  assert.match(js, /i\.ytimg\.com\/vi/);
  assert.match(js, /target="_blank" rel="noopener noreferrer"/);
  assert.match(js, /loading="lazy"/);
  assert.doesNotMatch(js, /autoplay=1/);
});

test("mobile tutorial layout is present", () => {
  const css = read("frontend/css/styles.css");
  assert.match(css, /@media \(max-width: 760px\)/);
  assert.match(css, /\.tutorial-video-grid \{ grid-template-columns: 1fr; \}/);
  assert.match(css, /\.learn-video-grid\s*\{\s*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/);
});
