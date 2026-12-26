'use client';

import React, { Suspense, useState, useEffect, useCallback, useRef, useMemo } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { Conversation, Message, MessageAttachment } from '@/types/message';
import { MessageService } from '@/lib/services/api';
import { subscribeConversationUpdates } from '@/lib/realtime/supabaseRealtime';
import { timeAgo } from '@/lib/utils';
import { PageContainer } from '@/components/ui/PageShell';
import { Button, buttonVariants } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { SearchInput } from '@/components/ui/SearchInput';
import { Modal } from '@/components/ui/Modal';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { EmptyState } from '@/components/common/EmptyState';
import { InlineNotice } from '@/components/feedback/InlineNotice';
import {
  Send,
  ShieldCheck,
  Flag,
  UserX,
  RefreshCw,
  ArrowLeft,
  Paperclip,
  X,
  Check,
  CheckCheck,
  AlertCircle,
  RotateCcw,
  Image as ImageIcon,
  ExternalLink,
  WifiOff,
  Loader2,
  MessageSquare,
} from 'lucide-react';

const REPORT_CATEGORIES = [
  { value: 'Harassment or abusive language', label: 'Harassment or abusive language' },
  { value: 'Suspicious request or scam', label: 'Suspicious request or scam' },
  { value: 'Unsafe handover request', label: 'Unsafe handover request' },
  { value: 'Spam or unrelated messages', label: 'Spam or unrelated messages' },
  { value: 'Other campus safety concern', label: 'Other campus safety concern' },
];

