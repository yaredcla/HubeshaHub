function parsePagination(query, options = {}) {
  const defaultLimit = Number(options.defaultLimit || 12);
  const maxLimit = Number(options.maxLimit || 48);
  const page = Math.max(Number(query.page) || 1, 1);
  const limit = Math.min(Math.max(Number(query.limit) || defaultLimit, 1), maxLimit);
  return { page, limit, offset: (page - 1) * limit };
}

function cleanSearch(value) {
  return String(value || "").trim();
}

module.exports = { parsePagination, cleanSearch };
