const listingRepository = require("../repositories/listingRepository");
const { parsePagination, cleanSearch } = require("../validators/query");

async function getPublishedListings(query) {
  const pagination = parsePagination(query, { defaultLimit: 8, maxLimit: 8 });
  return listingRepository.listPublishedListings({
    ...pagination,
    search: cleanSearch(query.search),
    category: cleanSearch(query.category)
  });
}

async function getPublishedListingBySlug(slug) {
  return listingRepository.findPublishedListingBySlug(slug);
}

async function getPublishedListingsByIds(ids) {
  return listingRepository.findPublishedListingsByIds(ids);
}

module.exports = { getPublishedListings, getPublishedListingBySlug, getPublishedListingsByIds };
