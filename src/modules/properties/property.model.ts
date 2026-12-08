import mongoose, { Schema, type InferSchemaType } from 'mongoose';

const propertySchema = new Schema(
  {
    hostId: { type: String, required: true, index: true },
    name: { type: String, required: true, trim: true },
    address: { type: String, required: true, trim: true },
    city: { type: String, required: true, trim: true, index: true },
    state: { type: String, default: '', trim: true },
    country: { type: String, default: '', trim: true },
    postalCode: { type: String, default: '', trim: true },
    latitude: { type: Number },
    longitude: { type: Number },
    location: {
      type: {
        type: String,
        enum: ['Point'],
      },
      coordinates: {
        type: [Number],
      },
    },
  },
  { timestamps: true },
);

propertySchema.index({ location: '2dsphere' });

export type PropertyDocument = InferSchemaType<typeof propertySchema> & {
  _id: mongoose.Types.ObjectId;
};

export const PropertyModel = mongoose.model('Property', propertySchema);
