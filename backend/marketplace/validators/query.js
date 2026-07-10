function parsePagination(query) {
  const page = Math.max(Number(query.page) || 1, 1);
  const limit = Math.min(Math.max(Number(query.limit) || 12, 1), 48);
  return { page, limit, offset: (page - 1) * limit };
}

function cleanSearch(value) {
  return String(value || "").trim();
}

module.exports = { parsePagination, cleanSearch };
