const { query } = require("../../config/db");

async function logMarketplaceAction({ actorType = "system", actorId = null, action, entityType, entityId = null, metadata = {} }) {
  await query(
    `INSERT INTO marketplace_audit_logs (actor_type, actor_id, action, entity_type, entity_id, metadata)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [actorType, actorId, action, entityType, entityId, metadata]
  );
}

module.exports = { logMarketplaceAction };
