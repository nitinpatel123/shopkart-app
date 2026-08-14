const express = require('express');
const Product = require('../models/Product');

const router = express.Router();

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// GET /api/products?q=&category=&sort=&minPrice=&maxPrice=
router.get('/', async (req, res) => {
  try {
    const { q, category, sort, minPrice, maxPrice } = req.query;
    const filter = {};

    if (q) {
      const re = new RegExp(escapeRegex(q.trim()), 'i');
      filter.$or = [{ name: re }, { category: re }];
    }
    if (category && category !== 'all') {
      filter.category = new RegExp(`^${escapeRegex(category.trim())}$`, 'i');
    }
    if (minPrice || maxPrice) {
      filter.price = {};
      if (minPrice) filter.price.$gte = Number(minPrice);
      if (maxPrice) filter.price.$lte = Number(maxPrice);
    }

    let query = Product.find(filter);
    switch (sort) {
      case 'price-asc': query = query.sort({ price: 1 }); break;
      case 'price-desc': query = query.sort({ price: -1 }); break;
      case 'rating': query = query.sort({ rating: -1 }); break;
      default: query = query.sort({ _id: 1 });
    }

    let products = await query.exec();

    // discount is a derived value, easiest to sort in memory after fetch
    if (sort === 'discount') {
      products = products.sort((a, b) => (1 - b.price / b.mrp) - (1 - a.price / a.mrp));
    }

    res.json({ products, count: products.length });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not load products.' });
  }
});

router.get('/categories', async (req, res) => {
  try {
    const categories = await Product.distinct('category');
    res.json({ categories: categories.sort() });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not load categories.' });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const product = await Product.findById(req.params.id);
    if (!product) return res.status(404).json({ error: 'Product not found.' });

    const related = await Product.find({ category: product.category, _id: { $ne: product.id } }).limit(4);
    res.json({ product, related });
  } catch (err) {
    res.status(404).json({ error: 'Product not found.' });
  }
});

module.exports = router;
