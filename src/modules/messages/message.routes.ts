import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { sendSuccess } from '../../utils/apiResponse.js';
import { AppError } from '../../utils/AppError.js';
import { HTTP_STATUS } from '../../constants/index.js';
import { BookingModel } from '../bookings/booking.model.js';
import { SpaceModel } from '../spaces/space.model.js';
import { UserModel } from '../users/user.model.js';
import { ConversationModel } from './conversation.model.js';
import { MessageModel } from './message.model.js';
import { isPeerTyping, setTyping } from './typing.store.js';
import { notifyUser } from '../notifications/push.service.js';

const messageRouter = Router();

function unreadMapToObject(
  unread: Map<string, number> | Record<string, number> | undefined,
): Record<string, number> {
  if (!unread) return {};
  if (unread instanceof Map) {
    return Object.fromEntries(unread.entries());
  }
  return { ...unread };
}

function mapConversation(
  doc: InstanceType<typeof ConversationModel>,
  viewerId: string,
  peerName: string,
  peerAvatarUrl?: string,
) {
  const unread = unreadMapToObject(
    doc.unread as Map<string, number> | Record<string, number> | undefined,
  );
  return {
    id: String(doc._id),
    participantIds: doc.participantIds,
    bookingId: doc.bookingId || undefined,
    spaceId: doc.spaceId || undefined,
    spaceName: doc.spaceName || undefined,
    lastMessage: doc.lastMessage || '',
    lastMessageAt:
      doc.lastMessageAt?.toISOString?.() ??
      (doc as { updatedAt?: Date }).updatedAt?.toISOString?.() ??
      new Date().toISOString(),
    lastSenderId: doc.lastSenderId || undefined,
    unreadCount: unread[viewerId] ?? 0,
    peerName,
    peerAvatarUrl: peerAvatarUrl || undefined,
    createdAt:
      (doc as { createdAt?: Date }).createdAt?.toISOString?.() ??
      new Date().toISOString(),
  };
}

function mapMessage(doc: InstanceType<typeof MessageModel>) {
  return {
    id: String(doc._id),
    conversationId: doc.conversationId,
    senderId: doc.senderId,
    body: doc.body,
    createdAt:
      (doc as { createdAt?: Date }).createdAt?.toISOString?.() ??
      new Date().toISOString(),
  };
}

messageRouter.get(
  '/conversations',
  requireAuth,
  asyncHandler(async (req, res) => {
    const me = req.auth!.sub;
    const conversations = await ConversationModel.find({
      participantIds: me,
    }).sort({ lastMessageAt: -1, updatedAt: -1 });

    const peerIds = [
      ...new Set(
        conversations
          .map((c) => c.participantIds.find((id) => id !== me))
          .filter((id): id is string => Boolean(id)),
      ),
    ];
    const peers = await UserModel.find({ _id: { $in: peerIds } }).select(
      'name avatarUrl',
    );
    const peerById = new Map(
      peers.map((p) => [
        String(p._id),
        { name: p.name, avatarUrl: p.avatarUrl || '' },
      ]),
    );

    return sendSuccess(
      res,
      {
        conversations: conversations.map((c) => {
          const peerId = c.participantIds.find((id) => id !== me) ?? '';
          const peer = peerById.get(peerId);
          return mapConversation(
            c,
            me,
            peer?.name ?? 'User',
            peer?.avatarUrl,
          );
        }),
      },
      'Conversations fetched',
    );
  }),
);

messageRouter.post(
  '/conversations',
  requireAuth,
  asyncHandler(async (req, res) => {
    const schema = z.object({
      bookingId: z.string().min(1),
    });
    const { bookingId } = schema.parse(req.body);
    const me = req.auth!.sub;

    const booking = await BookingModel.findById(bookingId);
    if (!booking) {
      throw new AppError('Booking not found', HTTP_STATUS.NOT_FOUND);
    }

    const space = await SpaceModel.findById(booking.spaceId);
    if (!space) {
      throw new AppError('Space not found', HTTP_STATUS.NOT_FOUND);
    }

    const hostId = space.hostId;
    const bookerId = booking.bookerId;
    if (me !== hostId && me !== bookerId) {
      throw new AppError('Forbidden', HTTP_STATUS.FORBIDDEN);
    }

    const participantIds = [bookerId, hostId].sort();
    let conversation = await ConversationModel.findOne({
      bookingId,
      participantIds: { $all: participantIds },
    });

    if (!conversation) {
      conversation = await ConversationModel.create({
        participantIds,
        bookingId,
        spaceId: String(space._id),
        spaceName: space.name,
        lastMessage: '',
        unread: {
          [bookerId]: 0,
          [hostId]: 0,
        },
      });
    }

    const peerId = participantIds.find((id) => id !== me) ?? '';
    const peer = await UserModel.findById(peerId).select('name avatarUrl');

    return sendSuccess(
      res,
      {
        conversation: mapConversation(
          conversation,
          me,
          peer?.name ?? 'User',
          peer?.avatarUrl || undefined,
        ),
      },
      'Conversation ready',
      HTTP_STATUS.CREATED,
    );
  }),
);

