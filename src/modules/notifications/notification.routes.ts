import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { sendSuccess } from '../../utils/apiResponse.js';
import { AppError } from '../../utils/AppError.js';
import { HTTP_STATUS } from '../../constants/index.js';
import { UserModel } from '../users/user.model.js';
import { NotificationModel } from './notification.model.js';

const notificationRouter = Router();

function mapNotification(doc: InstanceType<typeof NotificationModel>) {
  return {
    id: String(doc._id),
    type: doc.type,
    title: doc.title,
    body: doc.body,
    data: (doc.data as Record<string, unknown>) ?? {},
    read: Boolean(doc.read),
    createdAt:
      (doc as { createdAt?: Date }).createdAt?.toISOString?.() ??
      new Date().toISOString(),
  };
}

notificationRouter.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const items = await NotificationModel.find({ userId: req.auth!.sub })
      .sort({ createdAt: -1 })
      .limit(50);
    const unreadCount = await NotificationModel.countDocuments({
      userId: req.auth!.sub,
      read: false,
    });
    return sendSuccess(
      res,
      {
        notifications: items.map(mapNotification),
        unreadCount,
      },
      'Notifications fetched',
    );
  }),
);

notificationRouter.patch(
  '/read-all',
  requireAuth,
  asyncHandler(async (req, res) => {
    await NotificationModel.updateMany(
      { userId: req.auth!.sub, read: false },
      { $set: { read: true } },
    );
    return sendSuccess(res, { ok: true }, 'All notifications marked read');
  }),
);

notificationRouter.patch(
  '/:id/read',
  requireAuth,
  asyncHandler(async (req, res) => {
    const item = await NotificationModel.findById(req.params.id);
    if (!item || item.userId !== req.auth!.sub) {
      throw new AppError('Notification not found', HTTP_STATUS.NOT_FOUND);
    }
    item.read = true;
    await item.save();
    return sendSuccess(
      res,
      { notification: mapNotification(item) },
      'Notification marked read',
    );
  }),
);

notificationRouter.post(
  '/push-token',
  requireAuth,
  asyncHandler(async (req, res) => {
    const schema = z.object({
      token: z.string().min(10),
    });
    const { token } = schema.parse(req.body);
    const user = await UserModel.findById(req.auth!.sub);
    if (!user) throw new AppError('User not found', HTTP_STATUS.NOT_FOUND);

    const tokens = new Set(
      ((user as { expoPushTokens?: string[] }).expoPushTokens ?? []).filter(
        Boolean,
      ),
    );
    tokens.add(token);
    (user as { expoPushTokens?: string[] }).expoPushTokens = [...tokens].slice(
      -8,
    );
    await user.save();

    return sendSuccess(res, { registered: true }, 'Push token registered');
  }),
);

notificationRouter.delete(
  '/push-token',
  requireAuth,
  asyncHandler(async (req, res) => {
    const schema = z.object({
      token: z.string().min(10),
    });
    const { token } = schema.parse(req.body);
    const user = await UserModel.findById(req.auth!.sub);
    if (!user) throw new AppError('User not found', HTTP_STATUS.NOT_FOUND);

    const tokens = (
      (user as { expoPushTokens?: string[] }).expoPushTokens ?? []
    ).filter((t) => t !== token);
    (user as { expoPushTokens?: string[] }).expoPushTokens = tokens;
    await user.save();

    return sendSuccess(res, { registered: false }, 'Push token removed');
  }),
);

notificationRouter.get(
  '/prefs',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = await UserModel.findById(req.auth!.sub);
    if (!user) throw new AppError('User not found', HTTP_STATUS.NOT_FOUND);
    const prefs = (user as {
      notificationPrefs?: { messages?: boolean; bookings?: boolean };
    }).notificationPrefs ?? { messages: true, bookings: true };
    return sendSuccess(
      res,
      {
        prefs: {
          messages: prefs.messages !== false,
          bookings: prefs.bookings !== false,
        },
      },
      'Notification prefs fetched',
    );
  }),
);

notificationRouter.patch(
  '/prefs',
  requireAuth,
  asyncHandler(async (req, res) => {
    const schema = z.object({
      messages: z.boolean().optional(),
      bookings: z.boolean().optional(),
    });
    const body = schema.parse(req.body);
    const user = await UserModel.findById(req.auth!.sub);
    if (!user) throw new AppError('User not found', HTTP_STATUS.NOT_FOUND);

    const current = (user as {
      notificationPrefs?: { messages?: boolean; bookings?: boolean };
    }).notificationPrefs ?? { messages: true, bookings: true };

    const next = {
      messages: body.messages ?? current.messages !== false,
      bookings: body.bookings ?? current.bookings !== false,
    };
    (user as { notificationPrefs?: typeof next }).notificationPrefs = next;
    await user.save();

    return sendSuccess(res, { prefs: next }, 'Notification prefs updated');
  }),
);

export default notificationRouter;
