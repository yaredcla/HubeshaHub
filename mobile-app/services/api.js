const RAW_API_BASE_URL = process.env.EXPO_PUBLIC_API_BASE_URL;
const API_BASE_URL = normalizeApiBaseUrl(RAW_API_BASE_URL);

function normalizeApiBaseUrl(value) {
  if (!value) return "";
  return value.trim().replace(/\/$/, "").replace(/\/api$/, "");
}

export function getApiBaseUrl() {
  return API_BASE_URL;
}

export function logApiConfiguration() {
  if (__DEV__) {
    console.log("Habesha Hub API base URL:", API_BASE_URL || "MISSING EXPO_PUBLIC_API_BASE_URL");
  }
}

function requireApiBaseUrl() {
  if (!API_BASE_URL) {
    throw new Error("Missing EXPO_PUBLIC_API_BASE_URL. Add it to mobile-app/.env, then restart Expo with: npx expo start -c");
  }
}

function apiUrl(path) {
  requireApiBaseUrl();
  return `${API_BASE_URL}${path}`;
}

export async function apiRequest(path, options = {}) {
  const url = apiUrl(path);
  let response;

  try {
    response = await fetch(url, {
      ...options,
      headers: {
        ...(options.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
        ...(options.headers || {})
      }
    });
  } catch (error) {
    const details = {
      status: "NETWORK_ERROR",
      message: error.message || "Network request failed",
      url,
      apiBaseUrl: API_BASE_URL
    };
    console.error("API request failed", details);
    const requestError = new Error(`Network error: ${details.message}\nURL: ${url}\nAPI base URL: ${API_BASE_URL}`);
    requestError.status = "NETWORK_ERROR";
    requestError.url = url;
    requestError.apiBaseUrl = API_BASE_URL;
    throw requestError;
  }

  if (!response.ok) {
    let message = response.statusText || "Request failed";
    try {
      const data = await response.json();
      message = data.message || message;
    } catch {
      message = response.statusText || message;
    }
    const details = {
      status: response.status,
      message,
      url,
      apiBaseUrl: API_BASE_URL
    };
    console.error("API request failed", details);
    const requestError = new Error(`HTTP ${response.status}: ${message}\nURL: ${url}\nAPI base URL: ${API_BASE_URL}`);
    requestError.status = response.status;
    requestError.url = url;
    requestError.apiBaseUrl = API_BASE_URL;
    throw requestError;
  }

  if (response.status === 204) return null;
  return response.json();
}

const request = apiRequest;

async function getAllProducts(filters = {}) {
  const limit = 48;
  let page = 1;
  let allItems = [];
  let totalPages = 1;

  do {
    const result = await api.getProducts({ ...filters, page, limit });
    const items = Array.isArray(result.items) ? result.items : [];
    allItems = allItems.concat(items);
    totalPages = Number(result.totalPages || 1);
    page += 1;
  } while (page <= totalPages);

  return allItems;
}

export const api = {
  getSite: () => request("/api/site"),
  getCategories: (search = "") => request(`/api/categories?search=${encodeURIComponent(search)}`),
  getProducts: ({ page = 1, limit = 48, search = "", category = "", featured = false, newest = false } = {}) => {
    const params = new URLSearchParams({
      page: String(page),
      limit: String(limit),
      search,
      category
    });
    if (featured) params.set("featured", "true");
    if (newest) params.set("new", "true");
    return request(`/api/products?${params.toString()}`);
  },
  getAllProducts,
  getProduct: (id) => request(`/api/products/${encodeURIComponent(id)}`),
  getMarketplaceCategories: () => request("/api/marketplace/categories"),
  getMarketplaceListings: ({ page = 1, limit = 24, search = "", category = "" } = {}) => {
    const params = new URLSearchParams({ page: String(page), limit: String(limit), search, category });
    return request(`/api/marketplace/listings?${params.toString()}`);
  },
  getMarketplaceListing: (id) => request(`/api/marketplace/listings/${encodeURIComponent(id)}`),
  submitCart: (payload) => request("/api/checkout/cart-requests", {
    method: "POST",
    body: JSON.stringify(payload)
  })
};