messageRouter.get(
  '/conversations/:id/messages',
  requireAuth,
  asyncHandler(async (req, res) => {
    const me = req.auth!.sub;
    const conversation = await ConversationModel.findById(req.params.id);
    if (!conversation || !conversation.participantIds.includes(me)) {
      throw new AppError('Conversation not found', HTTP_STATUS.NOT_FOUND);
    }

    const messages = await MessageModel.find({
      conversationId: String(conversation._id),
    })
      .sort({ createdAt: 1 })
      .limit(200);

    const conversationId = String(conversation._id);
    return sendSuccess(
      res,
      {
        messages: messages.map(mapMessage),
        peerTyping: isPeerTyping(conversationId, me),
      },
      'Messages fetched',
    );
  }),
);

messageRouter.post(
  '/conversations/:id/typing',
  requireAuth,
  asyncHandler(async (req, res) => {
    const schema = z.object({
      typing: z.boolean(),
    });
    const { typing } = schema.parse(req.body);
    const me = req.auth!.sub;
    const conversation = await ConversationModel.findById(req.params.id);
    if (!conversation || !conversation.participantIds.includes(me)) {
      throw new AppError('Conversation not found', HTTP_STATUS.NOT_FOUND);
    }

    const conversationId = String(conversation._id);
    setTyping(conversationId, me, typing);

    return sendSuccess(
      res,
      { peerTyping: isPeerTyping(conversationId, me) },
      'Typing updated',
    );
  }),
);

messageRouter.post(
  '/conversations/:id/messages',
  requireAuth,
  asyncHandler(async (req, res) => {
    const schema = z.object({
      body: z.string().trim().min(1).max(4000),
    });
    const { body } = schema.parse(req.body);
    const me = req.auth!.sub;

    const conversation = await ConversationModel.findById(req.params.id);
    if (!conversation || !conversation.participantIds.includes(me)) {
      throw new AppError('Conversation not found', HTTP_STATUS.NOT_FOUND);
    }

    setTyping(String(conversation._id), me, false);

    const message = await MessageModel.create({
      conversationId: String(conversation._id),
      senderId: me,
      body,
    });

    conversation.lastMessage = body.slice(0, 240);
    conversation.lastMessageAt = new Date();
    conversation.lastSenderId = me;

    const unread = unreadMapToObject(
      conversation.unread as Map<string, number> | Record<string, number>,
    );
    for (const pid of conversation.participantIds) {
      if (pid === me) unread[pid] = 0;
      else unread[pid] = (unread[pid] ?? 0) + 1;
    }
    conversation.unread = unread as never;
    await conversation.save();

    const peerId = conversation.participantIds.find((id) => id !== me);
    if (peerId) {
      const sender = await UserModel.findById(me).select('name');
      void notifyUser({
        userId: peerId,
        title: sender?.name ? `${sender.name} messaged you` : 'New message',
        body: body.slice(0, 120),
        type: 'message',
        prefer: 'messages',
        data: {
          type: 'message',
          conversationId: String(conversation._id),
          bookingId: conversation.bookingId || '',
        },
      });
    }

    return sendSuccess(
      res,
      { message: mapMessage(message) },
      'Message sent',
      HTTP_STATUS.CREATED,
    );
  }),
);

messageRouter.patch(
  '/conversations/:id/read',
  requireAuth,
  asyncHandler(async (req, res) => {
    const me = req.auth!.sub;
    const conversation = await ConversationModel.findById(req.params.id);
    if (!conversation || !conversation.participantIds.includes(me)) {
      throw new AppError('Conversation not found', HTTP_STATUS.NOT_FOUND);
    }

    const unread = unreadMapToObject(
      conversation.unread as Map<string, number> | Record<string, number>,
    );
    unread[me] = 0;
    conversation.unread = unread as never;
    await conversation.save();

    const peerId = conversation.participantIds.find((id) => id !== me) ?? '';
    const peer = await UserModel.findById(peerId).select('name avatarUrl');

    return sendSuccess(
      res,
      {
        conversation: mapConversation(
          conversation,
          me,
          peer?.name ?? 'User',
          peer?.avatarUrl || undefined,
        ),
      },
      'Conversation marked read',
    );
  }),
);

export default messageRouter;
