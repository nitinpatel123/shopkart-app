const express = require('express');
const User = require('../models/User');
const Product = require('../models/Product');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth);

// Thrown when a JWT is valid but the user it points to no longer exists
// (e.g. the database was reset/dropped after the token was issued).
class StaleSessionError extends Error {}

async function getCartWithTotals(userId) {
  const user = await User.findById(userId).populate('cart.product');
  if (!user) throw new StaleSessionError('Your session has expired. Please log out and log in again.');

  const items = user.cart
    .filter((ci) => ci.product) // guard against a product that was later deleted
    .map((ci) => ({
      id: ci.product.id,
      qty: ci.qty,
      name: ci.product.name,
      price: ci.product.price,
      mrp: ci.product.mrp,
      image: ci.product.image,
      stock: ci.product.stock,
    }));

  const subtotal = items.reduce((sum, i) => sum + i.price * i.qty, 0);
  const mrpTotal = items.reduce((sum, i) => sum + i.mrp * i.qty, 0);
  const delivery = subtotal === 0 || subtotal >= 499 ? 0 : 49;
  const savings = mrpTotal - subtotal;
  const total = subtotal + delivery;

  return { items, subtotal, mrpTotal, delivery, savings, total };
}

// Same shape as getCartWithTotals, but for exactly ONE product/qty — used by
// "Buy Now" so a single-item purchase never pulls in the rest of the cart.
async function getSingleItemTotals(productId, qty) {
  const product = await Product.findById(productId);
  if (!product) throw new Error('Product not found.');
  const q = Math.max(1, Math.floor(Number(qty)) || 1);

  const items = [{
    id: product.id, qty: q, name: product.name, price: product.price,
    mrp: product.mrp, image: product.image, stock: product.stock,
  }];
  const subtotal = product.price * q;
  const mrpTotal = product.mrp * q;
  const delivery = subtotal === 0 || subtotal >= 499 ? 0 : 49;
  const savings = mrpTotal - subtotal;
  const total = subtotal + delivery;

  return { items, subtotal, mrpTotal, delivery, savings, total };
}

// Wraps an async route handler so a StaleSessionError becomes a clean 401
// instead of an unhandled rejection that crashes the whole server.
function h(fn) {
  return async (req, res) => {
    try {
      await fn(req, res);
    } catch (err) {
      if (err instanceof StaleSessionError) {
        return res.status(401).json({ error: err.message, staleSession: true });
      }
      console.error(err);
      res.status(500).json({ error: 'Something went wrong with your cart.' });
    }
  };
}

router.get('/', h(async (req, res) => {
  res.json(await getCartWithTotals(req.user.id));
}));

router.post('/', h(async (req, res) => {
  const { productId } = req.body;
  // Always a positive integer — without this a negative qty could drive the
  // cart subtotal below zero (near-free checkout) and even inflate stock
  // back up through decrementStock's $inc during order placement.
  const qty = Math.max(1, Math.floor(Number(req.body.qty)) || 1);
  const product = await Product.findById(productId);
  if (!product) return res.status(404).json({ error: 'Product not found.' });

  const user = await User.findById(req.user.id);
  if (!user) throw new StaleSessionError('Your session has expired. Please log out and log in again.');

  const existing = user.cart.find((ci) => ci.product.toString() === productId);
  if (existing) existing.qty += qty;
  else user.cart.push({ product: productId, qty });

  await user.save();
  res.json(await getCartWithTotals(req.user.id));
}));

router.put('/:productId', h(async (req, res) => {
  const qty = Math.max(1, Math.floor(Number(req.body.qty)) || 1);
  const user = await User.findById(req.user.id);
  if (!user) throw new StaleSessionError('Your session has expired. Please log out and log in again.');

  const item = user.cart.find((ci) => ci.product.toString() === req.params.productId);
  if (item) {
    item.qty = qty;
    await user.save();
  }
  res.json(await getCartWithTotals(req.user.id));
}));

router.delete('/:productId', h(async (req, res) => {
  const user = await User.findById(req.user.id);
  if (!user) throw new StaleSessionError('Your session has expired. Please log out and log in again.');

  user.cart = user.cart.filter((ci) => ci.product.toString() !== req.params.productId);
  await user.save();
  res.json(await getCartWithTotals(req.user.id));
}));

module.exports = router;
module.exports.getCartWithTotals = getCartWithTotals;
module.exports.getSingleItemTotals = getSingleItemTotals;
