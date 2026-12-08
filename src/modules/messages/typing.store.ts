/** Ephemeral typing state (single-process). Expires if heartbeats stop. */
const TYPING_TTL_MS = 4000;

/** conversationId → (userId → expiresAt epoch ms) */
const typingByConversation = new Map<string, Map<string, number>>();

export function setTyping(
  conversationId: string,
  userId: string,
  typing: boolean,
): void {
  let byUser = typingByConversation.get(conversationId);
  if (!typing) {
    byUser?.delete(userId);
    if (byUser && byUser.size === 0) {
      typingByConversation.delete(conversationId);
    }
    return;
  }
  if (!byUser) {
    byUser = new Map();
    typingByConversation.set(conversationId, byUser);
  }
  byUser.set(userId, Date.now() + TYPING_TTL_MS);
}

export function isPeerTyping(conversationId: string, viewerId: string): boolean {
  const byUser = typingByConversation.get(conversationId);
  if (!byUser) return false;
  const now = Date.now();
  let peerTyping = false;
  for (const [userId, expiresAt] of byUser) {
    if (expiresAt <= now) {
      byUser.delete(userId);
      continue;
    }
    if (userId !== viewerId) peerTyping = true;
  }
  if (byUser.size === 0) typingByConversation.delete(conversationId);
  return peerTyping;
}
