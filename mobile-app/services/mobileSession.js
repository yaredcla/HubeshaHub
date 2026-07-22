import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";

export const NOTIFICATION_SESSION_KEYS = [
  "habesha-hub-mobile-session",
  "habesha-hub-seller-session"
];

export const SELLER_TOKEN_KEY = "habesha-hub-seller-token";
export const SELLER_SESSION_KEY = "habesha-hub-seller-session";

function parseJson(value) {
  if (!value) return null;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function accountIdFrom(session) {
  return String(
    session.account_id ||
    session.accountId ||
    session.seller?.id ||
    session.user?.id ||
    session.id ||
    session.email ||
    ""
  );
}

function normalizeSession(session) {
  if (!session || typeof session !== "object") return null;
  const role = String(session.role || "seller").toLowerCase();
  const token = session.token || session.accessToken || session.jwt || "";
  const accountId = accountIdFrom(session);
  if (role === "seller" && accountId && token) {
    return {
      type: "seller",
      role: "seller",
      accountId,
      token,
      seller: session.seller || session.user || null,
      headers: { Authorization: `Bearer ${token}` }
    };
  }

  return null;
}

export async function getMobileNotificationSession() {
  const token = await SecureStore.getItemAsync(SELLER_TOKEN_KEY);
  const sellerSession = parseJson(await AsyncStorage.getItem(SELLER_SESSION_KEY));
  const secureSession = normalizeSession({ ...sellerSession, token, role: "seller" });
  if (secureSession) return secureSession;

  for (const key of NOTIFICATION_SESSION_KEYS) {
    const normalized = normalizeSession(parseJson(await AsyncStorage.getItem(key)));
    if (normalized) return normalized;
  }
  return null;
}

export async function saveSellerSession({ token, seller }) {
  await SecureStore.setItemAsync(SELLER_TOKEN_KEY, token);
  await AsyncStorage.setItem(SELLER_SESSION_KEY, JSON.stringify({ role: "seller", seller, account_id: seller?.id }));
}

export async function clearSellerSession() {
  await SecureStore.deleteItemAsync(SELLER_TOKEN_KEY);
  await AsyncStorage.removeItem(SELLER_SESSION_KEY);
}

export async function clearNotificationSessionCache(session) {
  if (!session) return;
  await AsyncStorage.removeItem(`habesha-hub-notification-seen:${session.type}:${session.role}:${session.accountId}`);
}
