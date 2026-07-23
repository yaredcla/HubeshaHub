const express = require("express");
const publicController = require("../controllers/publicController");
const { aiProductSearchLimiter } = require("../middleware/aiProductSearchRateLimit");

const router = express.Router();

router.get("/categories", publicController.listCategories);
router.get("/search/ai/status", publicController.aiSearchStatus);
router.post("/search/ai", aiProductSearchLimiter, publicController.aiSearch);
router.get("/listings", publicController.listListings);
router.get("/listings/:slug", publicController.getListing);

module.exports = router;
