const { query } = require("../../config/db");

const priorities = new Set(["low", "normal", "high", "urgent"]);
const recipientTypes = new Set(["customer", "seller", "admin", "super_admin", "all_admins", "all_sellers", "system"]);

function cleanText(value, max = 500) {
  return String(value || "").replace(/[<>]/g, "").trim().slice(0, max);
}

function cleanUrl(value) {
  const url = String(value || "").trim();
  if (!url) return "";
  if (url.startsWith("/") && !url.startsWith("//")) return url.slice(0, 500);
  try {
    const parsed = new URL(url);
    return ["http:", "https:"].includes(parsed.protocol) ? url.slice(0, 500) : "";
  } catch {
    return "";
  }
}

function normalizeId(value) {
  return value ? String(value) : "";
}

function normalizeNotification(input = {}) {
  const recipientType = cleanText(input.recipientType || input.recipient_type, 40);
  if (!recipientTypes.has(recipientType)) throw Object.assign(new Error("Invalid notification recipient."), { status: 400 });
  const priority = cleanText(input.priority || "normal", 20);
  if (!priorities.has(priority)) throw Object.assign(new Error("Invalid notification priority."), { status: 400 });
  const title = cleanText(input.title, 160);
  if (!title) throw Object.assign(new Error("Notification title is required."), { status: 400 });
  return {
    recipientType,
    recipientId: normalizeId(input.recipientId || input.recipient_id),
    actorType: cleanText(input.actorType || input.actor_type || "system", 40),
    actorId: normalizeId(input.actorId || input.actor_id),
    type: cleanText(input.type || input.notificationType || input.notification_type || "system_announcement", 80),
    title,
    message: cleanText(input.message, 1000),
    linkUrl: cleanUrl(input.linkUrl || input.link_url),
    entityType: cleanText(input.entityType || input.entity_type, 80),
    entityId: normalizeId(input.entityId || input.entity_id),
    priority,
    metadata: input.metadata && typeof input.metadata === "object" ? input.metadata : {},
    expiresAt: input.expiresAt || input.expires_at || null,
    eventKey: cleanText(input.eventKey || input.event_key, 240)
  };
}

async function createNotification(input) {
  const data = normalizeNotification(input);
  try {
    const { rows } = await query(
      `INSERT INTO notifications (
        recipient_type, recipient_id, actor_type, actor_id, notification_type, title, message,
        link_url, entity_type, entity_id, priority, metadata_json, expires_at, event_key
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
      ON CONFLICT (event_key) WHERE event_key <> '' DO NOTHING
      RETURNING *`,
      [
        data.recipientType,
        data.recipientId,
        data.actorType,
        data.actorId,
        data.type,
        data.title,
        data.message,
        data.linkUrl,
        data.entityType,
        data.entityId,
        data.priority,
        JSON.stringify(data.metadata),
        data.expiresAt,
        data.eventKey
      ]
    );
    return rows[0] || null;
  } catch (error) {
    console.error("Notification create failed", { type: data.type, recipientType: data.recipientType, entityType: data.entityType, entityId: data.entityId, error: error.message });
    return null;
  }
}

async function createMany(notifications = []) {
  const created = [];
  for (const notification of notifications) {
    const row = await createNotification(notification);
    if (row) created.push(row);
  }
  return created;
}

function ownerClauses(owner, offset = 0) {
  const p = (index) => `$${index + offset}`;
  if (owner.type === "seller") {
    return {
      where: `((recipient_type = 'seller' AND recipient_id = ${p(1)}) OR recipient_type = 'all_sellers')`,
      params: [owner.id]
    };
  }
  const adminTypes = owner.role === "super_admin" ? ["admin", "super_admin"] : ["admin"];
  const superAdminBroadcast = owner.role === "super_admin" ? ` OR (recipient_type = 'super_admin' AND recipient_id = '')` : "";
  return {
    where: `(((recipient_type = ANY(${p(1)}) AND recipient_id = ${p(2)}) OR recipient_type = 'all_admins'${superAdminBroadcast}))`,
    params: [adminTypes, owner.id]
  };
}

async function notifyAllAdmins(input) {
  return createNotification({ ...input, recipientType: "all_admins", recipientId: "" });
}

async function notifyAllSellers(input) {
  return createNotification({ ...input, recipientType: "all_sellers", recipientId: "" });
}

