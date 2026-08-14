const mongoose = require('mongoose');

const orderItemSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product' },
    name: String,
    qty: Number,
    price: Number,
  },
  { _id: false }
);

const addressSchema = new mongoose.Schema(
  {
    name: String,
    phone: String,
    line: String,
    city: String,
    state: String,
    pincode: String,
  },
  { _id: false }
);

const statusEventSchema = new mongoose.Schema(
  { status: String, at: { type: Date, default: Date.now } },
  { _id: false }
);

const orderSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  items: [orderItemSchema],
  subtotal: { type: Number },
  couponCode: { type: String, default: null },
  discount: { type: Number, default: 0 },
  total: { type: Number, required: true },
  status: { type: String, default: 'pending' }, // pending | paid | pending_cod | failed
  // fulfilment / shipment progress, separate from payment status
  trackingStatus: {
    type: String,
    default: 'processing',
    enum: ['processing', 'shipped', 'out_for_delivery', 'delivered', 'cancelled'],
  },
  statusHistory: { type: [statusEventSchema], default: () => [{ status: 'processing' }] },
  paymentMethod: { type: String, required: true }, // razorpay | cod
  razorpayOrderId: String,
  razorpayPaymentId: String,
  address: addressSchema,
  createdAt: { type: Date, default: Date.now },
});

orderSchema.set('toJSON', {
  virtuals: true,
  transform: (doc, ret) => {
    ret.id = ret._id.toString();
    delete ret._id;
    delete ret.__v;
  },
});

module.exports = mongoose.model('Order', orderSchema);
