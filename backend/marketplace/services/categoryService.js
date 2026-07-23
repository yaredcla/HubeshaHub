const categoryRepository = require("../repositories/categoryRepository");

async function getPublicCategories() {
  return categoryRepository.listPublicMarketplaceCategories();
}

async function getSellerCategoryAttributes(categoryId) {
  const category = await categoryRepository.findEnabledMarketplaceCategory(categoryId);
  if (!category) {
    const error = new Error("Category is not available.");
    error.status = 404;
    throw error;
  }
  return categoryRepository.listActiveAttributes(categoryId);
}

module.exports = { getPublicCategories, getSellerCategoryAttributes };
