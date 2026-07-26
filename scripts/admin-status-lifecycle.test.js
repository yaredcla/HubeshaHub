const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

test("admin store products have a narrow status update endpoint", () => {
  const routes = read("backend/routes/admin.js");
  const adminUi = read("frontend/js/admin.js");

  assert.match(routes, /router\.patch\("\/products\/:id\/status"/);
  assert.match(routes, /stockStatuses\.has\(req\.body\.stock_status\)/);
  assert.match(routes, /is_visible =/);
  assert.match(routes, /RETURNING id, stock_status, is_visible, updated_at/);
  assert.match(adminUi, /data-save-product-status/);
  assert.match(adminUi, /\/api\/admin\/products\/\$\{button\.dataset\.saveProductStatus\}\/status/);
});

test("marketplace listing lifecycle updates must fail when no row changes", () => {
  const service = read("backend/marketplace/services/moderationService.js");
  const adminUi = read("frontend/js/admin.js");

  assert.match(service, /Listing status could not be changed/);
  assert.match(service, /error\.status = 409/);
  assert.match(service, /marketplace_listing_status_changed/);
  assert.match(adminUi, /lifecycleOptions/);
  assert.match(adminUi, /listing\.status === value \? "selected" : ""/);
  assert.match(adminUi, /Awaiting Payment/);
});
