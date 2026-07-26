const express = require("express");
const publicController = require("../controllers/publicController");
const { aiProductSearchLimiter, buyerAiAssistantLimiter } = require("../middleware/aiProductSearchRateLimit");

const router = express.Router();

router.get("/categories", publicController.listCategories);
router.get("/search/ai/status", publicController.aiSearchStatus);
router.post("/search/ai", aiProductSearchLimiter, publicController.aiSearch);
router.get("/buyer/ai-assistant/status", publicController.buyerAiAssistantStatus);
router.post("/buyer/ai-assistant", buyerAiAssistantLimiter, publicController.buyerAiAssistant);
router.get("/listings", publicController.listListings);
router.get("/listings/:slug", publicController.getListing);

module.exports = router;
