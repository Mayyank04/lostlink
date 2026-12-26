'use client';

import { ItemReport } from '@/types/report';
import { ClaimRequest } from '@/types/claim';
import { Conversation, Message } from '@/types/message';
import { NotificationItem } from '@/types/notification';
import { User } from '@/types/user';

const IS_DEMO_ALLOWED =
  process.env.NODE_ENV !== 'production' && process.env.NEXT_PUBLIC_DEMO_MODE === 'true';

const STORAGE_KEYS = {
  REPORTS: 'lostlink_reports_v2',
  CLAIMS: 'lostlink_claims_v2',
  CONVERSATIONS: 'lostlink_conversations_v2',
  MESSAGES: 'lostlink_messages_v2',
  NOTIFICATIONS: 'lostlink_notifications_v2',
  ACTIVE_USER_ID: 'lostlink_active_user_id_v2',
  ACTIVE_COLLEGE_ID: 'lostlink_active_college_id_v2',
};

type Listener = () => void;
const listeners: Set<Listener> = new Set();

function notifyListeners() {
  listeners.forEach((listener) => {
    try {
      listener();
    } catch (e) {
      console.error('Error notifying storage listener:', e);
    }
  });
}

export function subscribeToStore(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getItem<T>(key: string, defaultValue: T): T {
  if (typeof window === 'undefined') return defaultValue;
  try {
    const item = window.localStorage.getItem(key);
    return item ? JSON.parse(item) : defaultValue;
  } catch {
    return defaultValue;
  }
}

function setItem<T>(key: string, value: T): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    notifyListeners();
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Initializes local demo fixtures strictly when local development demo mode is enabled.
 * In production builds, Webpack dead-code-eliminates `@/data/mockData` completely (Fixes A-14).
 */
export function initStore(): void {
  if (typeof window === 'undefined' || !IS_DEMO_ALLOWED) return;
  if (process.env.NODE_ENV !== 'production' && process.env.NEXT_PUBLIC_DEMO_MODE === 'true') {
    void import('@/data/mockData').then((mod) => {
      if (!window.localStorage.getItem(STORAGE_KEYS.REPORTS)) {
        setItem(STORAGE_KEYS.REPORTS, mod.MOCK_REPORTS);
      }
      if (!window.localStorage.getItem(STORAGE_KEYS.CLAIMS)) {
        setItem(STORAGE_KEYS.CLAIMS, mod.MOCK_CLAIMS);
      }
      if (!window.localStorage.getItem(STORAGE_KEYS.CONVERSATIONS)) {
        setItem(STORAGE_KEYS.CONVERSATIONS, mod.MOCK_CONVERSATIONS);
      }
      if (!window.localStorage.getItem(STORAGE_KEYS.MESSAGES)) {
        setItem(STORAGE_KEYS.MESSAGES, mod.MOCK_MESSAGES);
      }
      if (!window.localStorage.getItem(STORAGE_KEYS.NOTIFICATIONS)) {
        setItem(STORAGE_KEYS.NOTIFICATIONS, mod.MOCK_NOTIFICATIONS);
      }
    });
  }
}

export function resetDemoStore(): void {
  if (typeof window === 'undefined' || !IS_DEMO_ALLOWED) return;
  if (process.env.NODE_ENV !== 'production' && process.env.NEXT_PUBLIC_DEMO_MODE === 'true') {
    void import('@/data/mockData').then((mod) => {
      setItem(STORAGE_KEYS.REPORTS, mod.MOCK_REPORTS);
      setItem(STORAGE_KEYS.CLAIMS, mod.MOCK_CLAIMS);
      setItem(STORAGE_KEYS.CONVERSATIONS, mod.MOCK_CONVERSATIONS);
      setItem(STORAGE_KEYS.MESSAGES, mod.MOCK_MESSAGES);
      setItem(STORAGE_KEYS.NOTIFICATIONS, mod.MOCK_NOTIFICATIONS);
      setItem(STORAGE_KEYS.ACTIVE_USER_ID, 'user-maya');
      setItem(STORAGE_KEYS.ACTIVE_COLLEGE_ID, 'college-apex');
    });
  }
}

// Active User & College helpers (kept synchronous for local-dev tests and clean logout)
export function getActiveUserId(): string | null {
  return getItem<string | null>(STORAGE_KEYS.ACTIVE_USER_ID, null);
}

export function setActiveUserId(id: string): void {
  setItem(STORAGE_KEYS.ACTIVE_USER_ID, id);
}

export function getActiveCollegeId(): string | null {
  return getItem<string | null>(STORAGE_KEYS.ACTIVE_COLLEGE_ID, null);
}

export function setActiveCollegeId(id: string): void {
  setItem(STORAGE_KEYS.ACTIVE_COLLEGE_ID, id);
}

export function clearActiveUserAndCollege(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(STORAGE_KEYS.ACTIVE_USER_ID);
  window.localStorage.removeItem(STORAGE_KEYS.ACTIVE_COLLEGE_ID);
  notifyListeners();
}

export async function getUsers(): Promise<User[]> {
  if (process.env.NODE_ENV !== 'production' && process.env.NEXT_PUBLIC_DEMO_MODE === 'true') {
    const mod = await import('@/data/mockData');
    return mod.MOCK_USERS;
  }
  return [];
}

export function getStoredReports(): ItemReport[] {
  return getItem<ItemReport[]>(STORAGE_KEYS.REPORTS, []);
}

export function saveReport(report: ItemReport): void {
  if (!IS_DEMO_ALLOWED) return;
  const reports = getStoredReports();
  const existingIndex = reports.findIndex((r) => r.id === report.id);
  if (existingIndex >= 0) {
    reports[existingIndex] = { ...report, updatedAt: new Date().toISOString() };
  } else {
    reports.unshift(report);
  }
  setItem(STORAGE_KEYS.REPORTS, reports);
}

export function deleteReport(id: string): void {
  if (!IS_DEMO_ALLOWED) return;
  const reports = getStoredReports().filter((r) => r.id !== id);
  setItem(STORAGE_KEYS.REPORTS, reports);
}

export function getStoredClaims(): ClaimRequest[] {
  return getItem<ClaimRequest[]>(STORAGE_KEYS.CLAIMS, []);
}

export function saveClaim(claim: ClaimRequest): void {
  if (!IS_DEMO_ALLOWED) return;
  const claims = getStoredClaims();
  const existingIndex = claims.findIndex((c) => c.id === claim.id);
  if (existingIndex >= 0) {
    claims[existingIndex] = { ...claim, updatedAt: new Date().toISOString() };
  } else {
    claims.unshift(claim);
  }
  setItem(STORAGE_KEYS.CLAIMS, claims);
}

export function getStoredConversations(): Conversation[] {
  return getItem<Conversation[]>(STORAGE_KEYS.CONVERSATIONS, []);
}

export function getStoredMessages(): Message[] {
  return getItem<Message[]>(STORAGE_KEYS.MESSAGES, []);
}

export function saveMessage(message: Message): void {
  if (!IS_DEMO_ALLOWED) return;
  const messages = getStoredMessages();
  messages.push(message);
  setItem(STORAGE_KEYS.MESSAGES, messages);

  const conversations = getStoredConversations();
  const convIndex = conversations.findIndex((c) => c.id === message.conversationId);
  if (convIndex >= 0) {
    conversations[convIndex].lastMessage = message.content;
    conversations[convIndex].lastMessageTimestamp = message.createdAt;
    setItem(STORAGE_KEYS.CONVERSATIONS, conversations);
  }
}

export function createConversation(conversation: Conversation): void {
  if (!IS_DEMO_ALLOWED) return;
  const conversations = getStoredConversations();
  conversations.unshift(conversation);
  setItem(STORAGE_KEYS.CONVERSATIONS, conversations);
}

export function getStoredNotifications(): NotificationItem[] {
  return getItem<NotificationItem[]>(STORAGE_KEYS.NOTIFICATIONS, []);
}

export function saveNotification(notification: NotificationItem): void {
  if (!IS_DEMO_ALLOWED) return;
  const notifications = getStoredNotifications();
  notifications.unshift(notification);
  setItem(STORAGE_KEYS.NOTIFICATIONS, notifications);
}

export function markNotificationAsRead(id: string): void {
  if (!IS_DEMO_ALLOWED) return;
  const notifications = getStoredNotifications().map((n) =>
    n.id === id ? { ...n, isRead: true } : n
  );
  setItem(STORAGE_KEYS.NOTIFICATIONS, notifications);
}

export function markAllNotificationsAsRead(): void {
  if (!IS_DEMO_ALLOWED) return;
  const notifications = getStoredNotifications().map((n) => ({ ...n, isRead: true }));
  setItem(STORAGE_KEYS.NOTIFICATIONS, notifications);
}
