const express = require('express');
const crypto = require('crypto');
const Razorpay = require('razorpay');
const User = require('../models/User');
const Order = require('../models/Order');
const Product = require('../models/Product');
const Coupon = require('../models/Coupon');
const { requireAuth } = require('../middleware/auth');
const { getCartWithTotals, getSingleItemTotals } = require('./cart');

const router = express.Router();
router.use(requireAuth);

// Wraps an async route handler so any thrown/rejected error (stale session,
// DB hiccup, etc.) becomes a clean JSON error response instead of a request
// that just hangs forever with no response sent.
function h(fn) {
  return async (req, res) => {
    try {
      await fn(req, res);
    } catch (err) {
      console.error(err);
      const status = err.status || 500;
      res.status(status).json({ error: err.message || 'Something went wrong with your order.' });
    }
  };
}

const razorpay = new Razorpay({
  key_id: process.env.RAZORPAY_KEY_ID,
  key_secret: process.env.RAZORPAY_KEY_SECRET,
});

// Re-validates a coupon server-side (never trust a discount amount sent from the client)
async function resolveCoupon(code, subtotal) {
  if (!code) return { discount: 0, couponCode: null };
  const coupon = await Coupon.findOne({ code: code.trim().toUpperCase() });
  if (!coupon || !coupon.active) return { discount: 0, couponCode: null };
  if (coupon.expiresAt && coupon.expiresAt < new Date()) return { discount: 0, couponCode: null };
  if (subtotal < coupon.minOrder) return { discount: 0, couponCode: null };

  let discount = coupon.type === 'percent' ? Math.round((subtotal * coupon.value) / 100) : coupon.value;
  if (coupon.maxDiscount) discount = Math.min(discount, coupon.maxDiscount);
  discount = Math.min(discount, subtotal);
  return { discount, couponCode: coupon.code };
}

// Decrements stock for each purchased item; throws if something has gone out of stock since checkout began
async function decrementStock(items) {
  for (const i of items) {
    const updated = await Product.findOneAndUpdate(
      { _id: i.id, stock: { $gte: i.qty } },
      { $inc: { stock: -i.qty } }
    );
    if (!updated) throw new Error(`"${i.name}" no longer has enough stock.`);
  }
}

// Resolves what's actually being purchased in this request: either the
// user's whole cart, or — when a "Buy Now" purchase was requested — just
// the single product/qty being bought, completely independent of the cart.
async function resolveCart(req) {
  const buyNow = req.body.buyNow;
  if (buyNow && buyNow.productId) {
    return { cart: await getSingleItemTotals(buyNow.productId, buyNow.qty), isBuyNow: true };
  }
  return { cart: await getCartWithTotals(req.user.id), isBuyNow: false };
}

async function persistOrder({ userId, cart, status, paymentMethod, razorpayOrderId, razorpayPaymentId, address, discount, couponCode, isBuyNow }) {
  await decrementStock(cart.items);

  const order = await Order.create({
    user: userId,
    items: cart.items.map((i) => ({ product: i.id, name: i.name, qty: i.qty, price: i.price })),
    subtotal: cart.subtotal,
    discount,
    couponCode,
    total: Math.max(0, cart.total - discount),
    status,
    trackingStatus: 'processing',
    statusHistory: [{ status: 'processing' }],
    paymentMethod,
    razorpayOrderId,
    razorpayPaymentId,
    address,
  });

  if (isBuyNow) {
    // "Buy Now" purchases only the item requested — leave the rest of the
    // user's cart untouched, and just remove this one item if it happened
    // to also be sitting in the cart.
    await User.findByIdAndUpdate(userId, { $pull: { cart: { product: cart.items[0].id } } });
  } else {
    await User.findByIdAndUpdate(userId, { $set: { cart: [] } });
  }
  return order.id;
}

// STEP 1 — create a Razorpay order for the current cart
router.post('/checkout', h(async (req, res) => {
  const { cart } = await resolveCart(req);
  if (cart.items.length === 0) {
    return res.status(400).json({ error: 'Your cart is empty.' });
  }

  const { discount, couponCode } = await resolveCoupon(req.body.couponCode, cart.subtotal);
  const payableTotal = Math.max(0, cart.total - discount);

  try {
    const rzpOrder = await razorpay.orders.create({
      amount: payableTotal * 100, // paise
      currency: 'INR',
      // Razorpay's `receipt` field has a hard 40-character limit — keep this short.
      receipt: `rcpt_${req.user.id.slice(-10)}_${Date.now().toString(36)}`,
    });

    res.json({
      razorpayOrderId: rzpOrder.id,
      amount: rzpOrder.amount,
      currency: rzpOrder.currency,
      keyId: process.env.RAZORPAY_KEY_ID,
      cart,
      discount,
      couponCode,
      payableTotal,
    });
  } catch (err) {
    console.error('Razorpay order creation failed:', err);
    res.status(500).json({
      error:
        'Could not start payment. Check that RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET are set correctly in .env.',
    });
  }
}));

// STEP 2 — verify payment signature after Razorpay checkout completes, then save the order
router.post('/verify', h(async (req, res) => {
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature, address, couponCode } = req.body;

  if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
    return res.status(400).json({ error: 'Missing payment verification fields.' });
  }
  if (!address || !address.name || !address.phone || !address.line) {
    return res.status(400).json({ error: 'Shipping address is required.' });
  }

  const expectedSignature = crypto
    .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
    .update(`${razorpay_order_id}|${razorpay_payment_id}`)
    .digest('hex');

  if (expectedSignature !== razorpay_signature) {
    return res.status(400).json({ error: 'Payment verification failed. Please contact support.' });
  }

  const { cart, isBuyNow } = await resolveCart(req);
  if (cart.items.length === 0) {
    return res.status(400).json({ error: 'Cart is empty — order may already be placed.' });
  }

  const { discount, couponCode: resolvedCode } = await resolveCoupon(couponCode, cart.subtotal);

  try {
    const orderId = await persistOrder({
      userId: req.user.id,
      cart,
      status: 'paid',
      paymentMethod: 'razorpay',
      razorpayOrderId: razorpay_order_id,
      razorpayPaymentId: razorpay_payment_id,
      address,
      discount,
      couponCode: resolvedCode,
      isBuyNow,
    });
    res.json({ success: true, orderId, total: Math.max(0, cart.total - discount) });
  } catch (err) {
    res.status(409).json({ error: err.message || 'Could not complete order.' });
  }
}));

// Cash on delivery — no payment gateway needed
router.post('/cod', h(async (req, res) => {
  const { address, couponCode } = req.body;
  if (!address || !address.name || !address.phone || !address.line) {
    return res.status(400).json({ error: 'Shipping address is required.' });
  }

  const { cart, isBuyNow } = await resolveCart(req);
  if (cart.items.length === 0) {
    return res.status(400).json({ error: 'Your cart is empty.' });
  }

  const { discount, couponCode: resolvedCode } = await resolveCoupon(couponCode, cart.subtotal);

  try {
    const orderId = await persistOrder({
      userId: req.user.id,
      cart,
      status: 'pending_cod',
      paymentMethod: 'cod',
      address,
      discount,
      couponCode: resolvedCode,
      isBuyNow,
    });
    res.json({ success: true, orderId, total: Math.max(0, cart.total - discount) });
  } catch (err) {
    res.status(409).json({ error: err.message || 'Could not complete order.' });
  }
}));

router.get('/', h(async (req, res) => {
  const orders = await Order.find({ user: req.user.id }).sort({ createdAt: -1 });
  res.json({ orders });
}));

module.exports = router;
