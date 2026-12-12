import { Conversation, Message } from '@/types/message';
import {
  getStoredConversations,
  getStoredMessages,
  saveMessage,
  createConversation,
} from '@/lib/storage/localStore';

const IS_DEMO_ALLOWED =
  process.env.NODE_ENV !== 'production' && process.env.NEXT_PUBLIC_DEMO_MODE === 'true';

/**
 * Message Service — PostgreSQL-backed cursor-paginated conversations
 */
export const MessageService = {
  async getConversations(userId: string): Promise<Conversation[]> {
    try {
      const res = await fetch('/api/conversations', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.conversations)) {
          return data.conversations.map((c: any) => ({
            id: c.id,
            reportId: c.itemId,
            claimId: c.claimId,
            itemTitle: c.item?.name || c.title || 'Campus Inquiry',
            itemReference: c.item?.reportNumber || (c.claim ? c.claim.referenceNumber : 'INQ'),
            participants: (c.participants || []).map((p: any) => ({
              id: p.id,
              name: p.name,
              role: p.role?.toLowerCase() || 'student',
            })),
            lastMessage: c.latestMessage?.content || '',
            lastMessageTimestamp: c.latestMessage?.createdAt || c.updatedAt,
            unreadCount: c.unreadCount || 0,
            isBlocked: Boolean(c.isBlocked),
          }));
        }
      }
      if (!IS_DEMO_ALLOWED) return [];
    } catch {
      if (!IS_DEMO_ALLOWED) return [];
    }

    const all = getStoredConversations();
    return all.filter((conv) => conv.participants.some((p) => p.id === userId));
  },

  async getMessages(conversationId: string, cursor?: string): Promise<Message[]> {
    try {
      const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
      const res = await fetch(
        `/api/conversations/${encodeURIComponent(conversationId)}/messages${query}`,
        { cache: 'no-store' }
      );
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.messages)) {
          return data.messages.map((m: any) => ({
            id: m.id,
            conversationId: m.conversationId,
            senderId: m.senderId,
            senderName: m.senderName,
            senderRole: m.senderRole?.toLowerCase() === 'student' ? 'student' : 'admin',
            content: m.content,
            createdAt: m.createdAt,
            isRead: Boolean(m.isRead ?? !m.isSender),
          }));
        }
      }
      if (!IS_DEMO_ALLOWED) return [];
    } catch {
      if (!IS_DEMO_ALLOWED) return [];
    }

    const all = getStoredMessages();
    return all.filter((m) => m.conversationId === conversationId);
  },

  async sendMessage(message: Message): Promise<Message> {
    try {
      const res = await fetch(
        `/api/conversations/${encodeURIComponent(message.conversationId)}/messages`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ content: message.content }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (!IS_DEMO_ALLOWED) {
          throw new Error(data.error || 'Unable to send message');
        }
      } else if (data.data || data.message) {
        const d = data.data || data.message;
        return {
          id: d.id,
          conversationId: d.conversationId || message.conversationId,
          senderId: d.senderId || message.senderId,
          senderName: d.senderName || message.senderName,
          senderRole: d.senderRole?.toLowerCase() === 'student' ? 'student' : 'admin',
          content: d.content || message.content,
          createdAt: d.createdAt || new Date().toISOString(),
          isRead: false,
        };
      }
    } catch (e: unknown) {
      if (!IS_DEMO_ALLOWED) throw e;
    }

    saveMessage(message);
    return message;
  },

  async createConversation(conv: Conversation): Promise<Conversation> {
    try {
      const otherParticipant = conv.participants[0]?.id;
      if (otherParticipant) {
        const res = await fetch('/api/conversations', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            recipientId: otherParticipant,
            claimId: conv.claimId,
            itemId: conv.reportId,
            initialMessage: conv.lastMessage,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok && !IS_DEMO_ALLOWED) {
          throw new Error(data.error || 'Could not start conversation');
        }
        if (data.conversation) {
          conv.id = data.conversation.id;
          return conv;
        }
      }
    } catch (e: unknown) {
      if (!IS_DEMO_ALLOWED) throw e;
    }

    if (IS_DEMO_ALLOWED) {
      createConversation(conv);
    }
    return conv;
  },

  async markAsRead(conversationId: string): Promise<void> {
    try {
      await fetch(`/api/conversations/${encodeURIComponent(conversationId)}/read`, {
        method: 'POST',
      });
    } catch {
      // Non-blocking
    }
  },

  async toggleBlock(conversationId: string, blocked: boolean): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/conversations/${encodeURIComponent(conversationId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isBlocked: blocked }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { success: false, error: data.error || 'Could not update conversation block status' };
      }
      return { success: true };
    } catch {
      return { success: false, error: 'Network error updating conversation status' };
    }
  },

  async reportMessage(messageId: string, reason: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/messages/${encodeURIComponent(messageId)}/report`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { success: false, error: data.error || 'Could not report message' };
      }
      return { success: true };
    } catch {
      return { success: false, error: 'Network error reporting message' };
    }
  },
};
