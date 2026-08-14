const express = require('express');
const User = require('../models/User');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth);

function h(fn) {
  return async (req, res) => {
    try {
      await fn(req, res);
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Something went wrong with your wishlist.' });
    }
  };
}

router.get('/', h(async (req, res) => {
  const user = await User.findById(req.user.id).populate('wishlist');
  res.json({ items: user.wishlist.filter(Boolean) });
}));

router.post('/:productId', h(async (req, res) => {
  const user = await User.findById(req.user.id);
  if (!user.wishlist.some((id) => id.toString() === req.params.productId)) {
    user.wishlist.push(req.params.productId);
    await user.save();
  }
  const populated = await User.findById(req.user.id).populate('wishlist');
  res.json({ items: populated.wishlist.filter(Boolean) });
}));

router.delete('/:productId', h(async (req, res) => {
  const user = await User.findById(req.user.id);
  user.wishlist = user.wishlist.filter((id) => id.toString() !== req.params.productId);
  await user.save();
  const populated = await User.findById(req.user.id).populate('wishlist');
  res.json({ items: populated.wishlist.filter(Boolean) });
}));

module.exports = router;
