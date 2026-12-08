import mongoose, { Schema, type InferSchemaType } from 'mongoose';

const bookingSchema = new Schema(
  {
    spaceId: { type: String, required: true, index: true },
    bookerId: { type: String, required: true, index: true },
    bookerName: { type: String, required: true },
    bookerEmail: { type: String, required: true },
    date: { type: String, required: true },
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
    durationHours: { type: Number, required: true },
    basePrice: { type: Number, required: true },
    serviceFee: { type: Number, required: true },
    totalPrice: { type: Number, required: true },
    status: {
      type: String,
      enum: ['pending', 'confirmed', 'completed', 'cancelled', 'rejected'],
      default: 'pending',
      index: true,
    },
    notes: { type: String, default: '' },
    paymentStatus: {
      type: String,
      enum: ['unpaid', 'paid', 'refunded'],
      default: 'unpaid',
      index: true,
    },
    paymentProvider: { type: String, default: '' },
    razorpayOrderId: { type: String, default: '' },
    razorpayPaymentId: { type: String, default: '' },
    paidAt: { type: Date },
  },
  { timestamps: true },
);

export type BookingDocument = InferSchemaType<typeof bookingSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const BookingModel = mongoose.model('Booking', bookingSchema);
