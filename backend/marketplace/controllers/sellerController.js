const sellerProfileService = require("../services/sellerProfileService");
const orderService = require("../services/orderService");
const sellerListingService = require("../services/sellerListingService");
const categoryService = require("../services/categoryService");
const categoryRequestService = require("../services/categoryRequestService");
const marketplaceOrderService = require("../services/marketplaceOrderService");
const notificationService = require("../services/notificationService");
const aiListingAssistantService = require("../services/aiListingAssistantService");

function notEnabled(req, res) {
  res.status(501).json({
    message: "This seller marketplace feature is coming in the next phase."
  });
}

async function getProfile(req, res, next) {
  try {
    res.json(await sellerProfileService.getProfile(req.seller.id));
  } catch (error) {
    next(error);
  }
}

async function updateProfile(req, res, next) {
  try {
    res.json(await sellerProfileService.updateProfile(req.seller.id, req.body));
  } catch (error) {
    next(error);
  }
}

async function uploadProfileImage(req, res, next) {
  try {
    res.json(await sellerProfileService.uploadProfileImage(req.seller.id, req.file));
  } catch (error) {
    next(error);
  }
}

async function deleteProfileImage(req, res, next) {
  try {
    res.json(await sellerProfileService.deleteProfileImage(req.seller.id));
  } catch (error) {
    next(error);
  }
}

async function dashboardSummary(req, res, next) {
  try {
    res.json(await orderService.getDashboardSummary(req.seller.id));
  } catch (error) {
    next(error);
  }
}

async function categories(req, res, next) {
  try {
    res.json(await categoryService.getPublicCategories());
  } catch (error) {
    next(error);
  }
}

async function categoryAttributes(req, res, next) {
  try {
    res.json(await categoryService.getSellerCategoryAttributes(req.params.id));
  } catch (error) {
    next(error);
  }
}

async function listListings(req, res, next) {
  try {
    res.json(await sellerListingService.listSellerListings(req.seller.id, req.query));
  } catch (error) {
    next(error);
  }
}

async function getListing(req, res, next) {
  try {
    const listing = await sellerListingService.getSellerListing(req.seller.id, req.params.id);
    if (!listing) return res.status(404).json({ message: "Listing not found." });
    return res.json(listing);
  } catch (error) {
    next(error);
  }
}

async function createListing(req, res, next) {
  try {
    res.status(201).json(await sellerListingService.createListing(req.seller.id, req.body));
  } catch (error) {
    next(error);
  }
}

async function aiStatus(req, res, next) {
  try {
    res.json(aiListingAssistantService.status());
  } catch (error) {
    next(error);
  }
}

async function generateListingWithAi(req, res, next) {
  try {
    res.json(await aiListingAssistantService.generateListingDraft(req.seller.id, req.body));
  } catch (error) {
    next(error);
  }
}

async function updateListing(req, res, next) {
  try {
    const listing = await sellerListingService.updateListing(req.seller.id, req.params.id, req.body);
    if (!listing) return res.status(404).json({ message: "Listing not found or not editable." });
    return res.json(listing);
  } catch (error) {
    next(error);
  }
}

async function deleteListing(req, res, next) {
  try {
    const listing = await sellerListingService.deleteListing(req.seller.id, req.params.id);
    if (!listing) return res.status(404).json({ message: "Listing not found or not deletable." });
    return res.status(204).end();
  } catch (error) {
    next(error);
  }
}

async function uploadImages(req, res, next) {
  try {
    const images = await sellerListingService.uploadImages(req.seller.id, req.params.id, req.files || []);
    if (!images) return res.status(404).json({ message: "Listing not found." });
    return res.status(201).json(images);
  } catch (error) {
    next(error);
  }
}

async function deleteImage(req, res, next) {
  try {
    const image = await sellerListingService.deleteImage(req.seller.id, req.params.listingId, req.params.imageId);
    if (!image) return res.status(404).json({ message: "Image not found." });
    return res.status(204).end();
  } catch (error) {
    next(error);
  }
}

async function updateImageOrder(req, res, next) {
  try {
    const listing = await sellerListingService.updateImageOrder(req.seller.id, req.params.id, req.body.image_ids);
    if (!listing) return res.status(404).json({ message: "Listing not found." });
    return res.json(listing);
  } catch (error) {
    next(error);
  }
}

async function createVariant(req, res, next) {
  try {
    const variant = await sellerListingService.createVariant(req.seller.id, req.params.id, req.body);
    if (!variant) return res.status(404).json({ message: "Listing not found." });
    return res.status(201).json(variant);
  } catch (error) {
    next(error);
  }
}

