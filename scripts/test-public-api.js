const BASE_URL = (process.env.TEST_API_BASE_URL || process.env.API_BASE_URL || "http://localhost:3000").replace(/\/$/, "");

async function request(path, options = {}) {
  const url = `${BASE_URL}${path}`;
  const response = await fetch(url, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {})
    }
  });
  const text = await response.text();
  let body;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  if (!response.ok) {
    throw new Error(`${response.status} ${response.statusText} for ${url}: ${typeof body === "string" ? body : JSON.stringify(body)}`);
  }
  console.log(`OK ${response.status} ${url}`);
  return body;
}

async function main() {
  console.log(`Testing public API: ${BASE_URL}`);

  const health = await request("/health");
  if (health?.status !== "ok") {
    throw new Error(`/health returned unexpected payload: ${JSON.stringify(health)}`);
  }

  const site = await request("/api/site");
  if (!site?.settings) {
    throw new Error("/api/site did not return settings.");
  }

  await request("/api/categories");
  const products = await request("/api/products");
  if (!Array.isArray(products?.items)) {
    throw new Error("/api/products did not return an items array.");
  }

  if (products.items[0]) {
    const product = await request(`/api/products/${encodeURIComponent(products.items[0].slug || products.items[0].id)}`);
    const variant = product.variants?.find((item) => item.stock_status !== "out_of_stock");
    await request("/api/carts", {
      method: "POST",
      body: JSON.stringify({
        customerName: "API Test",
        customerPhone: "",
        note: "Automated public API route test",
        items: [{
          productId: product.id,
          variantId: variant?.id || null,
          quantity: 1
        }]
      })
    });
  } else {
    console.log("SKIP POST /api/carts because /api/products returned no products.");
  }

  console.log("Public API routes verified.");
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
