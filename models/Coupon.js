const mongoose = require('mongoose');

const couponSchema = new mongoose.Schema({
  code: { type: String, required: true, unique: true, uppercase: true, trim: true },
  type: { type: String, enum: ['percent', 'flat'], required: true },
  value: { type: Number, required: true }, // percent (e.g. 10 = 10%) or flat rupee amount
  minOrder: { type: Number, default: 0 },
  maxDiscount: { type: Number, default: null }, // caps percent discounts, null = no cap
  expiresAt: { type: Date, default: null }, // null = never expires
  active: { type: Boolean, default: true },
  createdAt: { type: Date, default: Date.now },
});

couponSchema.set('toJSON', {
  virtuals: true,
  transform: (doc, ret) => {
    ret.id = ret._id.toString();
    delete ret._id;
    delete ret.__v;
  },
});

module.exports = mongoose.model('Coupon', couponSchema);
