import { Conversation, Message } from '@/types/message';
import { dedupedFetch, invalidateSyncTags } from '@/lib/sync/clientSync';

export interface ConversationsPageResult {
  conversations: Conversation[];
  nextCursor: string | null;
  hasMore: boolean;
  totalUnread: number;
}

export interface MessagesPageResult {
  messages: Message[];
  isBlocked: boolean;
  blockedByMe: boolean;
  blockedByOther: boolean;
  recipientLastReadAt: string | null;
  nextCursor: string | null;
  hasMore: boolean;
  total: number;
}

export function emitCountsUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('ll:counts-updated'));
  }
}

function mapRole(rawRole?: string): 'student' | 'admin' {
  return rawRole?.toLowerCase() === 'student' ? 'student' : 'admin';
}

function mapConversation(c: any): Conversation {
  return {
    id: c.id,
    collegeId: c.collegeId || null,
    reportId: c.itemId || c.item?.id || null,
    claimId: c.claimId || c.claim?.id || null,
    itemTitle: c.item?.name || c.title || 'Campus Conversation',
    itemReference: c.claim?.referenceNumber || c.item?.reportNumber || 'INQ',
    itemStatus: c.item?.status || null,
    itemCategory: c.item?.category || null,
    itemImageUrl: c.item?.imageUrl || null,
    claimStatus: c.claim?.status || null,
    participants: (c.participants || []).map((p: any) => ({
      id: p.id,
      name: p.name,
      role: p.role?.toLowerCase() || 'student',
    })),
    lastMessage: c.latestMessage?.content || '',
    lastMessageHasAttachment: Boolean(c.latestMessage?.hasAttachment),
    lastMessageSenderId: c.latestMessage?.senderId || null,
    lastMessageTimestamp: c.latestMessage?.createdAt || c.updatedAt,
    unreadCount: Number(c.unreadCount || 0),
    isBlocked: Boolean(c.isBlocked),
    blockedByMe: Boolean(c.blockedByMe),
    blockedByOther: Boolean(c.blockedByOther),
  };
}

function mapMessage(m: any): Message {
  return {
    id: m.id,
    conversationId: m.conversationId,
    senderId: m.senderId,
    senderName: m.senderName,
    senderRole: mapRole(m.senderRole),
    content: m.content ?? '',
    clientMessageId: m.clientMessageId || null,
    attachment: m.attachment
      ? {
          key: m.attachment.key,
          url: m.attachment.url,
          mimeType: m.attachment.mimeType || 'image/jpeg',
          size: Number(m.attachment.size || 0),
        }
      : null,
    createdAt: m.createdAt,
    isSender: Boolean(m.isSender),
    isRead: Boolean(m.isReadByRecipient ?? !m.isSender),
    isReadByRecipient: Boolean(m.isReadByRecipient),
    deliveryStatus: 'sent',
  };
}

/**
 * Message Service — PostgreSQL-backed cursor-paginated conversations & private attachments
 */
