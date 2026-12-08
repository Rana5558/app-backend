import mongoose, { Schema, type InferSchemaType } from 'mongoose';

const reviewSchema = new Schema(
  {
    spaceId: { type: String, required: true, index: true },
    bookingId: { type: String, required: true, unique: true },
    bookerId: { type: String, required: true, index: true },
    bookerName: { type: String, required: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String, default: '', trim: true, maxlength: 1000 },
  },
  { timestamps: true },
);

export type ReviewDocument = InferSchemaType<typeof reviewSchema> & {
  _id: mongoose.Types.ObjectId;
  createdAt?: Date;
};

export const ReviewModel = mongoose.model('Review', reviewSchema);