async function updateVariant(req, res, next) {
  try {
    const variant = await sellerListingService.updateVariant(req.seller.id, req.params.id, req.params.variantId, req.body);
    if (!variant) return res.status(404).json({ message: "Variant not found." });
    return res.json(variant);
  } catch (error) {
    next(error);
  }
}

async function deleteVariant(req, res, next) {
  try {
    const deleted = await sellerListingService.deleteVariant(req.seller.id, req.params.id, req.params.variantId);
    if (!deleted) return res.status(404).json({ message: "Variant not found." });
    return res.status(204).end();
  } catch (error) {
    next(error);
  }
}

async function submitForReview(req, res, next) {
  try {
    const listing = await sellerListingService.submitForReview(req.seller.id, req.params.id);
    if (!listing) return res.status(404).json({ message: "Listing not found." });
    return res.json(listing);
  } catch (error) {
    next(error);
  }
}

async function listCategoryRequests(req, res, next) {
  try {
    res.json(await categoryRequestService.listSellerRequests(req.seller.id));
  } catch (error) {
    next(error);
  }
}

async function createCategoryRequest(req, res, next) {
  try {
    res.status(201).json(await categoryRequestService.createSellerRequest(req.seller.id, req.body));
  } catch (error) {
    next(error);
  }
}

async function listOrders(req, res, next) {
  try {
    res.json(await marketplaceOrderService.listSellerOrders(req.seller.id, req.query));
  } catch (error) {
    next(error);
  }
}

async function getOrder(req, res, next) {
  try {
    const order = await marketplaceOrderService.getSellerOrder(req.seller.id, req.params.id);
    if (!order) return res.status(404).json({ message: "Order not found." });
    return res.json(order);
  } catch (error) {
    next(error);
  }
}

async function updateOrderStatus(req, res, next) {
  try {
    const order = await marketplaceOrderService.updateSellerOrderStatus({ sellerId: req.seller.id, orderId: req.params.id, nextStatus: req.body.status });
    if (!order) return res.status(404).json({ message: "Order not found." });
    return res.json(order);
  } catch (error) {
    next(error);
  }
}

function sellerNotificationOwner(req) {
  return { type: "seller", id: req.seller.id, role: "seller", email: req.seller.email };
}

async function listNotifications(req, res, next) {
  try {
    res.json(await notificationService.listNotifications(sellerNotificationOwner(req), req.query));
  } catch (error) {
    next(error);
  }
}

async function unreadNotificationCount(req, res, next) {
  try {
    res.json({ count: await notificationService.unreadCount(sellerNotificationOwner(req)) });
  } catch (error) {
    next(error);
  }
}

async function markNotificationRead(req, res, next) {
  try {
    const row = await notificationService.markRead(sellerNotificationOwner(req), req.params.id);
    if (!row) return res.status(404).json({ message: "Notification not found." });
    return res.json(row);
  } catch (error) {
    next(error);
  }
}

async function markAllNotificationsRead(req, res, next) {
  try {
    res.json(await notificationService.markAllRead(sellerNotificationOwner(req)));
  } catch (error) {
    next(error);
  }
}

async function deleteNotification(req, res, next) {
  try {
    const deleted = await notificationService.deleteNotification(sellerNotificationOwner(req), req.params.id);
    if (!deleted) return res.status(404).json({ message: "Notification not found." });
    return res.status(204).end();
  } catch (error) {
    next(error);
  }
}

async function deleteReadNotifications(req, res, next) {
  try {
    res.json(await notificationService.deleteRead(sellerNotificationOwner(req)));
  } catch (error) {
    next(error);
  }
}

module.exports = {
  notEnabled,
  getProfile,
  updateProfile,
  uploadProfileImage,
  deleteProfileImage,
  dashboardSummary,
  categories,
  categoryAttributes,
  listListings,
  getListing,
  aiStatus,
  generateListingWithAi,
  createListing,
  updateListing,
  deleteListing,
  uploadImages,
  deleteImage,
  updateImageOrder,
  createVariant,
  updateVariant,
  deleteVariant,
  submitForReview,
  listCategoryRequests,
  createCategoryRequest,
  listOrders,
  getOrder,
  updateOrderStatus,
  listNotifications,
  unreadNotificationCount,
  markNotificationRead,
  markAllNotificationsRead,
  deleteNotification,
  deleteReadNotifications
};
