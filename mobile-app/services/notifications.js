import * as Linking from "expo-linking";
import { router } from "expo-router";
import { apiRequest, getApiBaseUrl } from "./api";

const SELLER_BASE = "/api/marketplace/seller/notifications";

function baseFor(session) {
  return session?.type === "seller" ? SELLER_BASE : "";
}

function headersFor(session, options = {}) {
  return {
    ...(options.body ? { "Content-Type": "application/json" } : {}),
    ...(session?.headers || {}),
    ...(options.headers || {})
  };
}

async function notificationRequest(session, path, options = {}) {
  const base = baseFor(session);
  if (!base) throw new Error("Notification session is not available.");
  try {
    return await apiRequest(`${base}${path}`, {
      ...options,
      credentials: "include",
      headers: headersFor(session, options)
    });
  } catch (error) {
    if (error.status === 401 || error.status === 403) error.sessionExpired = true;
    throw error;
  }
}

export function getUnreadCount(session) {
  return notificationRequest(session, "/unread-count");
}

export function getUnreadNotifications(session, limit = 6) {
  return notificationRequest(session, `?status=unread&limit=${limit}`);
}

export function listNotifications(session, { page = 1, limit = 12, status = "all", search = "", category = "" } = {}) {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
    status,
    search,
    category
  });
  return notificationRequest(session, `?${params.toString()}`);
}

export function markRead(session, id) {
  return notificationRequest(session, `/${encodeURIComponent(id)}/read`, { method: "PATCH" });
}

export function markAllRead(session) {
  return notificationRequest(session, "/read-all", { method: "PATCH" });
}

export function deleteNotification(session, id) {
  return notificationRequest(session, `/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export function safeNotificationTarget(path, role) {
  const value = String(path || "").trim();
  if (!value || value.startsWith("//") || value.includes("javascript:") || value.includes("data:")) return null;
  if (!value.startsWith("/")) return null;
  if (value.startsWith("/admin/")) return null;

  if (value.startsWith("/sell/orders")) return { kind: "route", href: "/notifications" };
  if (value.startsWith("/sell/listings") || value.startsWith("/sell/dashboard")) return { kind: "route", href: "/notifications" };
  if (value.startsWith("/sell/")) return { kind: "web", href: `${getApiBaseUrl()}${value}` };
  return null;
}

export async function openNotificationTarget(path, role) {
  const target = safeNotificationTarget(path, role);
  if (!target) return false;
  if (target.kind === "route") router.push(target.href);
  else await Linking.openURL(target.href);
  return true;
}

export function notificationTone(notification) {
  const text = `${notification?.notification_type || ""} ${notification?.title || ""}`.toLowerCase();
  if (text.includes("reject") || text.includes("suspend")) return "error";
  if (text.includes("approved") || text.includes("success")) return "success";
  if (notification?.priority === "urgent" || notification?.priority === "high" || text.includes("review") || text.includes("pending")) return "warning";
  return "info";
}
