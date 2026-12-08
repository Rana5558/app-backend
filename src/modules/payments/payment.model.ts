import mongoose, { Schema, type InferSchemaType } from 'mongoose';

const paymentOrderSchema = new Schema(
  {
    bookerId: { type: String, required: true, index: true },
    bookerName: { type: String, required: true },
    bookerEmail: { type: String, required: true },
    spaceId: { type: String, required: true, index: true },
    spaceName: { type: String, required: true },
    date: { type: String, required: true },
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
    notes: { type: String, default: '' },
    durationHours: { type: Number, required: true },
    basePrice: { type: Number, required: true },
    serviceFee: { type: Number, required: true },
    totalPrice: { type: Number, required: true },
    currency: { type: String, default: 'INR' },
    /** Amount charged via Razorpay, in paise. */
    amountPaise: { type: Number, required: true },
    razorpayOrderId: { type: String, required: true, unique: true, index: true },
    razorpayPaymentId: { type: String, default: '' },
    razorpaySignature: { type: String, default: '' },
    status: {
      type: String,
      enum: ['created', 'paid', 'failed'],
      default: 'created',
      index: true,
    },
    mock: { type: Boolean, default: false },
    bookingId: { type: String, default: '' },
  },
  { timestamps: true },
);

export type PaymentOrderDocument = InferSchemaType<typeof paymentOrderSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const PaymentOrderModel = mongoose.model(
  'PaymentOrder',
  paymentOrderSchema,
);
