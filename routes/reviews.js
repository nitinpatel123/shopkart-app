const express = require('express');
const Review = require('../models/Review');
const Product = require('../models/Product');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

async function recalcProductRating(productId) {
  const reviews = await Review.find({ product: productId });
  const count = reviews.length;
  const avg = count === 0 ? 4.0 : reviews.reduce((sum, r) => sum + r.rating, 0) / count;
  await Product.findByIdAndUpdate(productId, { rating: Math.round(avg * 10) / 10, reviews: count });
}

// GET /api/reviews/:productId — public, list reviews for a product
router.get('/:productId', async (req, res) => {
  try {
    const reviews = await Review.find({ product: req.params.productId }).sort({ createdAt: -1 });
    res.json({ reviews });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not load reviews.' });
  }
});

// POST /api/reviews/:productId — write/update your own review
router.post('/:productId', requireAuth, async (req, res) => {
  try {
    const { rating, comment } = req.body;
    const r = Number(rating);
    if (!r || r < 1 || r > 5) return res.status(400).json({ error: 'Rating must be between 1 and 5.' });
    if (!comment || !comment.trim()) return res.status(400).json({ error: 'Please write a comment.' });

    const product = await Product.findById(req.params.productId);
    if (!product) return res.status(404).json({ error: 'Product not found.' });

    const review = await Review.findOneAndUpdate(
      { product: req.params.productId, user: req.user.id },
      { rating: r, comment: comment.trim(), userName: req.user.name, createdAt: new Date() },
      { upsert: true, new: true }
    );

    await recalcProductRating(req.params.productId);
    res.status(201).json({ review });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not save review.' });
  }
});

// DELETE /api/reviews/:productId — remove your own review
router.delete('/:productId', requireAuth, async (req, res) => {
  try {
    await Review.findOneAndDelete({ product: req.params.productId, user: req.user.id });
    await recalcProductRating(req.params.productId);
    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not delete review.' });
  }
});

module.exports = router;
