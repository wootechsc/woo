"use client";

import { useEffect, useRef, useCallback, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Message, Conversation, Contact } from "@/types";
import type { RealtimeChannel } from "@supabase/supabase-js";

interface RealtimeEvent<T> {
  eventType: "INSERT" | "UPDATE" | "DELETE";
  new: T;
  old: Partial<T>;
}

interface UseRealtimeOptions {
  channelName: string;
  onMessageEvent?: (event: RealtimeEvent<Message>) => void;
  onConversationEvent?: (event: RealtimeEvent<Conversation>) => void;
  onContactEvent?: (event: RealtimeEvent<Contact>) => void;
  enabled?: boolean;
}

export function useRealtime({
  channelName,
  onMessageEvent,
  onConversationEvent,
  onContactEvent,
  enabled = true,
}: UseRealtimeOptions) {
  const channelRef = useRef<RealtimeChannel | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const retryTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Store latest callbacks in refs to avoid re-subscribing when the
  // parent re-renders with fresh closures. Assigned inside an effect
  // so the mutation doesn't happen during render (React 19's refs
  // rule) — subscribers only read `.current` inside async Realtime
  // callbacks, which always run after the render that updates it.
  const onMessageRef = useRef(onMessageEvent);
  const onConversationRef = useRef(onConversationEvent);
  const onContactRef = useRef(onContactEvent);
  useEffect(() => {
    onMessageRef.current = onMessageEvent;
    onConversationRef.current = onConversationEvent;
    onContactRef.current = onContactEvent;
  });

  useEffect(() => {
    if (!enabled) return;

    let isCancelled = false;

    const setupChannel = () => {
      if (isCancelled) return;

      const supabase = createClient();

      if (channelRef.current) {
        supabase.removeChannel(channelRef.current);
        channelRef.current = null;
      }

      const channel = supabase
        .channel(channelName)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "messages" },
          (payload) => {
            onMessageRef.current?.({
              eventType: payload.eventType as RealtimeEvent<Message>["eventType"],
              new: payload.new as Message,
              old: payload.old as Partial<Message>,
            });
          }
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "conversations" },
          (payload) => {
            onConversationRef.current?.({
              eventType: payload.eventType as RealtimeEvent<Conversation>["eventType"],
              new: payload.new as Conversation,
              old: payload.old as Partial<Conversation>,
            });
          }
        )
        .on(
          "postgres_changes",
          { event: "UPDATE", schema: "public", table: "contacts" },
          (payload) => {
            onContactRef.current?.({
              eventType: payload.eventType as RealtimeEvent<Contact>["eventType"],
              new: payload.new as Contact,
              old: payload.old as Partial<Contact>,
            });
          }
        )
        .on(
          "broadcast",
          { event: "inbox_update" },
          (payload) => {
            const data = payload.payload;
            if (data?.type === "message" && data.message) {
              onMessageRef.current?.({
                eventType: "INSERT",
                new: data.message as Message,
                old: {},
              });
            } else if (data?.type === "conversation" && data.conversation) {
              onConversationRef.current?.({
                eventType: "UPDATE",
                new: data.conversation as Conversation,
                old: {},
              });
            }
          }
        )
        .subscribe((status, err) => {
          if (isCancelled) return;

          const subscribed = status === "SUBSCRIBED";
          setIsConnected(subscribed);

          if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
            console.warn(`[useRealtime] Channel ${channelName} ${status}:`, err);
            // Auto-retry connection after 3s backoff
            if (!retryTimeoutRef.current) {
              retryTimeoutRef.current = setTimeout(() => {
                retryTimeoutRef.current = null;
                if (!isCancelled) setupChannel();
              }, 3000);
            }
          }
        });

      channelRef.current = channel;
    };

    setupChannel();

    return () => {
      isCancelled = true;
      if (retryTimeoutRef.current) {
        clearTimeout(retryTimeoutRef.current);
        retryTimeoutRef.current = null;
      }
      if (channelRef.current) {
        const supabase = createClient();
        supabase.removeChannel(channelRef.current);
        channelRef.current = null;
      }
      setIsConnected(false);
    };
  }, [channelName, enabled]);

  const unsubscribe = useCallback(() => {
    if (channelRef.current) {
      const supabase = createClient();
      supabase.removeChannel(channelRef.current);
      channelRef.current = null;
      setIsConnected(false);
    }
  }, []);

  return { isConnected, unsubscribe };
}
