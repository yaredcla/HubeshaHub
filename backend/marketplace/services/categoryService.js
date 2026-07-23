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
  const attributes = await categoryRepository.listActiveAttributes(categoryId);
  return { categoryId: category.id, attributes: Array.isArray(attributes) ? attributes : [] };
}

module.exports = { getPublicCategories, getSellerCategoryAttributes };
