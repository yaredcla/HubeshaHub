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

async function request(path, options = {}) {
  const url = apiUrl(path);
  let response;

  try {
    response = await fetch(url, {
      ...options,
      headers: {
        "Content-Type": "application/json",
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
    throw new Error(`Network error: ${details.message}\nURL: ${url}\nAPI base URL: ${API_BASE_URL}`);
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
    throw new Error(`HTTP ${response.status}: ${message}\nURL: ${url}\nAPI base URL: ${API_BASE_URL}`);
  }

  if (response.status === 204) return null;
  return response.json();
}

export const api = {
  getSite: () => request("/api/site"),
  getCategories: (search = "") => request(`/api/categories?search=${encodeURIComponent(search)}`),
  getProducts: ({ page = 1, search = "", category = "", featured = false, newest = false } = {}) => {
    const params = new URLSearchParams({
      page: String(page),
      search,
      category
    });
    if (featured) params.set("featured", "true");
    if (newest) params.set("new", "true");
    return request(`/api/products?${params.toString()}`);
  },
  getProduct: (id) => request(`/api/products/${encodeURIComponent(id)}`),
  submitCart: (payload) => request("/api/carts", {
    method: "POST",
    body: JSON.stringify(payload)
  })
};
