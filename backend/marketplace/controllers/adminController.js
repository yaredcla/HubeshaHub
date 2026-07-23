const adminMarketplaceService = require("../services/adminMarketplaceService");
const moderationService = require("../services/moderationService");
const categoryRequestService = require("../services/categoryRequestService");
const feePlanService = require("../services/feePlanService");
const paymentService = require("../services/paymentService");
const marketplaceOrderService = require("../services/marketplaceOrderService");

function notEnabled(req, res) {
  res.status(501).json({
    message: "This marketplace admin action is prepared but not enabled in Phase 1."
  });
}

async function listSellers(req, res, next) {
  try {
    res.json(await adminMarketplaceService.getSellersForAdmin(req.query));
  } catch (error) {
    next(error);
  }
}

async function getSeller(req, res, next) {
  try {
    const seller = await adminMarketplaceService.getSellerForAdmin(req.params.id);
    if (!seller) return res.status(404).json({ message: "Seller not found." });
    return res.json(seller);
  } catch (error) {
    next(error);
  }
}

async function updateSellerStatus(req, res, next) {
  try {
    res.json(await adminMarketplaceService.updateSellerStatusForAdmin({
      sellerId: req.params.id,
      sellerStatus: req.body.seller_status,
      adminNote: req.body.admin_note,
      admin: req.admin
    }));
  } catch (error) {
    next(error);
  }
}

async function deleteSeller(req, res, next) {
  try {
    res.json(await adminMarketplaceService.deleteSellerForSuperAdmin({ sellerId: req.params.id, admin: req.admin }));
  } catch (error) {
    next(error);
  }
}

async function listListings(req, res, next) {
  try {
    res.json(await adminMarketplaceService.getListingsForAdmin(req.query));
  } catch (error) {
    next(error);
  }
}

async function getListing(req, res, next) {
  try {
    const listing = await moderationService.getAdminListing(req.params.id);
    if (!listing) return res.status(404).json({ message: "Listing not found." });
    return res.json(listing);
  } catch (error) {
    next(error);
  }
}

async function updateListingStatus(req, res, next) {
  try {
    res.json(await moderationService.moderateListing({
      id: req.params.id,
      nextStatus: req.body.status,
      rejectionReason: req.body.rejection_reason,
      admin: req.admin
    }));
  } catch (error) {
    next(error);
  }
}

async function updateListing(req, res, next) {
  try {
    res.json(await moderationService.updateListingAsSuperAdmin({ id: req.params.id, body: req.body, admin: req.admin }));
  } catch (error) {
    next(error);
  }
}

async function uploadListingImages(req, res, next) {
  try {
    res.status(201).json(await moderationService.uploadListingImagesAsSuperAdmin({ id: req.params.id, files: req.files || [], admin: req.admin }));
  } catch (error) {
    next(error);
  }
}

async function deleteListingImage(req, res, next) {
  try {
    await moderationService.deleteListingImageAsSuperAdmin({ listingId: req.params.id, imageId: req.params.imageId, admin: req.admin });
    res.status(204).end();
  } catch (error) {
    next(error);
  }
}

async function createListingVariant(req, res, next) {
  try {
    res.status(201).json(await moderationService.createVariantAsSuperAdmin({ listingId: req.params.id, body: req.body, admin: req.admin }));
  } catch (error) {
    next(error);
  }
}

async function updateListingVariant(req, res, next) {
  try {
    res.json(await moderationService.updateVariantAsSuperAdmin({ listingId: req.params.id, variantId: req.params.variantId, body: req.body, admin: req.admin }));
  } catch (error) {
    next(error);
  }
}

async function deleteListingVariant(req, res, next) {
  try {
    await moderationService.deleteVariantAsSuperAdmin({ listingId: req.params.id, variantId: req.params.variantId, admin: req.admin });
    res.status(204).end();
  } catch (error) {
    next(error);
  }
}

async function deleteListing(req, res, next) {
  try {
    const listing = await adminMarketplaceService.deleteListingForSuperAdmin({ listingId: req.params.id, admin: req.admin });
    return res.json(listing);
  } catch (error) {
    next(error);
  }
}

async function listCategoryRequests(req, res, next) {
  try {
    res.json(await adminMarketplaceService.getCategoryRequestsForAdmin());
  } catch (error) {
    next(error);
  }
}

async function updateCategoryRequest(req, res, next) {
  try {
    res.json(await categoryRequestService.decideRequest({
      id: req.params.id,
      status: req.body.status,
      adminNote: req.body.admin_note,
      categoryId: req.body.category_id,
      adminId: req.admin.id,
      actorType: req.admin.role === "super_admin" ? "super_admin" : "admin"
    }));
  } catch (error) {
    next(error);
  }
}

async function deleteCategoryRequest(req, res, next) {
  try {
    await categoryRequestService.deleteRequest({ id: req.params.id, admin: req.admin });
    return res.status(204).end();
  } catch (error) {
    next(error);
  }
}

async function listFeePlans(req, res, next) {
  try {
    res.json(await feePlanService.listFeePlans());
  } catch (error) {
    next(error);
  }
}

async function createFeePlan(req, res, next) {
  try { res.status(201).json(await feePlanService.createFeePlan(req.body)); } catch (error) { next(error); }
}

async function updateFeePlan(req, res, next) {
  try {
    const plan = await feePlanService.updateFeePlan(req.params.id, req.body);
    if (!plan) return res.status(404).json({ message: "Listing fee not found." });
    return res.json(plan);
  } catch (error) { next(error); }
}

async function deleteFeePlan(req, res, next) {
  try { res.json(await feePlanService.deleteFeePlan(req.params.id)); } catch (error) { next(error); }
}

async function listPayments(req, res, next) {
  try { res.json(await paymentService.listAdminPayments(req.query)); } catch (error) { next(error); }
}

async function getPayment(req, res, next) {
  try {
    const payment = await paymentService.getAdminPayment(req.params.id);
    if (!payment) return res.status(404).json({ message: "Payment not found." });
    return res.json(payment);
  } catch (error) { next(error); }
}

async function verifyPayment(req, res, next) {
  try { res.json(await paymentService.verifyAdminPayment(req.params.id)); } catch (error) { next(error); }
}

async function listOrders(req, res, next) {
  try { res.json(await marketplaceOrderService.listAdminOrders(req.query)); } catch (error) { next(error); }
}

async function getOrder(req, res, next) {
  try {
    const order = await marketplaceOrderService.getAdminOrder(req.params.id);
    if (!order) return res.status(404).json({ message: "Order not found." });
    return res.json(order);
  } catch (error) { next(error); }
}

async function deleteOrder(req, res, next) {
  try {
    const order = await marketplaceOrderService.deleteAdminOrder({ orderId: req.params.id, admin: req.admin });
    if (!order) return res.status(404).json({ message: "Order not found." });
    return res.status(204).end();
  } catch (error) { next(error); }
}

module.exports = { notEnabled, listSellers, getSeller, updateSellerStatus, deleteSeller, listListings, getListing, updateListingStatus, updateListing, uploadListingImages, deleteListingImage, createListingVariant, updateListingVariant, deleteListingVariant, deleteListing, listCategoryRequests, updateCategoryRequest, deleteCategoryRequest, listFeePlans, createFeePlan, updateFeePlan, deleteFeePlan, listPayments, getPayment, verifyPayment, listOrders, getOrder, deleteOrder };
