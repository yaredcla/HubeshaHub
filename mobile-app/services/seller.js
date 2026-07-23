import { apiRequest } from "./api";
import { getMobileNotificationSession, saveSellerSession, clearSellerSession } from "./mobileSession";

async function sellerRequest(path, options = {}) {
  const session = await getMobileNotificationSession();
  if (!session?.token) throw new Error("Seller login is required.");
  return apiRequest(`/api/marketplace/seller${path}`, {
    ...options,
    credentials: "include",
    headers: {
      ...(options.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
      Authorization: `Bearer ${session.token}`,
      ...(options.headers || {})
    }
  });
}

export async function loginSellerWithGoogle(idToken) {
  const result = await apiRequest("/api/marketplace/auth/mobile/google", {
    method: "POST",
    body: JSON.stringify({ id_token: idToken })
  });
  await saveSellerSession({ token: result.token, seller: result.seller });
  return result;
}

export async function getSellerSession() {
  const session = await getMobileNotificationSession();
  if (!session) return { authenticated: false, seller: null };
  try {
    const profile = await sellerRequest("/profile");
    return { authenticated: true, seller: profile, session };
  } catch (error) {
    if (error.status === 401 || error.status === 403) await clearSellerSession();
    return { authenticated: false, seller: null };
  }
}

export const sellerApi = {
  clearSession: clearSellerSession,
  getSession: getSellerSession,
  getProfile: () => sellerRequest("/profile"),
  updateProfile: (payload) => sellerRequest("/profile", { method: "PATCH", body: JSON.stringify(payload) }),
  dashboardSummary: () => sellerRequest("/dashboard-summary"),
  categories: () => sellerRequest("/categories"),
  listings: ({ page = 1, search = "", status = "" } = {}) => {
    const params = new URLSearchParams({ page: String(page), limit: "20", search, status });
    return sellerRequest(`/listings?${params.toString()}`);
  },
  createListing: (payload) => sellerRequest("/listings", { method: "POST", body: JSON.stringify(payload) }),
  updateListing: (id, payload) => sellerRequest(`/listings/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(payload) }),
  submitListing: (id) => sellerRequest(`/listings/${encodeURIComponent(id)}/submit-review`, { method: "POST", body: "{}" }),
  uploadListingImages: (id, formData) => sellerRequest(`/listings/${encodeURIComponent(id)}/images`, { method: "POST", body: formData }),
  feePlans: () => sellerRequest("/fee-plans"),
  initializeListingPayment: (listingIds, feePlanId = "") => sellerRequest("/payments/batches/initialize", {
    method: "POST",
    body: JSON.stringify({ listing_ids: listingIds, ...(feePlanId ? { fee_plan_id: feePlanId } : {}) })
  }),
  verifyPayment: (reference) => sellerRequest(`/payments/${encodeURIComponent(reference)}/verify`, { method: "POST", body: "{}" }),
  paymentStatus: (reference) => sellerRequest(`/payments/${encodeURIComponent(reference)}/status`),
  orders: ({ page = 1, search = "", status = "" } = {}) => {
    const params = new URLSearchParams({ page: String(page), limit: "20", search, status });
    return sellerRequest(`/orders?${params.toString()}`);
  }
};

export function sellerDestination(seller) {
  if (!seller) return "/seller/login";
  if (!seller.onboarding_complete) return "/seller/onboarding";
  if (seller.seller_status === "active") return "/seller/dashboard";
  return "/seller/status";
}
