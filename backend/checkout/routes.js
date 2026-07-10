const express = require("express");
const { submitMixedCart } = require("./checkoutService");

const router = express.Router();

router.post("/cart-requests", async (req, res, next) => {
  try {
    res.status(201).json(await submitMixedCart(req.body));
  } catch (error) {
    next(error);
  }
});

module.exports = router;
