const categoryRepository = require("../repositories/categoryRepository");

async function getPublicCategories() {
  return categoryRepository.listPublicMarketplaceCategories();
}

module.exports = { getPublicCategories };
