import mongoose, { Schema, type InferSchemaType } from 'mongoose';

const spaceSchema = new Schema(
  {
    hostId: { type: String, required: true, index: true },
    propertyId: { type: String, default: '' },
    name: { type: String, required: true, trim: true },
    category: {
      type: String,
      enum: ['meeting', 'office', 'event', 'coworking', 'studio', 'training'],
      required: true,
    },
    description: { type: String, default: '' },
    capacity: { type: Number, required: true, min: 1 },
    pricingType: { type: String, enum: ['hourly', 'daily'], required: true },
    price: { type: Number, required: true, min: 0 },
    minimumDurationHours: { type: Number, default: 1 },
    amenities: { type: [String], default: [] },
    photos: { type: [String], default: [] },
    rules: { type: String, default: '' },
    status: {
      type: String,
      enum: ['draft', 'published', 'inactive'],
      default: 'draft',
      index: true,
    },
    rating: { type: Number, default: 0 },
    reviewCount: { type: Number, default: 0 },
    city: { type: String, required: true, trim: true, index: true },
    address: { type: String, required: true, trim: true },
    state: { type: String, default: '' },
    country: { type: String, default: '' },
    postalCode: { type: String, default: '' },
    latitude: { type: Number },
    longitude: { type: Number },
    /** GeoJSON Point — coordinates: [lng, lat] for $near queries. */
    location: {
      type: {
        type: String,
        enum: ['Point'],
      },
      coordinates: {
        type: [Number],
      },
    },
    availableDays: { type: [Number], default: [1, 2, 3, 4, 5] },
    openTime: { type: String, default: '09:00' },
    closeTime: { type: String, default: '18:00' },
    weeklyHours: {
      type: [
        {
          day: { type: Number, min: 0, max: 6, required: true },
          open: { type: Boolean, default: true },
          openTime: { type: String, default: '09:00' },
          closeTime: { type: String, default: '18:00' },
        },
      ],
      default: undefined,
    },
    blockedDates: { type: [String], default: [] },
  },
  { timestamps: true },
);

spaceSchema.index({ location: '2dsphere' });

export type SpaceDocument = InferSchemaType<typeof spaceSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const SpaceModel = mongoose.model('Space', spaceSchema);
