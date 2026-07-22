const express = require("express");
const authController = require("../controllers/authController");
const { validateGoogleAuthConfig } = require("../auth/sellerSession");
const { requireSameOrigin } = require("../middleware/permissions");

const router = express.Router();

router.get("/google", validateGoogleAuthConfig, authController.googleStart);
router.get("/google/callback", validateGoogleAuthConfig, authController.googleCallback);
router.post("/mobile/google", authController.googleMobile);
router.get("/me", authController.me);
router.get("/status", authController.status);
router.post("/logout", requireSameOrigin, authController.logout);

module.exports = router;
