import mongoose, { Schema, type InferSchemaType } from 'mongoose';

const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    phone: { type: String, default: '', trim: true },
    passwordHash: { type: String, required: true },
    /** Currently active account mode (drives JWT + navigation). */
    role: { type: String, enum: ['booker', 'host'], required: true },
    /** Roles this user is authorized to activate. */
    roles: {
      type: [{ type: String, enum: ['booker', 'host'] }],
      default: undefined,
    },
    businessName: { type: String, default: '', trim: true },
    avatarUrl: { type: String, default: '' },
    favoriteSpaceIds: { type: [String], default: [] },
    expoPushTokens: { type: [String], default: [] },
    notificationPrefs: {
      messages: { type: Boolean, default: true },
      bookings: { type: Boolean, default: true },
    },
  },
  { timestamps: true },
);

export type UserDocument = InferSchemaType<typeof userSchema> &
  mongoose.Document & {
    _id: mongoose.Types.ObjectId;
  };

export const UserModel = mongoose.model<UserDocument>('User', userSchema);
