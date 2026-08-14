const express = require('express');
const Product = require('../models/Product');
const Order = require('../models/Order');
const Coupon = require('../models/Coupon');
const User = require('../models/User');
const { requireAdmin } = require('../middleware/auth');

const router = express.Router();
router.use(requireAdmin);

// Wraps an async route handler so any thrown/rejected error (bad ObjectId,
// DB hiccup, etc.) becomes a clean JSON error response instead of a request
// that just hangs forever with no response sent.
function h(fn) {
  return async (req, res) => {
    try {
      await fn(req, res);
    } catch (err) {
      console.error(err);
      const status = err.status || 500;
      res.status(status).json({ error: err.message || 'Something went wrong.' });
    }
  };
}

/* ============================= PRODUCTS ============================= */
router.get('/products', h(async (req, res) => {
  const products = await Product.find().sort({ _id: -1 });
  res.json({ products });
}));

router.post('/products', h(async (req, res) => {
  const { name, category, price, mrp, stock, tag, image, images, description } = req.body;
  if (!name || !category || price == null || mrp == null) {
    return res.status(400).json({ error: 'Name, category, price and MRP are required.' });
  }
  const product = await Product.create({
    name, category, price, mrp,
    stock: stock ?? 0, tag: tag || '',
    image: image || (images && images[0]) || '',
    images: images && images.length ? images : (image ? [image] : []),
    description: description || '',
  });
  res.status(201).json({ product });
}));

router.put('/products/:id', h(async (req, res) => {
  const updates = { ...req.body };
  if (updates.images && updates.images.length && !updates.image) updates.image = updates.images[0];
  const product = await Product.findByIdAndUpdate(req.params.id, updates, { new: true, runValidators: true });
  if (!product) return res.status(404).json({ error: 'Product not found.' });
  res.json({ product });
}));

router.delete('/products/:id', h(async (req, res) => {
  await Product.findByIdAndDelete(req.params.id);
  res.json({ success: true });
}));

/* ============================= ORDERS ============================= */
router.get('/orders', h(async (req, res) => {
  const orders = await Order.find().sort({ createdAt: -1 }).limit(200).populate('user', 'name email');
  res.json({ orders });
}));

const TRACKING_STAGES = ['processing', 'shipped', 'out_for_delivery', 'delivered', 'cancelled'];

router.put('/orders/:id/status', h(async (req, res) => {
  const { trackingStatus } = req.body;
  if (!TRACKING_STAGES.includes(trackingStatus)) {
    return res.status(400).json({ error: `trackingStatus must be one of: ${TRACKING_STAGES.join(', ')}` });
  }
  const order = await Order.findById(req.params.id);
  if (!order) return res.status(404).json({ error: 'Order not found.' });

  order.trackingStatus = trackingStatus;
  order.statusHistory.push({ status: trackingStatus });
  await order.save();
  res.json({ order });
}));

/* ============================= COUPONS ============================= */
router.get('/coupons', h(async (req, res) => {
  const coupons = await Coupon.find().sort({ createdAt: -1 });
  res.json({ coupons });
}));

router.post('/coupons', h(async (req, res) => {
  try {
    const { code, type, value, minOrder, maxDiscount, expiresAt, active } = req.body;
    if (!code || !type || value == null) {
      return res.status(400).json({ error: 'Code, type and value are required.' });
    }
    const coupon = await Coupon.create({
      code: code.trim().toUpperCase(), type, value,
      minOrder: minOrder || 0, maxDiscount: maxDiscount || null,
      expiresAt: expiresAt || null, active: active !== false,
    });
    res.status(201).json({ coupon });
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ error: 'A coupon with this code already exists.' });
    throw err;
  }
}));

router.put('/coupons/:id', h(async (req, res) => {
  const coupon = await Coupon.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
  if (!coupon) return res.status(404).json({ error: 'Coupon not found.' });
  res.json({ coupon });
}));

router.delete('/coupons/:id', h(async (req, res) => {
  await Coupon.findByIdAndDelete(req.params.id);
  res.json({ success: true });
}));

/* ============================= DASHBOARD STATS ============================= */
router.get('/stats', h(async (req, res) => {
  const [productCount, orderCount, userCount, revenueAgg] = await Promise.all([
    Product.countDocuments(),
    Order.countDocuments(),
    User.countDocuments(),
    Order.aggregate([{ $match: { status: { $in: ['paid', 'pending_cod'] } } }, { $group: { _id: null, total: { $sum: '$total' } } }]),
  ]);
  res.json({
    productCount, orderCount, userCount,
    revenue: revenueAgg[0]?.total || 0,
    lowStock: await Product.countDocuments({ stock: { $lte: 5 } }),
  });
}));

module.exports = router;