function createClientMessageId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `cmsg_${crypto.randomUUID().replace(/-/g, '').slice(0, 24)}`;
  }
  return `cmsg_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function formatMessageTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatDayDivider(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfMsg = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diffDays = Math.round((startOfToday - startOfMsg) / (24 * 60 * 60 * 1000));
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  return date.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatRoleLabel(role?: string): string | null {
  const normalized = (role || '').toLowerCase();
  if (normalized === 'platform_admin') return 'Platform admin';
  if (normalized === 'college_admin') return 'Campus admin';
  if (normalized === 'college_moderator') return 'Moderator';
  if (normalized === 'campus_security') return 'Security desk';
  return null;
}

function mergeMessagesUnique(existing: Message[], incoming: Message[]): Message[] {
  const byId = new Map<string, Message>();
  const byClientId = new Map<string, string>();

  for (const msg of existing) {
    byId.set(msg.id, msg);
    if (msg.clientMessageId) byClientId.set(msg.clientMessageId, msg.id);
  }

  for (const msg of incoming) {
    // Replace any optimistic/failed placeholder matching clientMessageId
    if (msg.clientMessageId && byClientId.has(msg.clientMessageId)) {
      const oldId = byClientId.get(msg.clientMessageId)!;
      if (oldId !== msg.id) {
        byId.delete(oldId);
      }
    }
    byId.set(msg.id, msg);
    if (msg.clientMessageId) byClientId.set(msg.clientMessageId, msg.id);
  }

  return Array.from(byId.values()).sort((a, b) => {
    const diff = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    if (diff !== 0) return diff;
    return a.id.localeCompare(b.id);
  });
}

function applyRecipientReadTimestamp(messages: Message[], recipientLastReadAt: string | null): Message[] {
  if (!recipientLastReadAt) return messages;
  const readTime = new Date(recipientLastReadAt).getTime();
  if (Number.isNaN(readTime)) return messages;

  return messages.map((m) => {
    if (!m.isSender || m.deliveryStatus === 'sending' || m.deliveryStatus === 'failed') {
      return m;
    }
    const msgTime = new Date(m.createdAt).getTime();
    if (!Number.isNaN(msgTime) && msgTime <= readTime) {
      return { ...m, isReadByRecipient: true, isRead: true };
    }
    return m;
  });
}

async function uploadPrivateChatImage(
  file: File,
  collegeId?: string | null
): Promise<MessageAttachment> {
  const allowedTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
  if (!allowedTypes.has(file.type)) {
    throw new Error('Only JPG, PNG, and WebP images are supported.');
  }
  if (file.size <= 0 || file.size > 5 * 1024 * 1024) {
    throw new Error('Image must be 5 MB or smaller.');
  }

  const presignRes = await fetch('/api/uploads/presign', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      filename: file.name,
      contentType: file.type,
      fileSize: file.size,
      isPrivate: true,
      prefix: 'messages',
      ...(collegeId ? { collegeId } : {}),
    }),
  });

  if (presignRes.ok) {
    const presignData = await presignRes.json();
    const grant = presignData.grant;
    if (grant && grant.mode !== 'server_upload' && grant.uploadUrl) {
      const putRes = await fetch(grant.uploadUrl, {
        method: grant.method || 'PUT',
        headers: { 'Content-Type': file.type },
        body: file,
      });
      if (!putRes.ok) {
        throw new Error('Direct storage upload failed. Please try again.');
      }
      const confirmRes = await fetch('/api/uploads/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          objectKey: grant.objectKey,
          isPrivate: true,
          ...(collegeId ? { collegeId } : {}),
        }),
      });
      const confirmData = await confirmRes.json().catch(() => ({}));
      if (!confirmRes.ok) {
        throw new Error(confirmData.error || 'Uploaded image failed verification.');
      }
      return {
        key: grant.objectKey,
        url: `/api/uploads/private?key=${encodeURIComponent(grant.objectKey)}`,
        mimeType: file.type,
        size: confirmData.file?.fileSize || file.size,
      };
    }
  }

  // Fallback to authenticated server upload route (local staging / dev)
  const formData = new FormData();
  formData.append('file', file);
  formData.append('isPrivate', 'true');
  formData.append('prefix', 'messages');
  if (collegeId) formData.append('collegeId', collegeId);

  const uploadRes = await fetch('/api/uploads', {
    method: 'POST',
    body: formData,
  });
  const uploadData = await uploadRes.json().catch(() => ({}));
  if (!uploadRes.ok || !uploadData.key) {
    throw new Error(uploadData.error || 'Could not upload image attachment.');
  }

  return {
    key: uploadData.key,
    url: `/api/uploads/private?key=${encodeURIComponent(uploadData.key)}`,
    mimeType: uploadData.contentType || file.type,
    size: Number(uploadData.size || file.size),
  };
}

function MessagesWorkspaceInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const deepLinkConvId = searchParams.get('conversationId') || '';

  const { user, activeCollege } = useAuth();
  const { success, error, info } = useToast();

  // Conversation list state
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [convNextCursor, setConvNextCursor] = useState<string | null>(null);
  const [convHasMore, setConvHasMore] = useState(false);
  const [isLoadingConvs, setIsLoadingConvs] = useState(true);
  const [isLoadingMoreConvs, setIsLoadingMoreConvs] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [listFilter, setListFilter] = useState<'all' | 'unread'>('all');

  // Active thread state
  const [selectedConvId, setSelectedConvId] = useState<string>(deepLinkConvId);
  const [mobileThreadOpen, setMobileThreadOpen] = useState<boolean>(Boolean(deepLinkConvId));
  const [messages, setMessages] = useState<Message[]>([]);
  const [msgNextCursor, setMsgNextCursor] = useState<string | null>(null);
  const [msgHasMore, setMsgHasMore] = useState(false);
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);
  const [isLoadingOlder, setIsLoadingOlder] = useState(false);
  const [threadError, setThreadError] = useState<string | null>(null);

  // Composer state
  const [draftText, setDraftText] = useState('');
  const [pendingAttachment, setPendingAttachment] = useState<MessageAttachment | null>(null);
  const [isUploadingAttachment, setIsUploadingAttachment] = useState(false);
  const [isOnline, setIsOnline] = useState(true);

  // Dialog states
  const [blockDialogOpen, setBlockDialogOpen] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportTargetMessage, setReportTargetMessage] = useState<Message | null>(null);
  const [reportCategory, setReportCategory] = useState(REPORT_CATEGORIES[0].value);
  const [reportDetails, setReportDetails] = useState('');
  const [isSubmittingReport, setIsSubmittingReport] = useState(false);
  const [lightboxImageUrl, setLightboxImageUrl] = useState<string | null>(null);

  // Mobile keyboard & dynamic viewport refs
  const [viewportHeight, setViewportHeight] = useState<number | null>(null);
  const messageScrollRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messagesRef = useRef<Message[]>([]);
  messagesRef.current = messages;
  const selectedConvIdRef = useRef<string>(selectedConvId);
  selectedConvIdRef.current = selectedConvId;

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === selectedConvId) || null,
    [conversations, selectedConvId]
  );

  // Sync deep-link ?conversationId= whenever URL changes
  useEffect(() => {
    if (deepLinkConvId) {
      setSelectedConvId(deepLinkConvId);
      setMobileThreadOpen(true);
    }
  }, [deepLinkConvId]);

  // Coordinate mobile active chat state with MobileBottomNav so mobile keyboard never covers composer
  useEffect(() => {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;
    const isMobile = window.innerWidth < 768;
    const shouldHideBottomNav = mobileThreadOpen && Boolean(selectedConvId) && isMobile;

    if (shouldHideBottomNav) {
      document.documentElement.dataset.mobileChatOpen = 'true';
    } else {
      delete document.documentElement.dataset.mobileChatOpen;
    }
    window.dispatchEvent(new CustomEvent('ll:mobile-chat-mode'));

    const onResize = () => {
      const mobileNow = window.innerWidth < 768;
      if (mobileThreadOpen && Boolean(selectedConvId) && mobileNow) {
        document.documentElement.dataset.mobileChatOpen = 'true';
      } else {
        delete document.documentElement.dataset.mobileChatOpen;
      }
      window.dispatchEvent(new CustomEvent('ll:mobile-chat-mode'));
    };

    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      delete document.documentElement.dataset.mobileChatOpen;
      window.dispatchEvent(new CustomEvent('ll:mobile-chat-mode'));
    };
  }, [mobileThreadOpen, selectedConvId]);

  // Track visualViewport height so iOS Safari / Android Chrome virtual keyboards shrink chat smoothly
  useEffect(() => {
    if (typeof window === 'undefined' || !window.visualViewport) return;
    const vv = window.visualViewport;
    const updateViewport = () => {
      setViewportHeight(Math.round(vv.height));
    };
    updateViewport();
    vv.addEventListener('resize', updateViewport);
    return () => {
      vv.removeEventListener('resize', updateViewport);
    };
  }, []);

  // Online / offline status + automatic reconnect sync
  useEffect(() => {
    if (typeof window === 'undefined') return;
    setIsOnline(navigator.onLine);
    const handleOffline = () => setIsOnline(false);
    const handleOnline = () => setIsOnline(true);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'auto') => {
    const el = messageScrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior });
  }, []);

  const loadConversations = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!user) return;
      if (!options?.silent) setIsLoadingConvs(true);
      try {
        const page = await MessageService.getConversationsPage({ limit: 30 });
        let merged = page.conversations;

        // If URL deep-linked an older conversation beyond the first page, fetch and prepend it
        const targetId = deepLinkConvId || selectedConvIdRef.current;
        if (targetId && !merged.some((c) => c.id === targetId)) {
          const deepConv = await MessageService.getConversationById(targetId);
          if (deepConv) {
            merged = [deepConv, ...merged];
          }
        }

        setConversations(merged);
        setConvNextCursor(page.nextCursor);
        setConvHasMore(page.hasMore);

        setSelectedConvId((prev) => {
          if (deepLinkConvId && merged.some((c) => c.id === deepLinkConvId)) {
            return deepLinkConvId;
          }
          if (prev && merged.some((c) => c.id === prev)) return prev;
          // Auto-select first thread on desktop; keep inbox list visible on mobile unless deep-linked
          if (typeof window !== 'undefined' && window.innerWidth >= 768) {
            return merged[0]?.id || '';
          }
          return prev;
        });
      } catch {
        // Retain prior list on transient poll failure
      } finally {
        if (!options?.silent) setIsLoadingConvs(false);
      }
    },
    [user, deepLinkConvId]
  );

  const loadMoreConversations = async () => {
    if (!convNextCursor || isLoadingMoreConvs) return;
    setIsLoadingMoreConvs(true);
    try {
      const page = await MessageService.getConversationsPage({
        cursor: convNextCursor,
        limit: 30,
      });
      setConversations((prev) => {
        const seen = new Set(prev.map((c) => c.id));
        return [...prev, ...page.conversations.filter((c) => !seen.has(c.id))];
      });
      setConvNextCursor(page.nextCursor);
      setConvHasMore(page.hasMore);
    } catch (err: unknown) {
      error('Could not load more conversations', err instanceof Error ? err.message : 'Please try again.');
    } finally {
      setIsLoadingMoreConvs(false);
    }
  };

  const loadInitialMessages = useCallback(
    async (convId: string) => {
      if (!convId) return;
      setIsLoadingMessages(true);
      setThreadError(null);
      try {
        const markRead = typeof document === 'undefined' || document.visibilityState === 'visible';
        const page = await MessageService.getMessagesPage(convId, { limit: 50, markRead });
        const synced = applyRecipientReadTimestamp(page.messages, page.recipientLastReadAt);
        setMessages((prev) => {
          const localPendingOrFailed = prev.filter(
            (m) =>
              m.conversationId === convId &&
              (m.deliveryStatus === 'sending' || m.deliveryStatus === 'failed')
          );
          return localPendingOrFailed.length > 0
            ? mergeMessagesUnique(synced, localPendingOrFailed)
            : synced;
        });
        setMsgNextCursor(page.nextCursor);
        setMsgHasMore(page.hasMore);
        setConversations((prev) =>
          prev.map((c) =>
            c.id === convId
              ? {
                  ...c,
                  unreadCount: markRead ? 0 : c.unreadCount,
                  isBlocked: page.isBlocked,
                  blockedByMe: page.blockedByMe,
                  blockedByOther: page.blockedByOther,
                }
              : c
          )
        );
        requestAnimationFrame(() => scrollToBottom('auto'));
      } catch (err: unknown) {
        setThreadError(
          err instanceof Error ? err.message : 'Could not load this conversation.'
        );
      } finally {
        setIsLoadingMessages(false);
      }
    },
    [scrollToBottom]
  );

  const syncNewMessages = useCallback(
    async (convId: string) => {
      if (!convId) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;

      // Find the newest persisted (non-optimistic) message ID as incremental anchor
      const persisted = [...messagesRef.current]
        .reverse()
        .find((m) => m.deliveryStatus !== 'sending' && m.deliveryStatus !== 'failed');

      try {
        const page = await MessageService.getMessagesPage(convId, {
          ...(persisted ? { after: persisted.id } : { limit: 50 }),
          markRead: true,
        });

        setMessages((prev) => {
          const merged =
            page.messages.length > 0 ? mergeMessagesUnique(prev, page.messages) : prev;
          return applyRecipientReadTimestamp(merged, page.recipientLastReadAt);
        });

        setConversations((prev) =>
          prev.map((c) =>
            c.id === convId
              ? {
                  ...c,
                  unreadCount: 0,
                  isBlocked: page.isBlocked,
                  blockedByMe: page.blockedByMe,
                  blockedByOther: page.blockedByOther,
                }
              : c
          )
        );

        if (page.messages.length > 0) {
          requestAnimationFrame(() => scrollToBottom('smooth'));
        }
      } catch {
        // Non-blocking poll/reconnect sync
      }
    },
    [scrollToBottom]
  );

  const handleLoadOlderMessages = async () => {
    if (!selectedConvId || !msgNextCursor || isLoadingOlder) return;
    const container = messageScrollRef.current;
    const prevScrollHeight = container?.scrollHeight || 0;
    setIsLoadingOlder(true);
    try {
      const page = await MessageService.getMessagesPage(selectedConvId, {
        before: msgNextCursor,
        limit: 50,
        markRead: false,
      });
      setMessages((prev) =>
        applyRecipientReadTimestamp(
          mergeMessagesUnique(page.messages, prev),
          page.recipientLastReadAt
        )
      );
      setMsgNextCursor(page.nextCursor);
      setMsgHasMore(page.hasMore);

      requestAnimationFrame(() => {
        if (container) {
          container.scrollTop = container.scrollHeight - prevScrollHeight;
        }
      });
    } catch (err: unknown) {
      error('Could not load earlier messages', err instanceof Error ? err.message : 'Please try again.');
    } finally {
      setIsLoadingOlder(false);
    }
  };

  useEffect(() => {
    void loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    if (!selectedConvId) {
      setMessages([]);
      setMsgNextCursor(null);
      setMsgHasMore(false);
      return;
    }
    void loadInitialMessages(selectedConvId);
  }, [selectedConvId, loadInitialMessages]);

  // Adaptive visibility-aware polling + Supabase Realtime metadata ping + reconnect sync
  useEffect(() => {
    if (!user || !selectedConvId) return;

    const syncAll = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        void syncNewMessages(selectedConvId);
        void loadConversations({ silent: true });
      }
    };

    const interval = setInterval(syncAll, 10000);
    const unsubscribeRealtime = subscribeConversationUpdates(selectedConvId, syncAll);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        syncAll();
      }
    };
    const onOnline = () => {
      syncAll();
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('online', onOnline);

    return () => {
      clearInterval(interval);
      unsubscribeRealtime();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('online', onOnline);
    };
  }, [user, selectedConvId, syncNewMessages, loadConversations]);

  const handleSelectConversation = (convId: string) => {
    setSelectedConvId(convId);
    setMobileThreadOpen(true);
    setPendingAttachment(null);
    setDraftText('');
    router.replace(`/messages?conversationId=${encodeURIComponent(convId)}`, { scroll: false });
  };

  const handleBackToInbox = () => {
    setMobileThreadOpen(false);
    router.replace('/messages', { scroll: false });
  };

  const dispatchMessagePayload = async (params: {
    convId: string;
    content: string;
    attachment: MessageAttachment | null;
    clientMessageId: string;
    optimisticId: string;
  }) => {
    if (!user) return;
    try {
      const persisted = await MessageService.sendMessage({
        conversationId: params.convId,
        content: params.content,
        attachmentKey: params.attachment?.key || null,
        clientMessageId: params.clientMessageId,
        senderId: user.id,
        senderName: user.name,
      });

      setMessages((prev) => mergeMessagesUnique(prev, [{ ...persisted, deliveryStatus: 'sent' }]));
      setConversations((prev) =>
        prev
          .map((c) =>
            c.id === params.convId
              ? {
                  ...c,
                  lastMessage: persisted.content,
                  lastMessageHasAttachment: Boolean(persisted.attachment),
                  lastMessageSenderId: user.id,
                  lastMessageTimestamp: persisted.createdAt,
                }
              : c
          )
          .sort(
            (a, b) =>
              new Date(b.lastMessageTimestamp || 0).getTime() -
              new Date(a.lastMessageTimestamp || 0).getTime()
          )
      );
      requestAnimationFrame(() => scrollToBottom('smooth'));
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Unable to send message. Tap Retry to try again.';
      setMessages((prev) =>
        prev.map((m) =>
          m.id === params.optimisticId || m.clientMessageId === params.clientMessageId
            ? { ...m, deliveryStatus: 'failed', errorMessage: message }
            : m
        )
      );
      error('Message not delivered', message);
    }
  };

  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const content = draftText.trim();
    if (
      (!content && !pendingAttachment) ||
      !selectedConvId ||
      !user ||
      activeConversation?.isBlocked ||
      isUploadingAttachment
    ) {
      return;
    }

    const clientMessageId = createClientMessageId();
    const optimisticId = `optimistic_${clientMessageId}`;
    const attachmentSnapshot = pendingAttachment;

    const optimisticMsg: Message = {
      id: optimisticId,
      conversationId: selectedConvId,
      senderId: user.id,
      senderName: user.name,
      senderRole: user.role === 'student' ? 'student' : 'admin',
      content,
      clientMessageId,
      attachment: attachmentSnapshot,
      createdAt: new Date().toISOString(),
      isSender: true,
      isRead: false,
      isReadByRecipient: false,
      deliveryStatus: 'sending',
    };

    setMessages((prev) => [...prev, optimisticMsg]);
    setDraftText('');
    setPendingAttachment(null);
    if (composerRef.current) {
      composerRef.current.style.height = 'auto';
    }
    requestAnimationFrame(() => scrollToBottom('smooth'));

    await dispatchMessagePayload({
      convId: selectedConvId,
      content,
      attachment: attachmentSnapshot,
      clientMessageId,
      optimisticId,
    });
  };

  const handleRetryMessage = async (failedMsg: Message) => {
    if (!selectedConvId) return;
    const clientMessageId = failedMsg.clientMessageId || createClientMessageId();
    setMessages((prev) =>
      prev.map((m) =>
        m.id === failedMsg.id
          ? { ...m, clientMessageId, deliveryStatus: 'sending', errorMessage: undefined }
          : m
      )
    );
    await dispatchMessagePayload({
      convId: selectedConvId,
      content: failedMsg.content,
      attachment: failedMsg.attachment || null,
      clientMessageId,
      optimisticId: failedMsg.id,
    });
  };

  const handleDiscardFailedMessage = (failedMsgId: string) => {
    setMessages((prev) => prev.filter((m) => m.id !== failedMsgId));
  };

  const handleAttachmentSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsUploadingAttachment(true);
    try {
      const uploaded = await uploadPrivateChatImage(
        file,
        activeConversation?.collegeId || activeCollege?.id || null
      );
      setPendingAttachment(uploaded);
    } catch (err: unknown) {
      error(
        'Attachment failed',
        err instanceof Error ? err.message : 'Unable to attach private image.'
      );
    } finally {
      setIsUploadingAttachment(false);
    }
  };

  const handleToggleBlock = async () => {
    if (!activeConversation) return;
    const nextBlocked = !activeConversation.blockedByMe;
    const res = await MessageService.toggleBlock(activeConversation.id, nextBlocked);
    setBlockDialogOpen(false);
    if (!res.success) {
      error('Action failed', res.error || 'Could not update conversation block status.');
      return;
    }
    setConversations((prev) =>
      prev.map((c) =>
        c.id === activeConversation.id
          ? {
              ...c,
              isBlocked: Boolean(res.isBlocked),
              blockedByMe: Boolean(res.blockedByMe),
              blockedByOther: Boolean(res.blockedByOther),
            }
          : c
      )
    );
    info(
      nextBlocked ? 'Conversation blocked' : 'Block updated',
      res.message ||
        (nextBlocked
          ? 'No further messages can be sent in this conversation.'
          : 'Messaging has been re-enabled.')
    );
  };

  const openReportModal = (target?: Message) => {
    const chosen =
      target ||
      [...messages].reverse().find((m) => m.senderId !== user?.id && m.deliveryStatus !== 'failed') ||
      null;
    if (!chosen) {
      info('No incoming messages to report', 'Only messages from the other participant can be reported.');
      return;
    }
    setReportTargetMessage(chosen);
    setReportCategory(REPORT_CATEGORIES[0].value);
    setReportDetails('');
    setReportModalOpen(true);
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportTargetMessage) return;
    const combinedReason = reportDetails.trim()
      ? `${reportCategory}: ${reportDetails.trim()}`
      : reportCategory;
    if (combinedReason.length < 5) {
      error('Add brief details', 'Provide at least 5 characters explaining the issue.');
      return;
    }

    setIsSubmittingReport(true);
    try {
      const res = await MessageService.reportMessage(
        reportTargetMessage.id,
        combinedReason.slice(0, 500)
      );
      if (!res.success) {
        error('Report failed', res.error || 'Could not submit moderation report.');
        return;
      }
      setReportModalOpen(false);
      setReportTargetMessage(null);
      setReportDetails('');
      success('Message reported', 'Campus moderators have received your safety report.');
    } finally {
      setIsSubmittingReport(false);
    }
  };

  const filteredConversations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return conversations.filter((c) => {
      if (listFilter === 'unread' && c.unreadCount <= 0) return false;
      if (!q) return true;
      const otherNames = c.participants.map((p) => p.name.toLowerCase()).join(' ');
      return (
        c.itemTitle.toLowerCase().includes(q) ||
        c.itemReference.toLowerCase().includes(q) ||
        otherNames.includes(q) ||
        (c.lastMessage || '').toLowerCase().includes(q)
      );
    });
  }, [conversations, searchQuery, listFilter]);

  const unreadConversationsCount = useMemo(
    () => conversations.filter((c) => c.unreadCount > 0).length,
    [conversations]
  );

  const primaryOther = activeConversation?.participants[0] || null;
  const primaryOtherRoleLabel = formatRoleLabel(primaryOther?.role);

  // Mobile keyboard-safe shell height: uses live visualViewport height above keyboard when a thread is open
  const mobileThreadStyle: React.CSSProperties | undefined =
    mobileThreadOpen && viewportHeight && typeof window !== 'undefined' && window.innerWidth < 768
      ? { height: `${Math.max(320, viewportHeight - 65)}px` }
      : undefined;

  return (
    <PageContainer
      size="wide"
      className={
        mobileThreadOpen
          ? 'px-0 md:px-6 lg:px-8 py-0 md:py-6'
          : 'py-5 md:py-6 pb-24 md:pb-8'
      }
    >
      {/* Desktop / Mobile-Inbox Header */}
      <div
        className={`${
          mobileThreadOpen ? 'hidden md:flex' : 'flex'
        } flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5`}
      >
        <div>
          <h1 className="font-display text-[26px] sm:text-[30px] font-extrabold text-[var(--ll-ink)] tracking-[-0.025em]">
            Campus Inbox
          </h1>
          <p className="text-[14px] text-[var(--ll-ink-muted)] mt-0.5">
            Coordinate item checks and campus desk handovers without sharing personal phone numbers.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              void loadConversations();
              if (selectedConvId) void syncNewMessages(selectedConvId);
            }}
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            Refresh
          </Button>
          <Link href="/discover" className={buttonVariants({ variant: 'primary', size: 'sm' })}>
            Browse campus items
          </Link>
        </div>
      </div>

      {/* Main Chat Shell */}
      <div
        style={mobileThreadStyle}
        className={`flex md:grid md:grid-cols-12 overflow-hidden bg-[var(--ll-surface)] md:rounded-2xl md:border border-[var(--ll-border)] ${
          mobileThreadOpen
            ? 'h-[calc(100dvh-65px)] md:h-[min(760px,calc(100dvh-190px))]'
            : 'min-h-[540px] md:h-[min(760px,calc(100dvh-190px))] rounded-2xl border'
        }`}
      >
        {/* LEFT PANE: Conversation List */}
        <aside
          aria-label="Conversations"
          className={`${
            mobileThreadOpen ? 'hidden md:flex' : 'flex'
          } w-full md:col-span-5 lg:col-span-4 flex-col border-r border-[var(--ll-border)] bg-[var(--ll-surface)] min-h-0`}
        >
          <div className="p-3.5 border-b border-[var(--ll-border)] space-y-3 shrink-0">
            <SearchInput
              value={searchQuery}
              onChange={(value) => setSearchQuery(value)}
              onClear={() => setSearchQuery('')}
              placeholder="Search items, codes, or people"
              aria-label="Search conversations"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setListFilter('all')}
                className={`min-h-[36px] px-3.5 rounded-xl text-[13px] font-semibold transition-colors ${
                  listFilter === 'all'
                    ? 'bg-[#163D30] text-white dark:bg-[#DAF69A] dark:text-[#102F25]'
                    : 'bg-[var(--ll-surface-subtle)] text-[var(--ll-ink-muted)] hover:text-[var(--ll-ink)]'
                }`}
              >
                All ({conversations.length})
              </button>
              <button
                type="button"
                onClick={() => setListFilter('unread')}
                className={`min-h-[36px] px-3.5 rounded-xl text-[13px] font-semibold transition-colors tabular-nums ${
                  listFilter === 'unread'
                    ? 'bg-[#163D30] text-white dark:bg-[#DAF69A] dark:text-[#102F25]'
                    : 'bg-[var(--ll-surface-subtle)] text-[var(--ll-ink-muted)] hover:text-[var(--ll-ink)]'
                }`}
              >
                Unread ({unreadConversationsCount})
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-[var(--ll-border)]">
            {isLoadingConvs ? (
              <div className="p-6 space-y-3" aria-busy="true">
                {[1, 2, 3].map((n) => (
                  <div key={n} className="flex items-start gap-3 animate-pulse">
                    <div className="w-11 h-11 rounded-xl bg-[var(--ll-surface-subtle)] shrink-0" />
                    <div className="flex-1 space-y-2">
                      <div className="h-3.5 w-2/3 rounded bg-[var(--ll-surface-subtle)]" />
                      <div className="h-3 w-full rounded bg-[var(--ll-surface-subtle)]" />
                    </div>
                  </div>
                ))}
              </div>
            ) : filteredConversations.length > 0 ? (
              <>
                {filteredConversations.map((c) => {
                  const isSelected = c.id === selectedConvId;
                  const counterpart = c.participants[0];
                  const roleTag = formatRoleLabel(counterpart?.role);
                  const previewText = c.lastMessage
                    ? c.lastMessage
                    : c.lastMessageHasAttachment
                    ? 'Private photo attachment'
                    : 'Conversation opened';

                  return (
                    <button
                      type="button"
                      key={c.id}
                      onClick={() => handleSelectConversation(c.id)}
                      aria-current={isSelected ? 'true' : undefined}
                      className={`w-full p-4 text-left transition-colors flex items-start gap-3 min-h-[76px] ${
                        isSelected
                          ? 'bg-[var(--ll-info-bg)]'
                          : 'hover:bg-[var(--ll-bg)]'
                      }`}
                    >
                      {c.itemImageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={c.itemImageUrl}
                          alt={c.itemTitle}
                          loading="lazy"
                          decoding="async"
                          className="w-11 h-11 rounded-xl object-cover border border-[var(--ll-border)] shrink-0"
                        />
                      ) : (
                        <div className="w-11 h-11 rounded-xl bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)] flex items-center justify-center font-display font-bold text-[15px] text-[#163D30] dark:text-[#DAF69A] shrink-0">
                          {(counterpart?.name || c.itemTitle || 'L').charAt(0).toUpperCase()}
                        </div>
                      )}

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-display text-[14.5px] font-bold text-[var(--ll-ink)] truncate">
                            {counterpart?.name || c.itemTitle}
                          </span>
                          {c.lastMessageTimestamp && (
                            <span className="text-[12px] text-[var(--ll-ink-subtle)] shrink-0 tabular-nums">
                              {timeAgo(c.lastMessageTimestamp)}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                          <span className="text-[12.5px] font-medium text-[var(--ll-ink-muted)] truncate max-w-[170px]">
                            {c.itemTitle}
                          </span>
                          <span className="ll-mono text-[12px] text-[var(--ll-ink-subtle)]">
                            {c.itemReference}
                          </span>
                          {roleTag && (
                            <Badge variant="info" className="text-[12px]">
                              {roleTag}
                            </Badge>
                          )}
                          {c.isBlocked && (
                            <Badge variant="danger" className="text-[12px]">
                              Blocked
                            </Badge>
                          )}
                        </div>

                        <div className="flex items-center justify-between gap-2 mt-1">
                          <p
                            className={`text-[13px] truncate ${
                              c.unreadCount > 0
                                ? 'font-semibold text-[var(--ll-ink)]'
                                : 'text-[var(--ll-ink-muted)]'
                            }`}
                          >
                            {c.lastMessageSenderId === user?.id ? 'You: ' : ''}
                            {previewText}
                          </p>
                          {c.unreadCount > 0 && (
                            <span
                              className="inline-flex items-center justify-center min-w-[22px] h-[22px] px-1.5 rounded-full bg-[#163D30] text-white dark:bg-[#DAF69A] dark:text-[#102F25] text-[12px] font-bold tabular-nums shrink-0"
                              aria-label={`${c.unreadCount} unread messages`}
                            >
                              {c.unreadCount > 99 ? '99+' : c.unreadCount}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}

                {convHasMore && (
                  <div className="p-3 text-center">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => void loadMoreConversations()}
                      isLoading={isLoadingMoreConvs}
                    >
                      Load older conversations
                    </Button>
                  </div>
                )}
              </>
            ) : (
              <div className="p-6">
                <EmptyState
                  icon={MessageSquare}
                  title={listFilter === 'unread' ? 'No unread conversations' : 'No conversations yet'}
                  description={
                    listFilter === 'unread'
                      ? 'You have read all active threads.'
                      : 'Start a campus thread from an item listing or an active ownership claim.'
                  }
                />
              </div>
            )}
          </div>
        </aside>

        {/* RIGHT PANE: Active Message Thread */}
        <section
          aria-label="Conversation thread"
          className={`${
            mobileThreadOpen ? 'flex' : 'hidden md:flex'
          } w-full md:col-span-7 lg:col-span-8 flex-col bg-[var(--ll-bg)] min-h-0 min-w-0`}
        >
          {activeConversation ? (
            <>
              {/* Thread Header */}
              <div className="px-4 py-3 border-b border-[var(--ll-border)] bg-[var(--ll-surface)] flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={handleBackToInbox}
                    aria-label="Back to inbox"
                    className="md:hidden inline-flex items-center justify-center w-11 h-11 -ml-2 rounded-xl text-[var(--ll-ink)] hover:bg-[var(--ll-surface-subtle)] shrink-0"
                  >
                    <ArrowLeft className="w-5 h-5" aria-hidden="true" />
                  </button>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display text-[16px] font-bold text-[var(--ll-ink)] truncate">
                        {primaryOther?.name || activeConversation.itemTitle}
                      </h2>
                      {primaryOtherRoleLabel && (
                        <Badge variant="info">{primaryOtherRoleLabel}</Badge>
                      )}
                      <span className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--ll-success)]">
                        <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        Verified campus
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-[var(--ll-ink-muted)] mt-0.5">
                      <span className="truncate max-w-[220px] sm:max-w-xs">
                        {activeConversation.itemTitle}
                      </span>
                      {activeConversation.claimId ? (
                        <Link
                          href={`/claims/${activeConversation.claimId}`}
                          className="inline-flex items-center gap-1 ll-mono font-semibold text-[#163D30] dark:text-[#DAF69A] hover:underline"
                        >
                          {activeConversation.itemReference}
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </Link>
                      ) : activeConversation.reportId ? (
                        <Link
                          href={`/items/${activeConversation.reportId}`}
                          className="inline-flex items-center gap-1 ll-mono font-semibold text-[#163D30] dark:text-[#DAF69A] hover:underline"
                        >
                          {activeConversation.itemReference}
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </Link>
                      ) : null}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => openReportModal()}
                    className="inline-flex items-center justify-center w-11 h-11 rounded-xl text-[var(--ll-ink-muted)] hover:text-[var(--ll-danger)] hover:bg-[var(--ll-surface-subtle)] transition-colors"
                    title="Report a message"
                    aria-label="Report a message"
                  >
                    <Flag className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setBlockDialogOpen(true)}
                    className={`inline-flex items-center justify-center w-11 h-11 rounded-xl hover:bg-[var(--ll-surface-subtle)] transition-colors ${
                      activeConversation.blockedByMe
                        ? 'text-[var(--ll-danger)]'
                        : 'text-[var(--ll-ink-muted)] hover:text-[var(--ll-ink)]'
                    }`}
                    title={
                      activeConversation.blockedByMe ? 'Unblock conversation' : 'Block conversation'
                    }
                    aria-label={
                      activeConversation.blockedByMe ? 'Unblock conversation' : 'Block conversation'
                    }
                  >
                    <UserX className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Scrollable Message Stream */}
              <div
                ref={messageScrollRef}
                className="flex-1 overflow-y-auto px-4 py-4 space-y-3 min-h-0"
              >
                {/* Safety notice */}
                <div className="mx-auto max-w-lg rounded-xl border border-[var(--ll-border)] bg-[var(--ll-surface)] px-3.5 py-2 text-center text-[12.5px] text-[var(--ll-ink-muted)]">
                  Meet at a staffed campus desk for item handovers. Never share account passwords or sign-in codes in chat.
                </div>

                {msgHasMore && (
                  <div className="text-center pt-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => void handleLoadOlderMessages()}
                      isLoading={isLoadingOlder}
                    >
                      Load earlier messages
                    </Button>
                  </div>
                )}

                {threadError && (
                  <InlineNotice tone="danger" title="Could not load messages">
                    {threadError}
                  </InlineNotice>
                )}

                {isLoadingMessages ? (
                  <div className="py-12 text-center space-y-2">
                    <Loader2 className="w-6 h-6 animate-spin mx-auto text-[#163D30] dark:text-[#DAF69A]" />
                    <p className="text-[13px] text-[var(--ll-ink-muted)]">Loading conversation...</p>
                  </div>
                ) : messages.length === 0 ? (
                  <div className="py-12 text-center text-[13.5px] text-[var(--ll-ink-muted)]">
                    No messages yet. Introduce yourself and suggest a staffed campus handover location.
                  </div>
                ) : (
                  messages.map((msg, idx) => {
                    const isMe = msg.senderId === user?.id || Boolean(msg.isSender);
                    const prev = idx > 0 ? messages[idx - 1] : null;
                    const currentDay = formatDayDivider(msg.createdAt);
                    const prevDay = prev ? formatDayDivider(prev.createdAt) : '';
                    const showDayDivider = currentDay !== prevDay;
                    const isGroupedWithPrev =
                      !showDayDivider &&
                      prev !== null &&
                      prev.senderId === msg.senderId &&
                      new Date(msg.createdAt).getTime() - new Date(prev.createdAt).getTime() <
                        5 * 60 * 1000;

                    return (
                      <React.Fragment key={msg.id}>
                        {showDayDivider && (
                          <div className="flex items-center justify-center py-2">
                            <span className="px-3 py-1 rounded-full bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)] text-[12px] font-medium text-[var(--ll-ink-muted)]">
                              {currentDay}
                            </span>
                          </div>
                        )}

                        <div
                          className={`flex flex-col ${isMe ? 'items-end' : 'items-start'} ${
                            isGroupedWithPrev ? 'mt-1' : 'mt-3'
                          }`}
                        >
                          {!isGroupedWithPrev && (
                            <div className="flex items-center gap-2 px-1 mb-1 text-[12px] text-[var(--ll-ink-subtle)]">
                              <span className="font-semibold text-[var(--ll-ink-muted)]">
                                {isMe ? 'You' : msg.senderName}
                              </span>
                            </div>
                          )}

                          <div
                            className={`group flex items-end gap-1.5 max-w-[88%] sm:max-w-[75%] ${
                              isMe ? 'flex-row-reverse' : 'flex-row'
                            }`}
                          >
                            <div
                              className={`rounded-2xl px-3.5 py-2.5 text-[14.5px] leading-relaxed break-words space-y-2 ${
                                isMe
                                  ? msg.deliveryStatus === 'failed'
                                    ? 'bg-[var(--ll-danger-bg)] text-[var(--ll-ink)] border border-[var(--ll-danger-border)]'
                                    : 'bg-[#163D30] text-white dark:bg-[#DAF69A] dark:text-[#102F25]'
                                  : 'bg-[var(--ll-surface)] text-[var(--ll-ink)] border border-[var(--ll-border)]'
                              }`}
                            >
                              {msg.attachment && (
                                <button
                                  type="button"
                                  onClick={() => setLightboxImageUrl(msg.attachment!.url)}
                                  className="block rounded-xl overflow-hidden border border-black/10 dark:border-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DAF69A]"
                                  aria-label="Open attached photo"
                                >
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img
                                    src={msg.attachment.url}
                                    alt="Private conversation attachment"
                                    loading="lazy"
                                    decoding="async"
                                    className="max-h-56 max-w-full object-cover"
                                  />
                                </button>
                              )}

                              {msg.content && (
                                <p className="whitespace-pre-wrap">{msg.content}</p>
                              )}
                            </div>

                            {/* Per-message report action for incoming messages */}
                            {!isMe && (
                              <button
                                type="button"
                                onClick={() => openReportModal(msg)}
                                aria-label={`Report message from ${msg.senderName}`}
                                title="Report this message"
                                className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-[var(--ll-ink-subtle)] hover:text-[var(--ll-danger)] hover:bg-[var(--ll-surface)] opacity-80 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100 transition-opacity shrink-0"
                              >
                                <Flag className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            )}
                          </div>

                          {/* Timestamp + authentic delivery/read status */}
                          <div
                            className={`flex items-center gap-2 mt-1 px-1 text-[12px] tabular-nums ${
                              isMe ? 'justify-end' : 'justify-start'
                            }`}
                          >
                            <span className="text-[var(--ll-ink-subtle)]">
                              {formatMessageTime(msg.createdAt)}
                            </span>

                            {isMe && msg.deliveryStatus === 'sending' && (
                              <span className="text-[var(--ll-ink-subtle)]">Sending…</span>
                            )}

                            {isMe && msg.deliveryStatus === 'sent' && (
                              <span className="inline-flex items-center gap-1 text-[var(--ll-ink-muted)]">
                                {msg.isReadByRecipient ? (
                                  <>
                                    <CheckCheck
                                      className="w-3.5 h-3.5 text-[#163D30] dark:text-[#DAF69A]"
                                      aria-hidden="true"
                                    />
                                    <span>Read</span>
                                  </>
                                ) : (
                                  <>
                                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>Sent</span>
                                  </>
                                )}
                              </span>
                            )}

                            {isMe && msg.deliveryStatus === 'failed' && (
                              <span className="inline-flex items-center gap-2 text-[var(--ll-danger)] font-medium">
                                <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                <span>Not delivered</span>
                                <button
                                  type="button"
                                  onClick={() => void handleRetryMessage(msg)}
                                  className="inline-flex items-center gap-1 underline font-semibold hover:opacity-80"
                                >
                                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                                  Retry
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDiscardFailedMessage(msg.id)}
                                  className="underline text-[var(--ll-ink-muted)] hover:text-[var(--ll-ink)]"
                                >
                                  Remove
                                </button>
                              </span>
                            )}
                          </div>
                        </div>
                      </React.Fragment>
                    );
                  })
                )}
              </div>

              {/* Offline warning banner */}
              {!isOnline && (
                <div className="px-4 py-2 border-t border-[var(--ll-warning-border)] bg-[var(--ll-warning-bg)] text-[12.5px] text-[var(--ll-ink)] flex items-center gap-2 shrink-0">
                  <WifiOff className="w-4 h-4 text-[var(--ll-warning)] shrink-0" aria-hidden="true" />
                  <span>You are offline. New messages will sync automatically when you reconnect.</span>
                </div>
              )}

              {/* Blocked Banner OR Mobile-Keyboard-Safe Composer */}
              {activeConversation.isBlocked ? (
                <div className="px-4 py-3.5 border-t border-[var(--ll-danger-border)] bg-[var(--ll-danger-bg)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0 pb-safe">
                  <p className="text-[13.5px] font-medium text-[var(--ll-ink)]">
                    {activeConversation.blockedByMe
                      ? 'You blocked this conversation. Unblock to resume messaging.'
                      : 'Messaging has been disabled in this conversation by the other participant.'}
                  </p>
                  {activeConversation.blockedByMe && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setBlockDialogOpen(true)}
                    >
                      Unblock
                    </Button>
                  )}
                </div>
              ) : (
                <form
                  onSubmit={handleSendMessage}
                  className="p-3 border-t border-[var(--ll-border)] bg-[var(--ll-surface)] space-y-2 shrink-0 pb-safe"
                >
                  {pendingAttachment && (
                    <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)]">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={pendingAttachment.url}
                          alt="Pending private attachment"
                          loading="lazy"
                          decoding="async"
                          className="w-10 h-10 rounded-lg object-cover border border-[var(--ll-border)] shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="text-[13px] font-semibold text-[var(--ll-ink)] truncate">
                            Private photo ready to send
                          </p>
                          <p className="text-[12px] text-[var(--ll-ink-muted)] tabular-nums">
                            Only participants in this thread can view it ·{' '}
                            {Math.max(1, Math.round(pendingAttachment.size / 1024))} KB
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPendingAttachment(null)}
                        aria-label="Remove attachment"
                        className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-[var(--ll-ink-muted)] hover:text-[var(--ll-ink)] hover:bg-[var(--ll-surface)] shrink-0"
                      >
                        <X className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  )}

                  <div className="flex items-end gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleAttachmentSelected}
                      className="hidden"
                      aria-label="Attach private image"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isUploadingAttachment}
                      aria-label="Attach private photo"
                      title="Attach private photo (JPG, PNG, WebP up to 5 MB)"
                      className="inline-flex items-center justify-center w-11 h-11 rounded-xl border border-[var(--ll-border)] bg-[var(--ll-bg)] text-[var(--ll-ink-muted)] hover:text-[var(--ll-ink)] hover:bg-[var(--ll-surface-subtle)] disabled:opacity-50 transition-colors shrink-0"
                    >
                      {isUploadingAttachment ? (
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <Paperclip className="w-4 h-4" aria-hidden="true" />
                      )}
                    </button>

                    <textarea
                      ref={composerRef}
                      rows={1}
                      maxLength={2000}
                      placeholder="Write a message..."
                      aria-label="Message text"
                      value={draftText}
                      onFocus={() => {
                        setTimeout(() => scrollToBottom('smooth'), 180);
                      }}
                      onChange={(e) => {
                        setDraftText(e.target.value);
                        e.target.style.height = 'auto';
                        e.target.style.height = `${Math.min(120, e.target.scrollHeight)}px`;
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          void handleSendMessage();
                        }
                      }}
                      className="flex-1 min-h-[44px] max-h-[120px] resize-none px-3.5 py-2.5 rounded-xl border border-[var(--ll-border-strong)] bg-[var(--ll-bg)] text-[16px] sm:text-[14.5px] text-[var(--ll-ink)] placeholder:text-[var(--ll-ink-subtle)] focus:outline-none focus:ring-2 focus:ring-[#163D30] dark:focus:ring-[#DAF69A]"
                    />

                    <Button
                      type="submit"
                      size="md"
                      variant="primary"
                      disabled={
                        (!draftText.trim() && !pendingAttachment) || isUploadingAttachment
                      }
                      aria-label="Send message"
                      className="w-11 h-11 px-0 shrink-0"
                    >
                      <Send className="w-4 h-4" aria-hidden="true" />
                    </Button>
                  </div>
                </form>
              )}
            </>
          ) : isLoadingConvs && selectedConvId ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 gap-2">
              <Loader2 className="w-6 h-6 animate-spin text-[#163D30] dark:text-[#DAF69A]" />
              <p className="text-[13.5px] text-[var(--ll-ink-muted)]">Loading conversation...</p>
            </div>
          ) : (
            <div className="flex-1 flex items-center justify-center p-8">
              <EmptyState
                icon={ImageIcon}
                title="Select a conversation"
                description="Choose a thread from your inbox to coordinate verification or campus desk pickup."
              />
            </div>
          )}
        </section>
      </div>

      {/* Block / Unblock Confirmation Dialog */}
      <ConfirmDialog
        isOpen={blockDialogOpen}
        onClose={() => setBlockDialogOpen(false)}
        onConfirm={() => void handleToggleBlock()}
        title={
          activeConversation?.blockedByMe ? 'Unblock conversation?' : 'Block conversation?'
        }
        message={
          activeConversation?.blockedByMe
            ? 'Unblocking removes your block so messages can be exchanged again (unless the other participant has blocked this thread).'
            : 'Blocking stops further messages from being delivered in this conversation until you unblock it.'
        }
        confirmLabel={activeConversation?.blockedByMe ? 'Unblock' : 'Block conversation'}
        variant={activeConversation?.blockedByMe ? 'primary' : 'destructive'}
      />

      {/* Report Message Modal */}
      <Modal
        isOpen={reportModalOpen}
        onClose={() => setReportModalOpen(false)}
        title="Report message to campus moderators"
        description="Flagged messages are reviewed privately by authorized administrators for your institution."
      >
        <form onSubmit={handleSubmitReport} className="space-y-4">
          {reportTargetMessage && (
            <div className="p-3 rounded-xl bg-[var(--ll-bg)] border border-[var(--ll-border)] text-[13px] text-[var(--ll-ink-muted)]">
              <p className="font-semibold text-[var(--ll-ink)] mb-1">
                From {reportTargetMessage.senderName}
              </p>
              <p className="line-clamp-3">
                {reportTargetMessage.content || 'Private photo attachment'}
              </p>
            </div>
          )}

          <Select
            label="Reason"
            value={reportCategory}
            onChange={(e) => setReportCategory(e.target.value)}
            options={REPORT_CATEGORIES}
          />

          <Textarea
            label="Additional details (optional)"
            placeholder="Share context so campus moderators can review quickly..."
            value={reportDetails}
            onChange={(e) => setReportDetails(e.target.value)}
            rows={3}
            maxLength={350}
          />

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setReportModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              variant="destructive"
              isLoading={isSubmittingReport}
            >
              Submit report
            </Button>
          </div>
        </form>
      </Modal>

      {/* Private Attachment Lightbox Modal */}
      <Modal
        isOpen={Boolean(lightboxImageUrl)}
        onClose={() => setLightboxImageUrl(null)}
        title="Private conversation attachment"
      >
        {lightboxImageUrl && (
          <div className="space-y-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={lightboxImageUrl}
              alt="Full-size private conversation attachment"
              decoding="async"
              className="w-full max-h-[70vh] object-contain rounded-xl bg-[var(--ll-bg)] border border-[var(--ll-border)]"
            />
            <p className="text-[12.5px] text-[var(--ll-ink-muted)]">
              Authorized access: visible only to participants in this campus thread and verified institutional moderators.
            </p>
          </div>
        )}
      </Modal>
    </PageContainer>
  );
}

export default function MessagesPage() {
  return (
    <Suspense
      fallback={
        <PageContainer size="wide" className="py-12 text-center">
          <p className="text-[14px] text-[var(--ll-ink-muted)]">Loading campus inbox...</p>
        </PageContainer>
      }
    >
      <MessagesWorkspaceInner />
    </Suspense>
  );
}
