const listingRepository = require("../repositories/listingRepository");
const { parsePagination, cleanSearch } = require("../validators/query");

async function getPublishedListings(query) {
  const pagination = parsePagination(query);
  return listingRepository.listPublishedListings({
    ...pagination,
    search: cleanSearch(query.search),
    category: cleanSearch(query.category)
  });
}

async function getPublishedListingBySlug(slug) {
  return listingRepository.findPublishedListingBySlug(slug);
}

module.exports = { getPublishedListings, getPublishedListingBySlug };
