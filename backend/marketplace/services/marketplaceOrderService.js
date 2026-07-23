const orderRepository = require("../repositories/orderRepository");
const auditService = require("./auditService");
const notificationService = require("./notificationService");
const { parsePagination, cleanSearch } = require("../validators/query");

const transitions = {
  pending: new Set(["confirmed", "cancelled"]),
  confirmed: new Set(["preparing", "cancelled"]),
  preparing: new Set(["ready"]),
  ready: new Set(["completed"])
};

async function listSellerOrders(sellerId, query) {
  return orderRepository.listSellerOrders({ sellerId, search: cleanSearch(query.search), status: cleanSearch(query.status), ...parsePagination(query) });
}

async function getSellerOrder(sellerId, orderId) {
  return orderRepository.getSellerOrder(sellerId, orderId);
}

async function updateSellerOrderStatus({ sellerId, orderId, nextStatus }) {
  const order = await orderRepository.getSellerOrder(sellerId, orderId);
  if (!order) return null;
  if (!transitions[order.status]?.has(nextStatus)) {
    const error = new Error("Invalid order status transition.");
    error.status = 400;
    throw error;
  }
  const updated = await orderRepository.updateSellerOrderStatus({ sellerId, orderId, fromStatus: order.status, toStatus: nextStatus, actorId: sellerId });
  await auditService.recordAuditLog({ actorType: "seller", actorId: sellerId, action: "marketplace_order_status_changed", entityType: "marketplace_order", entityId: orderId, metadata: { from: order.status, to: nextStatus } });
  await notificationService.createMany([
    {
      recipientType: "seller",
      recipientId: sellerId,
      actorType: "seller",
      actorId: sellerId,
      type: `order_${nextStatus}`,
      title: `Order ${nextStatus}`,
      message: `Order ${(updated.public_reference || updated.cart_code)} was changed from ${order.status} to ${nextStatus}.`,
      linkUrl: `/sell/order-details.html?id=${updated.id}`,
      entityType: "marketplace_order",
      entityId: updated.id,
      priority: ["cancelled", "completed"].includes(nextStatus) ? "high" : "normal",
      eventKey: `marketplace-order-status-seller-${updated.id}-${nextStatus}`
    },
    {
      recipientType: "all_admins",
      actorType: "seller",
      actorId: sellerId,
      type: `order_${nextStatus}`,
      title: `Marketplace order ${nextStatus}`,
      message: `Seller changed order ${(updated.public_reference || updated.cart_code)} from ${order.status} to ${nextStatus}.`,
      linkUrl: `/admin/marketplace-orders.html?id=${updated.id}`,
      entityType: "marketplace_order",
      entityId: updated.id,
      priority: "normal",
      eventKey: `marketplace-order-status-admin-${updated.id}-${nextStatus}`
    }
  ]);
  return updated;
}

async function listAdminOrders(query) {
  return orderRepository.listAdminOrders({ search: cleanSearch(query.search), status: cleanSearch(query.status), ...parsePagination(query) });
}

async function getAdminOrder(orderId) {
  return orderRepository.getAdminOrder(orderId);
}

async function deleteAdminOrder({ orderId, admin }) {
  if (admin.role !== "super_admin") throw Object.assign(new Error("Super Admin access required."), { status: 403 });
  const order = await orderRepository.softDeleteAdminOrder({ orderId, adminId: admin.id });
  if (order) await auditService.recordAuditLog({ actorType: "super_admin", actorId: admin.id, action: "marketplace_order_deleted", entityType: "marketplace_order", entityId: orderId, metadata: {} });
  return order;
}

module.exports = { listSellerOrders, getSellerOrder, updateSellerOrderStatus, listAdminOrders, getAdminOrder, deleteAdminOrder };
