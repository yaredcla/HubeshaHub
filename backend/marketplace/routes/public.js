const express = require("express");
const publicController = require("../controllers/publicController");

const router = express.Router();

router.get("/categories", publicController.listCategories);
router.get("/listings", publicController.listListings);
router.get("/listings/:slug", publicController.getListing);

module.exports = router;
