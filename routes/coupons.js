const express = require('express');
const Coupon = require('../models/Coupon');
const Product = require('../models/Product');
const { requireAuth } = require('../middleware/auth');
const { getCartWithTotals } = require('./cart');

const router = express.Router();

// Resolves the subtotal coupons should be checked against: either the
// current cart, or — when a "Buy Now" single item is being purchased —
// just that item's price × qty.
async function resolveSubtotal(userId, productId, qty) {
  if (productId) {
    const product = await Product.findById(productId);
    if (!product) return 0;
    const q = Math.max(1, Math.floor(Number(qty)) || 1);
    return product.price * q;
  }
  try {
    const cart = await getCartWithTotals(userId);
    return cart.subtotal;
  } catch (e) {
    return 0;
  }
}

// GET /api/coupons — public list of currently active, non-expired coupons
// (shown to users as "Available offers" so they can pick one, like a real store)
// Pass ?productId=&qty= to check eligibility against a single "Buy Now" item
// instead of the user's whole cart.
router.get('/', requireAuth, async (req, res) => {
  const coupons = await Coupon.find({
    active: true,
    $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }],
  }).sort({ value: -1 });

  // Show each coupon against the current cart (or Buy Now item) so the UI
  // can flag which ones are actually usable right now (meets minOrder) vs locked.
  const subtotal = await resolveSubtotal(req.user.id, req.query.productId, req.query.qty);

  const list = coupons.map((c) => ({
    code: c.code,
    type: c.type,
    value: c.value,
    minOrder: c.minOrder,
    maxDiscount: c.maxDiscount,
    eligible: subtotal >= c.minOrder,
  }));

  res.json({ coupons: list });
});

// POST /api/coupons/validate  { code, buyNow?: { productId, qty } }
// Checks a coupon against the current cart, or a single "Buy Now" item if
// buyNow is provided — returns discount amount.
router.post('/validate', requireAuth, async (req, res) => {
  const code = (req.body.code || '').trim().toUpperCase();
  if (!code) return res.status(400).json({ error: 'Enter a coupon code.' });

  const coupon = await Coupon.findOne({ code });
  if (!coupon || !coupon.active) {
    return res.status(404).json({ error: 'Invalid or inactive coupon code.' });
  }
  if (coupon.expiresAt && coupon.expiresAt < new Date()) {
    return res.status(400).json({ error: 'This coupon has expired.' });
  }

  const buyNow = req.body.buyNow;
  const subtotal = await resolveSubtotal(req.user.id, buyNow && buyNow.productId, buyNow && buyNow.qty);
  if (subtotal < coupon.minOrder) {
    return res.status(400).json({ error: `This coupon needs a minimum order of ₹${coupon.minOrder}.` });
  }

  let discount = coupon.type === 'percent' ? Math.round((subtotal * coupon.value) / 100) : coupon.value;
  if (coupon.maxDiscount) discount = Math.min(discount, coupon.maxDiscount);
  discount = Math.min(discount, subtotal); // never discount more than the order is worth

  res.json({ code: coupon.code, discount, type: coupon.type, value: coupon.value });
});

module.exports = router;
