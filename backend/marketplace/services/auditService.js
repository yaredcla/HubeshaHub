const auditRepository = require("../repositories/auditRepository");

async function recordAuditLog(event) {
  return auditRepository.logMarketplaceAction(event);
}

module.exports = { recordAuditLog };
