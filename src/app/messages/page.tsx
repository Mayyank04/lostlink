'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { Conversation, Message } from '@/types/message';
import { MessageService } from '@/lib/services/api';
import { subscribeConversationUpdates } from '@/lib/realtime/supabaseRealtime';
import { timeAgo } from '@/lib/utils';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import {
  Send,
  ShieldCheck,
  Flag,
  UserX,
  RefreshCw,
} from 'lucide-react';

export default function MessagesPage() {
  const { user } = useAuth();
  const { success, error, info } = useToast();

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedConvId, setSelectedConvId] = useState<string>('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [newText, setNewText] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSending, setIsSending] = useState(false);
  const [blockDialogOpen, setBlockDialogOpen] = useState(false);

  const loadConversations = useCallback(async () => {
    if (!user) return;
    try {
      const convs = await MessageService.getConversations(user.id);
      setConversations(convs);
      setSelectedConvId((prev) => (prev || (convs[0]?.id ?? '')));
    } catch {
      // ignore transient poll error
    } finally {
      setIsLoading(false);
    }
  }, [user]);

  const loadMessages = useCallback(async (convId: string) => {
    if (!convId) return;
    const msgs = await MessageService.getMessages(convId);
    setMessages(msgs);
    await MessageService.markAsRead(convId);
  }, []);

  useEffect(() => {
    void loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    if (!selectedConvId) return;
    void loadMessages(selectedConvId);
  }, [selectedConvId, loadMessages]);

  // Adaptive visibility-aware polling (pauses immediately when tab is hidden)
  useEffect(() => {
    if (!user || !selectedConvId) return;

    const poll = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        void loadMessages(selectedConvId);
        void loadConversations();
      }
    };

    const interval = setInterval(poll, 12000);
    const unsubscribeRealtime = subscribeConversationUpdates(selectedConvId, poll);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        poll();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      clearInterval(interval);
      unsubscribeRealtime();
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [user, selectedConvId, loadMessages, loadConversations]);

  const activeConversation = conversations.find((c) => c.id === selectedConvId);

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newText.trim() || !selectedConvId || !user || isSending || activeConversation?.isBlocked) {
      return;
    }

    setIsSending(true);
    try {
      const draft: Message = {
        id: `msg-${Date.now()}`,
        conversationId: selectedConvId,
        senderId: user.id,
        senderName: user.name,
        senderRole: user.role === 'student' ? 'student' : 'admin',
        content: newText.trim(),
        createdAt: new Date().toISOString(),
        isRead: true,
      };

      const persisted = await MessageService.sendMessage(draft);
      setMessages((prev) => [...prev, persisted]);
      setNewText('');
      await loadConversations();
    } catch (err: unknown) {
      error('Message Not Sent', err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      setIsSending(false);
    }
  };

  const handleToggleBlock = async () => {
    if (!activeConversation) return;
    const nextBlocked = !activeConversation.isBlocked;
    const res = await MessageService.toggleBlock(activeConversation.id, nextBlocked);
    setBlockDialogOpen(false);
    if (!res.success) {
      error('Action Failed', res.error || 'Could not update conversation block status.');
      return;
    }
    setConversations((prev) =>
      prev.map((c) => (c.id === activeConversation.id ? { ...c, isBlocked: nextBlocked } : c))
    );
    info(
      nextBlocked ? 'Conversation Blocked' : 'Conversation Unblocked',
      nextBlocked
        ? 'No further messages can be sent in this thread until unblocked.'
        : 'Messaging has been re-enabled for this thread.'
    );
  };

  const handleReport = async () => {
    const targetMsg =
      [...messages].reverse().find((m) => m.senderId !== user?.id) ||
      messages[messages.length - 1];
    if (!targetMsg) {
      info('Nothing to Report', 'This conversation has no messages yet.');
      return;
    }
    const res = await MessageService.reportMessage(
      targetMsg.id,
      'Reported by participant for campus moderation review'
    );
    if (!res.success) {
      error('Report Failed', res.error || 'Unable to submit moderation report.');
      return;
    }
    success('Message Reported', 'Your college administration team has received the report.');
  };

  return (
    <div className="container mx-auto px-4 sm:px-6 py-8 max-w-5xl space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            Campus Messages
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Coordinate item verification and campus desk pickup without sharing personal phone numbers.
          </p>
        </div>
        {selectedConvId && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              void loadConversations();
              void loadMessages(selectedConvId);
            }}
            className="text-xs"
          >
            <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Refresh
          </Button>
        )}
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden grid grid-cols-1 md:grid-cols-12 min-h-[540px]">
        {/* Left: Conversation List */}
        <div className="md:col-span-5 border-b md:border-b-0 md:border-r border-slate-200 dark:border-slate-800 flex flex-col">
          <div className="p-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50">
            <h2 className="text-xs font-semibold text-slate-600 dark:text-slate-400">
              Active Conversations ({conversations.length})
            </h2>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {isLoading ? (
              <div className="p-6 text-center text-xs text-slate-500">Loading conversations...</div>
            ) : conversations.length > 0 ? (
              conversations.map((c) => {
                const isSelected = c.id === selectedConvId;
                return (
                  <button
                    type="button"
                    key={c.id}
                    onClick={() => setSelectedConvId(c.id)}
                    className={`w-full p-4 text-left transition-colors flex items-start gap-3 ${
                      isSelected
                        ? 'bg-brandTeal-50/70 dark:bg-brandTeal-950/30'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-700 dark:text-slate-300 font-bold shrink-0 text-xs">
                      {(c.itemTitle || 'I').charAt(0).toUpperCase()}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {c.itemTitle}
                        </h3>
                        {c.lastMessageTimestamp && (
                          <span className="text-[11px] text-slate-500 shrink-0">
                            {timeAgo(c.lastMessageTimestamp)}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className="font-mono text-[11px] text-slate-500">
                          {c.itemReference}
                        </span>
                        {c.isBlocked && (
                          <span className="text-[10px] font-semibold text-rose-600">Blocked</span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 truncate mt-1">
                        {c.lastMessage || 'New conversation'}
                      </p>
                    </div>
                  </button>
                );
              })
            ) : (
              <div className="p-8 text-center text-xs text-slate-500 leading-relaxed">
                No conversations yet. Start a message thread from an item listing or active ownership claim.
              </div>
            )}
          </div>
        </div>

        {/* Right: Message Thread */}
        <div className="md:col-span-7 flex flex-col justify-between bg-slate-50/30 dark:bg-slate-900/30">
          {activeConversation ? (
            <>
              <div className="p-4 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="text-xs font-bold text-slate-900 dark:text-white truncate">
                    {activeConversation.itemTitle}
                  </h2>
                  <div className="flex items-center gap-2 text-[11px] text-slate-500 mt-0.5">
                    <span className="font-mono">{activeConversation.itemReference}</span>
                    <span aria-hidden="true">·</span>
                    <span className="flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                      <ShieldCheck className="w-3 h-3" /> Campus Scoped
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleReport()}
                    className="p-2 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                    title="Report abusive message"
                    aria-label="Report abusive message"
                  >
                    <Flag className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setBlockDialogOpen(true)}
                    className={`p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 ${
                      activeConversation.isBlocked
                        ? 'text-rose-600'
                        : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                    title={activeConversation.isBlocked ? 'Unblock thread' : 'Block thread'}
                    aria-label={activeConversation.isBlocked ? 'Unblock thread' : 'Block thread'}
                  >
                    <UserX className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="flex-1 p-4 overflow-y-auto space-y-3 max-h-[380px]">
                <div className="text-center my-1">
                  <span className="text-[11px] px-3 py-1 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                    Meet at a staffed campus security desk for safe item handovers.
                  </span>
                </div>

                {messages.map((msg) => {
                  const isMe = msg.senderId === user?.id;
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
                    >
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-500 mb-0.5 px-1">
                        <span className="font-semibold text-slate-700 dark:text-slate-300">
                          {isMe ? 'You' : msg.senderName}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{timeAgo(msg.createdAt)}</span>
                      </div>
                      <div
                        className={`max-w-sm rounded-xl px-3.5 py-2 text-xs leading-relaxed ${
                          isMe
                            ? 'bg-brandTeal-700 text-white'
                            : 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {msg.content}
                      </div>
                    </div>
                  );
                })}
              </div>

              {activeConversation.isBlocked ? (
                <div className="p-4 border-t border-slate-200 dark:border-slate-800 bg-rose-50/50 dark:bg-rose-950/20 text-center text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-2">
                  <span>You blocked this conversation thread.</span>
                  <Button type="button" size="sm" variant="outline" onClick={() => setBlockDialogOpen(true)}>
                    Unblock
                  </Button>
                </div>
              ) : (
                <form
                  onSubmit={handleSendMessage}
                  className="p-3 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center gap-2"
                >
                  <input
                    type="text"
                    placeholder="Write a message (avoid sharing personal phone numbers or passwords)..."
                    value={newText}
                    onChange={(e) => setNewText(e.target.value)}
                    disabled={isSending}
                    className="flex-1 h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brandTeal-600"
                  />
                  <Button
                    type="submit"
                    size="sm"
                    variant="primary"
                    disabled={!newText.trim() || isSending}
                    isLoading={isSending}
                    aria-label="Send message"
                  >
                    <Send className="w-3.5 h-3.5" />
                  </Button>
                </form>
              )}
            </>
          ) : (
            <div className="h-full flex items-center justify-center p-8 text-center text-xs text-slate-500">
              Select a conversation to view messages.
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        isOpen={blockDialogOpen}
        onClose={() => setBlockDialogOpen(false)}
        onConfirm={() => void handleToggleBlock()}
        title={activeConversation?.isBlocked ? 'Unblock Conversation?' : 'Block Conversation?'}
        message={
          activeConversation?.isBlocked
            ? 'Unblocking will allow both participants to exchange messages in this thread again.'
            : 'Blocking stops further messages from being delivered in this thread.'
        }
        confirmLabel={activeConversation?.isBlocked ? 'Unblock' : 'Block Thread'}
        variant={activeConversation?.isBlocked ? 'primary' : 'destructive'}
      />
    </div>
  );
}
