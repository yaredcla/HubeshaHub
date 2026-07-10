const express = require("express");
const adminController = require("../controllers/adminController");
const { requireMarketplaceAdmin, requireMarketplaceSuperAdmin } = require("../middleware/permissions");
const upload = require("../../middleware/upload");

const router = express.Router();

router.use(requireMarketplaceAdmin);

router.get("/sellers", adminController.listSellers);
router.get("/sellers/:id", adminController.getSeller);
router.patch("/sellers/:id/status", adminController.updateSellerStatus);
router.delete("/sellers/:id", requireMarketplaceSuperAdmin, adminController.deleteSeller);
router.get("/listings", adminController.listListings);
router.get("/listings/:id", adminController.getListing);
router.patch("/listings/:id", requireMarketplaceSuperAdmin, adminController.updateListing);
router.patch("/listings/:id/status", adminController.updateListingStatus);
router.post("/listings/:id/images", requireMarketplaceSuperAdmin, upload.array("images", 8), adminController.uploadListingImages);
router.delete("/listings/:id/images/:imageId", requireMarketplaceSuperAdmin, adminController.deleteListingImage);
router.post("/listings/:id/variants", requireMarketplaceSuperAdmin, adminController.createListingVariant);
router.patch("/listings/:id/variants/:variantId", requireMarketplaceSuperAdmin, adminController.updateListingVariant);
router.delete("/listings/:id/variants/:variantId", requireMarketplaceSuperAdmin, adminController.deleteListingVariant);
router.delete("/listings/:id", requireMarketplaceSuperAdmin, adminController.deleteListing);
router.get("/category-requests", adminController.listCategoryRequests);
router.patch("/category-requests/:id", adminController.updateCategoryRequest);
router.delete("/category-requests/:id", requireMarketplaceSuperAdmin, adminController.deleteCategoryRequest);

router.get("/fee-plans", adminController.listFeePlans);
router.post("/fee-plans", requireMarketplaceSuperAdmin, adminController.createFeePlan);
router.patch("/fee-plans/:id", requireMarketplaceSuperAdmin, adminController.updateFeePlan);
router.delete("/fee-plans/:id", requireMarketplaceSuperAdmin, adminController.deleteFeePlan);
router.get("/payments", adminController.listPayments);
router.get("/payments/:id", adminController.getPayment);
router.post("/payments/:id/verify", adminController.verifyPayment);
router.get("/orders", adminController.listOrders);
router.get("/orders/:id", adminController.getOrder);
router.delete("/orders/:id", adminController.deleteOrder);

module.exports = router;