export const MessageService = {
  async getConversationsPage(options?: {
    cursor?: string;
    limit?: number;
    collegeId?: string;
  }): Promise<ConversationsPageResult> {
    const params = new URLSearchParams();
    if (options?.cursor) params.set('cursor', options.cursor);
    if (options?.limit) params.set('limit', String(options.limit));
    if (options?.collegeId) params.set('collegeId', options.collegeId);
    const qs = params.toString() ? `?${params.toString()}` : '';

    return dedupedFetch(
      `conversations:page:${qs}`,
      async () => {
        const res = await fetch(`/api/conversations${qs}`, { cache: 'no-store' });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || 'Could not load conversations');
        }
        const data = await res.json();
        const list = Array.isArray(data.conversations) ? data.conversations.map(mapConversation) : [];
        return {
          conversations: list,
          nextCursor: data.nextCursor || null,
          hasMore: Boolean(data.hasMore),
          totalUnread:
            typeof data.totalUnread === 'number'
              ? data.totalUnread
              : list.reduce((acc: number, item: Conversation) => acc + item.unreadCount, 0),
        };
      },
      { ttlMs: 2000, tags: ['messages'] }
    );
  },

  async getConversations(_userId?: string): Promise<Conversation[]> {
    try {
      const page = await this.getConversationsPage();
      return page.conversations;
    } catch {
      return [];
    }
  },

  async getConversationById(conversationId: string): Promise<Conversation | null> {
    try {
      const res = await fetch(`/api/conversations/${encodeURIComponent(conversationId)}`, {
        cache: 'no-store',
      });
      if (!res.ok) return null;
      const data = await res.json();
      return data.conversation ? mapConversation(data.conversation) : null;
    } catch {
      return null;
    }
  },

  async getMessagesPage(
    conversationId: string,
    options?: {
      before?: string;
      after?: string;
      limit?: number;
      markRead?: boolean;
    }
  ): Promise<MessagesPageResult> {
    const params = new URLSearchParams();
    if (options?.before) params.set('before', options.before);
    if (options?.after) params.set('after', options.after);
    if (options?.limit) params.set('limit', String(options.limit));
    if (options?.markRead === false) params.set('markRead', 'false');
    const qs = params.toString() ? `?${params.toString()}` : '';

    const res = await fetch(
      `/api/conversations/${encodeURIComponent(conversationId)}/messages${qs}`,
      { cache: 'no-store' }
    );
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || 'Unable to load message history');
    }
    const data = await res.json();
    if (options?.markRead !== false) {
      emitCountsUpdated();
    }
    return {
      messages: Array.isArray(data.messages) ? data.messages.map(mapMessage) : [],
      isBlocked: Boolean(data.isBlocked),
      blockedByMe: Boolean(data.blockedByMe),
      blockedByOther: Boolean(data.blockedByOther),
      recipientLastReadAt: data.recipientLastReadAt || null,
      nextCursor: data.nextCursor || null,
      hasMore: Boolean(data.pagination?.hasMore),
      total: Number(data.pagination?.total || 0),
    };
  },

  async getMessages(conversationId: string, cursor?: string): Promise<Message[]> {
    try {
      const page = await this.getMessagesPage(conversationId, { before: cursor });
      return page.messages;
    } catch {
      return [];
    }
  },

  async sendMessage(input: {
    conversationId: string;
    content: string;
    attachmentKey?: string | null;
    clientMessageId?: string;
    senderId?: string;
    senderName?: string;
  }): Promise<Message> {
    const res = await fetch(
      `/api/conversations/${encodeURIComponent(input.conversationId)}/messages`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: input.content,
          ...(input.attachmentKey ? { attachmentKey: input.attachmentKey } : {}),
          ...(input.clientMessageId ? { clientMessageId: input.clientMessageId } : {}),
        }),
      }
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'Unable to send message');
    }

    const d = data.data || data.message;
    invalidateSyncTags(['messages', 'notifications']);
    emitCountsUpdated();
    return mapMessage({
      ...d,
      conversationId: d.conversationId || input.conversationId,
      senderId: d.senderId || input.senderId,
      senderName: d.senderName || input.senderName || 'You',
      isSender: true,
    });
  },

  async createConversation(conv: Conversation): Promise<Conversation> {
    const otherParticipant = conv.participants[0]?.id;
    if (!otherParticipant) {
      throw new Error('Recipient is required to start a conversation.');
    }
    const res = await fetch('/api/conversations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        recipientId: otherParticipant,
        claimId: conv.claimId || undefined,
        itemId: conv.reportId || undefined,
        initialMessage: conv.lastMessage || undefined,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'Could not start conversation');
    }
    if (data.conversation?.id) {
      invalidateSyncTags(['messages']);
      emitCountsUpdated();
      return {
        ...conv,
        id: data.conversation.id,
        itemTitle: data.conversation.title || conv.itemTitle,
      };
    }
    return conv;
  },

  async markAsRead(conversationId: string): Promise<void> {
    try {
      const res = await fetch(`/api/conversations/${encodeURIComponent(conversationId)}/read`, {
        method: 'POST',
      });
      if (res.ok) {
        invalidateSyncTags(['messages']);
        emitCountsUpdated();
      }
    } catch {
      // Non-blocking
    }
  },

  async toggleBlock(
    conversationId: string,
    blocked: boolean
  ): Promise<{
    success: boolean;
    isBlocked?: boolean;
    blockedByMe?: boolean;
    blockedByOther?: boolean;
    message?: string;
    error?: string;
  }> {
    try {
      const res = await fetch(`/api/conversations/${encodeURIComponent(conversationId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isBlocked: blocked }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return {
          success: false,
          error: data.error || 'Could not update conversation block status',
        };
      }
      invalidateSyncTags(['messages']);
      return {
        success: true,
        isBlocked: Boolean(data.isBlocked),
        blockedByMe: Boolean(data.blockedByMe),
        blockedByOther: Boolean(data.blockedByOther),
        message: data.message,
      };
    } catch {
      return { success: false, error: 'Network error updating conversation status' };
    }
  },

  async reportMessage(
    messageId: string,
    reason: string
  ): Promise<{ success: boolean; error?: string }> {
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