async function listNotifications(owner, options = {}) {
  const page = Math.max(Number(options.page) || 1, 1);
  const limit = Math.min(Math.max(Number(options.limit) || 12, 1), 50);
  const offset = (page - 1) * limit;
  const status = String(options.status || "all");
  const search = `%${String(options.search || "").trim()}%`;
  const category = String(options.category || "").trim();
  const ownerFilter = ownerClauses(owner);
  const searchParam = ownerFilter.params.length + 1;
  const categoryParam = ownerFilter.params.length + 2;
  const limitParam = ownerFilter.params.length + 3;
  const offsetParam = ownerFilter.params.length + 4;
  const params = [...ownerFilter.params, search, category, limit, offset];
  const statusSql = status === "unread" ? "AND is_read = FALSE" : status === "read" ? "AND is_read = TRUE" : "";
  const baseWhere = `${ownerFilter.where}
    AND (expires_at IS NULL OR expires_at > NOW())
    ${statusSql}
    AND ($${searchParam} = '%%' OR title ILIKE $${searchParam} OR message ILIKE $${searchParam})
    AND ($${categoryParam} = '' OR notification_type = $${categoryParam} OR priority = $${categoryParam})`;
  const [items, count] = await Promise.all([
    query(
      `SELECT * FROM notifications
       WHERE ${baseWhere}
       ORDER BY is_read ASC, created_at DESC
       LIMIT $${limitParam} OFFSET $${offsetParam}`,
      params
    ),
    query(`SELECT COUNT(*)::int AS total FROM notifications WHERE ${baseWhere}`, params.slice(0, ownerFilter.params.length + 2))
  ]);
  return {
    items: items.rows,
    page,
    limit,
    total: count.rows[0].total,
    totalPages: Math.max(Math.ceil(count.rows[0].total / limit), 1)
  };
}

async function unreadCount(owner) {
  const ownerFilter = ownerClauses(owner);
  const { rows } = await query(
    `SELECT COUNT(*)::int AS count
     FROM notifications
     WHERE ${ownerFilter.where}
       AND is_read = FALSE
       AND (expires_at IS NULL OR expires_at > NOW())`,
    ownerFilter.params
  );
  return rows[0].count;
}

async function markRead(owner, id) {
  const ownerFilter = ownerClauses(owner, 1);
  const { rows } = await query(
    `UPDATE notifications SET is_read = TRUE, read_at = COALESCE(read_at, NOW())
     WHERE id = $1 AND ${ownerFilter.where}
     RETURNING *`,
    [id, ...ownerFilter.params]
  );
  return rows[0];
}

async function markAllRead(owner) {
  const ownerFilter = ownerClauses(owner);
  const { rowCount } = await query(
    `UPDATE notifications SET is_read = TRUE, read_at = COALESCE(read_at, NOW())
     WHERE ${ownerFilter.where} AND is_read = FALSE`,
    ownerFilter.params
  );
  return { updated: rowCount };
}

async function deleteNotification(owner, id) {
  const ownerFilter = ownerClauses(owner, 1);
  const { rowCount } = await query(
    `DELETE FROM notifications
     WHERE id = $1 AND ${ownerFilter.where}`,
    [id, ...ownerFilter.params]
  );
  return rowCount > 0;
}

async function deleteRead(owner) {
  const ownerFilter = ownerClauses(owner);
  const { rowCount } = await query(
    `DELETE FROM notifications WHERE ${ownerFilter.where} AND is_read = TRUE`,
    ownerFilter.params
  );
  return { deleted: rowCount };
}

async function createAnnouncement({ admin, body }) {
  const recipientType = cleanText(body.recipient_type || "all_admins", 40);
  const linkUrl = cleanUrl(body.link_url);
  if (body.link_url && !linkUrl) {
    throw Object.assign(new Error("Announcement link must be a safe http(s) URL or an internal path."), { status: 400 });
  }
  if (body.priority === "urgent" && admin.role !== "super_admin") {
    throw Object.assign(new Error("Only Super Admin can send urgent announcements."), { status: 403 });
  }
  if (!["all_admins", "all_sellers", "seller", "admin", "super_admin"].includes(recipientType)) {
    throw Object.assign(new Error("Unsupported announcement recipient."), { status: 400 });
  }
  return createNotification({
    recipientType,
    recipientId: normalizeId(body.recipient_id),
    actorType: admin.role === "super_admin" ? "super_admin" : "admin",
    actorId: admin.id,
    type: "system_announcement",
    title: body.title,
    message: body.message,
    linkUrl,
    entityType: "announcement",
    entityId: "",
    priority: body.priority || "normal",
    expiresAt: body.expires_at || null,
    metadata: { sent_by: admin.email || admin.username || admin.id }
  });
}

module.exports = {
  createNotification,
  createMany,
  notifyAllAdmins,
  notifyAllSellers,
  listNotifications,
  unreadCount,
  markRead,
  markAllRead,
  deleteNotification,
  deleteRead,
  createAnnouncement
};
