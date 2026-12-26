export interface MessageAttachment {
  key: string;
  url: string;
  mimeType: string;
  size: number;
}

export interface Message {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  senderRole: 'student' | 'finder' | 'admin';
  content: string;
  clientMessageId?: string | null;
  attachment?: MessageAttachment | null;
  createdAt: string;
  isSender?: boolean;
  isRead: boolean;
  isReadByRecipient?: boolean;
  deliveryStatus?: 'sending' | 'sent' | 'failed';
  errorMessage?: string;
}

export interface Conversation {
  id: string;
  collegeId?: string | null;
  reportId?: string | null;
  claimId?: string | null;
  itemTitle: string;
  itemReference: string;
  itemStatus?: string | null;
  itemCategory?: string | null;
  itemImageUrl?: string | null;
  claimStatus?: string | null;
  participants: {
    id: string;
    name: string;
    role: string;
  }[];
  lastMessage?: string;
  lastMessageHasAttachment?: boolean;
  lastMessageSenderId?: string | null;
  lastMessageTimestamp?: string;
  unreadCount: number;
  isBlocked?: boolean;
  blockedByMe?: boolean;
  blockedByOther?: boolean;
}
