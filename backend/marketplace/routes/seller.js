const express = require("express");
const sellerController = require("../controllers/sellerController");
const paymentController = require("../controllers/paymentController");
const upload = require("../../middleware/upload");
const { requireSellerAuth, requireSellerOnboarding, requireActiveSeller, requireSameOrigin } = require("../middleware/permissions");
const { paymentInitializeLimiter, paymentVerifyLimiter } = require("../middleware/paymentRateLimit");

const router = express.Router();

router.use(requireSellerAuth);

router.get("/profile", sellerController.getProfile);
router.patch("/profile", requireSameOrigin, sellerController.updateProfile);
router.post("/profile/image", requireSameOrigin, upload.single("image"), sellerController.uploadProfileImage);
router.delete("/profile/image", requireSameOrigin, sellerController.deleteProfileImage);
router.get("/dashboard-summary", sellerController.dashboardSummary);
router.get("/notifications", sellerController.listNotifications);
router.get("/notifications/unread-count", sellerController.unreadNotificationCount);
router.patch("/notifications/read-all", requireSameOrigin, sellerController.markAllNotificationsRead);
router.delete("/notifications/read", requireSameOrigin, sellerController.deleteReadNotifications);
router.patch("/notifications/:id/read", requireSameOrigin, sellerController.markNotificationRead);
router.delete("/notifications/:id", requireSameOrigin, sellerController.deleteNotification);
router.get("/categories", requireSellerOnboarding, requireActiveSeller, sellerController.categories);
router.get("/category-requests", requireSellerOnboarding, requireActiveSeller, sellerController.listCategoryRequests);
router.post("/category-requests", requireSellerOnboarding, requireActiveSeller, requireSameOrigin, sellerController.createCategoryRequest);
router.get("/listings", requireSellerOnboarding, requireActiveSeller, sellerController.listListings);
router.post("/listings", requireSellerOnboarding, requireActiveSeller, requireSameOrigin, sellerController.createListing);
router.post("/listings/:id/images", requireSellerOnboarding, requireActiveSeller, requireSameOrigin, upload.array("images", 8), sellerController.uploadImages);
router.delete("/listings/:listingId/images/:imageId", requireSellerOnboarding, requireActiveSeller, requireSameOrigin, sellerController.deleteImage);
router.patch("/listings/:id/images/order", requireSellerOnboarding, requireActiveSeller, requireSameOrigin, sellerController.updateImageOrder);
router.post("/listings/:id/variants", requireSellerOnboarding, requireActiveSeller, requireSameOrigin, sellerController.createVariant);
router.patch("/listings/:id/variants/:variantId", requireSellerOnboarding, requireActiveSeller, requireSameOrigin, sellerController.updateVariant);
router.delete("/listings/:id/variants/:variantId", requireSellerOnboarding, requireActiveSeller, requireSameOrigin, sellerController.deleteVariant);
router.post("/listings/:id/submit-review", requireSellerOnboarding, requireActiveSeller, requireSameOrigin, sellerController.submitForReview);
router.post("/listings/:id/payments/initialize", requireSellerOnboarding, requireActiveSeller, requireSameOrigin, paymentInitializeLimiter, paymentController.initialize);
router.get("/listings/:id", requireSellerOnboarding, requireActiveSeller, sellerController.getListing);
router.patch("/listings/:id", requireSellerOnboarding, requireActiveSeller, requireSameOrigin, sellerController.updateListing);
router.delete("/listings/:id", requireSellerOnboarding, requireActiveSeller, requireSameOrigin, sellerController.deleteListing);
router.get("/fee-plans", requireSellerOnboarding, requireActiveSeller, paymentController.activeFeePlans);
router.get("/payments", paymentController.sellerPayments);
router.post("/payments/batches/initialize", requireSellerOnboarding, requireActiveSeller, requireSameOrigin, paymentInitializeLimiter, paymentController.initializeBatch);
router.get("/payments/:transactionReference/status", paymentController.status);
router.post("/payments/:transactionReference/verify", requireSameOrigin, paymentVerifyLimiter, paymentController.verify);
router.get("/orders", sellerController.listOrders);
router.get("/orders/:id", sellerController.getOrder);
router.patch("/orders/:id/status", requireSameOrigin, sellerController.updateOrderStatus);

module.exports = router;
