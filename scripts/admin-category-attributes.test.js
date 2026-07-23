const test = require("node:test");
const assert = require("node:assert/strict");

function esc(value = "") {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function normalizeCategoryAttributes(payload) {
  const list = Array.isArray(payload) ? payload : Array.isArray(payload?.attributes) ? payload.attributes : [];
  return list.filter(Boolean).map((attribute) => {
    if (Array.isArray(attribute.options)) return attribute;
    if (Array.isArray(attribute.options_json)) return { ...attribute, options: attribute.options_json };
    if (typeof attribute.options_json === "string") {
      try {
        const parsed = JSON.parse(attribute.options_json);
        return { ...attribute, options: Array.isArray(parsed) ? parsed : [] };
      } catch {
        return { ...attribute, options: [] };
      }
    }
    return { ...attribute, options: [] };
  });
}

function renderAttributeRows(payload, body) {
  if (!body) return [];
  const attributes = normalizeCategoryAttributes(payload);
  body.innerHTML = "";
  body.innerHTML = attributes.map((row) => {
    const options = Array.isArray(row.options) ? row.options : [];
    return `<tr><td>${esc(row.name)}<br><span class="muted">${esc(row.key)}</span></td><td>${esc(row.input_type)}</td><td>${esc(options.join(", "))}</td><td>${row.is_required ? "Yes" : "No"}</td><td>${row.is_filterable ? "Yes" : "No"}</td><td>${row.is_searchable ? "Yes" : "No"}</td><td>${Number(row.display_order || 0)}</td><td>${row.is_active ? "Yes" : "No"}</td><td class="actions"><button class="btn secondary" data-edit-attribute="${esc(row.id)}">Edit</button><button class="btn danger" data-delete-attribute="${esc(row.id)}">Disable</button></td></tr>`;
  }).join("") || `<tr><td colspan="9">No attributes configured.</td></tr>`;
  return attributes;
}

function fakeBody() {
  return { innerHTML: "stale" };
}

test("normalizes null attribute response", () => {
  assert.deepEqual(normalizeCategoryAttributes(null), []);
});

test("normalizes object response with attributes", () => {
  assert.deepEqual(normalizeCategoryAttributes({ attributes: [] }), []);
});

test("normalizes legacy array response", () => {
  assert.equal(normalizeCategoryAttributes([{ id: "a", options: ["Red"] }]).length, 1);
});

test("renders edit category with no attributes", () => {
  const body = fakeBody();
  const rows = renderAttributeRows([], body);
  assert.equal(rows.length, 0);
  assert.match(body.innerHTML, /No attributes configured/);
});

test("renders edit category with several attributes and escapes text", () => {
  const body = fakeBody();
  renderAttributeRows([
    { id: "1", name: "Brand", key: "brand", input_type: "text", display_order: 1, is_required: true, is_filterable: true, is_searchable: true, is_active: true },
    { id: "2", name: "<Color>", key: "color", input_type: "select", options_json: "[\"Red\",\"Blue\"]", display_order: 2, is_active: false }
  ], body);
  assert.match(body.innerHTML, /Brand/);
  assert.match(body.innerHTML, /&lt;Color&gt;/);
  assert.match(body.innerHTML, /Red, Blue/);
});

test("create category after editing clears stale rows", () => {
  const body = fakeBody();
  renderAttributeRows([{ id: "1", name: "Brand", key: "brand", input_type: "text" }], body);
  renderAttributeRows([], body);
  assert.doesNotMatch(body.innerHTML, /Brand/);
  assert.match(body.innerHTML, /No attributes configured/);
});

test("repeated edit does not duplicate rows", () => {
  const body = fakeBody();
  renderAttributeRows([{ id: "1", name: "Brand", key: "brand", input_type: "text" }], body);
  renderAttributeRows([{ id: "1", name: "Brand", key: "brand", input_type: "text" }], body);
  assert.equal((body.innerHTML.match(/data-edit-attribute/g) || []).length, 1);
});

test("renderer missing-container safety", () => {
  assert.deepEqual(renderAttributeRows([{ id: "1" }], null), []);
});

test("renderer function is available before edit handler runs", () => {
  assert.equal(typeof renderAttributeRows, "function");
  assert.equal(typeof normalizeCategoryAttributes, "function");
});
