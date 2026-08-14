const mongoose = require('mongoose');

const productSchema = new mongoose.Schema({
  name: { type: String, required: true },
  category: { type: String, required: true, index: true },
  price: { type: Number, required: true },
  mrp: { type: Number, required: true },
  rating: { type: Number, default: 4.0 },
  reviews: { type: Number, default: 0 },
  stock: { type: Number, default: 0 },
  tag: { type: String, default: '' },
  image: { type: String, default: '' }, // legacy single-image field, kept for backward compat
  images: { type: [String], default: [] }, // gallery — first entry is the primary image
  description: { type: String, default: '' },
});

productSchema.index({ name: 'text', category: 'text' });

productSchema.set('toJSON', {
  virtuals: true,
  transform: (doc, ret) => {
    ret.id = ret._id.toString();
    delete ret._id;
    delete ret.__v;
    if (!ret.images || ret.images.length === 0) ret.images = ret.image ? [ret.image] : [];
  },
});

module.exports = mongoose.model('Product', productSchema);
