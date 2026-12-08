import { UserModel } from '../users/user.model.js';
import { NotificationModel } from './notification.model.js';

type PushPayload = {
  userId: string;
  title: string;
  body: string;
  type?: 'message' | 'booking' | 'system';
  data?: Record<string, string>;
  /** Which preference gate: messages | bookings | always */
  prefer?: 'messages' | 'bookings' | 'always';
};

/**
 * Creates an in-app notification and best-effort Expo push.
 * Push requires a stored Expo push token (dev build / physical device).
 */
export async function notifyUser(input: PushPayload): Promise<void> {
  const user = await UserModel.findById(input.userId);
  if (!user) return;

  const prefs = (user as { notificationPrefs?: { messages?: boolean; bookings?: boolean } })
    .notificationPrefs ?? { messages: true, bookings: true };
  const prefer = input.prefer ?? 'always';
  if (prefer === 'messages' && prefs.messages === false) return;
  if (prefer === 'bookings' && prefs.bookings === false) return;

  await NotificationModel.create({
    userId: input.userId,
    type: input.type ?? 'system',
    title: input.title,
    body: input.body,
    data: input.data ?? {},
    read: false,
  });

  const tokens = ((user as { expoPushTokens?: string[] }).expoPushTokens ?? []).filter(
    (t) => typeof t === 'string' && t.startsWith('ExponentPushToken'),
  );
  if (tokens.length === 0) return;

  const messages = tokens.map((to) => ({
    to,
    sound: 'default' as const,
    title: input.title,
    body: input.body,
    data: input.data ?? {},
  }));

  try {
    await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Accept-Encoding': 'gzip, deflate',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(messages),
    });
  } catch (error) {
    console.warn('[push] Expo push send failed:', error);
  }
}
