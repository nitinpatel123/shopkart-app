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
      res.status(500).json({ error: 'Something went wrong with your addresses.' });
    }
  };
}

router.get('/', h(async (req, res) => {
  const user = await User.findById(req.user.id);
  res.json({ addresses: user.addresses });
}));

router.post('/', h(async (req, res) => {
  const { label, name, phone, line, city, state, pincode, isDefault } = req.body;
  if (!name || !phone || !line || !city || !state || !pincode) {
    return res.status(400).json({ error: 'All address fields are required.' });
  }
  const user = await User.findById(req.user.id);
  if (isDefault) user.addresses.forEach((a) => (a.isDefault = false));
  user.addresses.push({
    label: label || 'Home', name, phone, line, city, state, pincode,
    isDefault: isDefault || user.addresses.length === 0,
  });
  await user.save();
  res.status(201).json({ addresses: user.addresses });
}));

router.put('/:addressId', h(async (req, res) => {
  const user = await User.findById(req.user.id);
  const addr = user.addresses.id(req.params.addressId);
  if (!addr) return res.status(404).json({ error: 'Address not found.' });

  const { label, name, phone, line, city, state, pincode, isDefault } = req.body;
  Object.assign(addr, {
    label: label ?? addr.label, name: name ?? addr.name, phone: phone ?? addr.phone,
    line: line ?? addr.line, city: city ?? addr.city, state: state ?? addr.state, pincode: pincode ?? addr.pincode,
  });
  if (isDefault) {
    user.addresses.forEach((a) => (a.isDefault = false));
    addr.isDefault = true;
  }
  await user.save();
  res.json({ addresses: user.addresses });
}));

router.delete('/:addressId', h(async (req, res) => {
  const user = await User.findById(req.user.id);
  user.addresses = user.addresses.filter((a) => a._id.toString() !== req.params.addressId);
  await user.save();
  res.json({ addresses: user.addresses });
}));

module.exports = router;
