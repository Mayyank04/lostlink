import { createClient, SupabaseClient } from '@supabase/supabase-js';

let browserRealtimeClient: SupabaseClient | null = null;

function getBrowserSupabaseClient(): SupabaseClient | null {
  if (typeof window === 'undefined') return null;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = (
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  )?.trim();
  if (!url || !key) return null;

  if (!browserRealtimeClient) {
    browserRealtimeClient = createClient(url, key, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
      realtime: {
        params: {
          eventsPerSecond: 4,
        },
      },
    });
  }

  return browserRealtimeClient;
}

export function isSupabaseRealtimeConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() &&
      (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)?.trim()
  );
}

/**
 * Subscribes to metadata-only Broadcast notifications for a conversation thread.
 * Privacy invariant: NEVER transmits message text over public broadcast channels —
 * signals only trigger an authenticated API fetch to `/api/conversations/[id]/messages`.
 * Automatically pauses when the browser tab becomes hidden to protect free-tier Realtime quotas.
 */
export function subscribeConversationUpdates(
  conversationId: string,
  onUpdate: () => void
): () => void {
  const client = getBrowserSupabaseClient();
  if (!client || !conversationId) {
    return () => {};
  }

  const channelName = `conversation-notify:${conversationId}`;
  let channel = client
    .channel(channelName)
    .on('broadcast', { event: 'message_created' }, () => {
      if (document.visibilityState === 'visible') {
        onUpdate();
      }
    })
    .subscribe();

  const handleVisibility = () => {
    if (document.visibilityState === 'hidden') {
      void client.removeChannel(channel);
    } else {
      channel = client
        .channel(channelName)
        .on('broadcast', { event: 'message_created' }, () => {
          onUpdate();
        })
        .subscribe();
      onUpdate();
    }
  };

  document.addEventListener('visibilitychange', handleVisibility);

  return () => {
    document.removeEventListener('visibilitychange', handleVisibility);
    void client.removeChannel(channel);
  };
}

/**
 * Server-side metadata-only broadcast trigger (called after saving a message in PostgreSQL).
 * Fails silently when Supabase Realtime is not configured so adaptive polling handles delivery.
 */
export async function broadcastConversationPing(conversationId: string): Promise<void> {
  const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL)?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !serviceKey || !conversationId) return;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1500);
    try {
      await fetch(`${url.replace(/\/$/, '')}/realtime/v1/api/broadcast`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`,
        },
        body: JSON.stringify({
          messages: [
            {
              topic: `conversation-notify:${conversationId}`,
              event: 'message_created',
              payload: { ts: Date.now() },
            },
          ],
        }),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  } catch {
    // Non-blocking fallback: clients still poll adaptively
  }
}
