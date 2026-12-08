import mongoose, { Schema, type InferSchemaType } from 'mongoose';

const conversationSchema = new Schema(
  {
    participantIds: {
      type: [String],
      required: true,
      index: true,
      validate: {
        validator: (v: string[]) => Array.isArray(v) && v.length === 2,
        message: 'Conversation requires exactly 2 participants',
      },
    },
    bookingId: { type: String, default: '', index: true },
    spaceId: { type: String, default: '', index: true },
    spaceName: { type: String, default: '' },
    lastMessage: { type: String, default: '' },
    lastMessageAt: { type: Date },
    lastSenderId: { type: String, default: '' },
    /** Unread counts keyed by user id. */
    unread: {
      type: Map,
      of: Number,
      default: {},
    },
  },
  { timestamps: true },
);

conversationSchema.index({ participantIds: 1, bookingId: 1 });

export type ConversationDocument = InferSchemaType<typeof conversationSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const ConversationModel = mongoose.model(
  'Conversation',
  conversationSchema,
);
