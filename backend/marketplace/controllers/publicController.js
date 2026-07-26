const categoryService = require("../services/categoryService");
const listingService = require("../services/listingService");
const aiProductSearchService = require("../services/aiProductSearchService");
const buyerAiAssistantService = require("../services/buyerAiAssistantService");

async function listCategories(req, res, next) {
  try {
    res.json(await categoryService.getPublicCategories());
  } catch (error) {
    next(error);
  }
}

async function listListings(req, res, next) {
  try {
    res.json(await listingService.getPublishedListings(req.query));
  } catch (error) {
    next(error);
  }
}

async function getListing(req, res, next) {
  try {
    const listing = await listingService.getPublishedListingBySlug(req.params.slug);
    if (!listing) return res.status(404).json({ message: "Marketplace listing not found." });
    return res.json(listing);
  } catch (error) {
    next(error);
  }
}

async function aiSearchStatus(req, res, next) {
  try {
    res.json(await aiProductSearchService.status());
  } catch (error) {
    next(error);
  }
}

async function aiSearch(req, res, next) {
  try {
    res.json(await aiProductSearchService.search(req.body));
  } catch (error) {
    next(error);
  }
}

async function buyerAiAssistantStatus(req, res, next) {
  try {
    res.json(await buyerAiAssistantService.status());
  } catch (error) {
    next(error);
  }
}

async function buyerAiAssistant(req, res, next) {
  try {
    res.json(await buyerAiAssistantService.chat(req.body));
  } catch (error) {
    next(error);
  }
}

module.exports = { listCategories, listListings, getListing, aiSearchStatus, aiSearch, buyerAiAssistantStatus, buyerAiAssistant };
