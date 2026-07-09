import React, { createContext, useCallback, useContext, useEffect, useRef } from "react";
import { io, type Socket } from "socket.io-client";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useAuth } from "./AuthContext";
import type { DashboardStatsDto } from "./DataContext";

/**
 * Construction/Delivery real-time event payloads (Sprint 1/2).
 * Kept intentionally close to the server `io.emit(...)` shapes in
 * routes/construction.ts and routes/delivery.ts.
 */
export interface ConstructionUpdateEventPayload {
  siteId: string;
  updateId: string;
  week: number;
  title: string;
  isPublished: boolean;
  createdAt?: string;
}

export interface ConstructionMilestoneEventPayload {
  siteId: string;
  milestoneId: string;
  title: string;
  isCompleted: boolean;
}

export interface DeliveryFileEventPayload {
  siteId: string;
  unitKey: string;
  fileId: string;
  status?: string;
  userId?: string | null;
  signedAt?: string | null;
}

/** Any generic socket event handler — always paired with an unsubscribe fn. */
type EventUnsubscribe = () => void;

interface SocketContextType {
  joinChat: (chatId: string) => void;
  leaveChat: (chatId: string) => void;
  onNewMessage: (handler: (msg: unknown) => void) => EventUnsubscribe;
  onDashboardStatsUpdated: (handler: (stats: DashboardStatsDto) => void) => EventUnsubscribe;
  onSiteNotification: (handler: (payload: unknown) => void) => EventUnsubscribe;
  /** Construction events: update_created | update_published | update_updated | update_deleted */
  onConstructionUpdateEvent: (
    event: "construction:update_created" | "construction:update_published" | "construction:update_updated" | "construction:update_deleted",
    handler: (payload: ConstructionUpdateEventPayload) => void,
  ) => EventUnsubscribe;
  /** Construction milestone events: milestone_created | milestone_updated */
  onConstructionMilestoneEvent: (
    event: "construction:milestone_created" | "construction:milestone_updated",
    handler: (payload: ConstructionMilestoneEventPayload) => void,
  ) => EventUnsubscribe;
  /** Delivery events: file_signed | file_updated */
  onDeliveryFileEvent: (
    event: "delivery:file_signed" | "delivery:file_updated",
    handler: (payload: DeliveryFileEventPayload) => void,
  ) => EventUnsubscribe;
  connected: boolean;
}

const SocketContext = createContext<SocketContextType>({
  joinChat: () => {},
  leaveChat: () => {},
  onNewMessage: () => () => {},
  onDashboardStatsUpdated: () => () => {},
  onSiteNotification: () => () => {},
  onConstructionUpdateEvent: () => () => {},
  onConstructionMilestoneEvent: () => () => {},
  onDeliveryFileEvent: () => () => {},
  connected: false,
});

const domain = process.env.EXPO_PUBLIC_DOMAIN;

export function SocketProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const socketRef = useRef<Socket | null>(null);
  const connectedRef = useRef(false);
  const [connected, setConnected] = React.useState(false);

  useEffect(() => {
    if (!user || !domain) return;

    let socket: Socket | null = null;

    async function connect() {
      const token = await AsyncStorage.getItem("siteapp_token");
      if (!token) return;

      socket = io(`https://${domain}`, {
        path: "/api/socket.io",
        transports: ["websocket", "polling"],
        auth: { token },
        reconnection: true,
        reconnectionDelay: 1000,
        reconnectionAttempts: 5,
      });

      socket.on("connect", () => {
        connectedRef.current = true;
        setConnected(true);
      });

      socket.on("disconnect", () => {
        connectedRef.current = false;
        setConnected(false);
      });

      socket.on("connect_error", (_err: Error) => {
        connectedRef.current = false;
        setConnected(false);
      });

      socketRef.current = socket;
    }

    connect();

    return () => {
      socket?.disconnect();
      socketRef.current = null;
      connectedRef.current = false;
      setConnected(false);
    };
  }, [user]);

  const joinChat = useCallback((chatId: string) => {
    socketRef.current?.emit("join_chat", chatId);
  }, []);

  const leaveChat = useCallback((chatId: string) => {
    socketRef.current?.emit("leave_chat", chatId);
  }, []);

  const onNewMessage = useCallback((handler: (msg: unknown) => void) => {
    const s = socketRef.current;
    if (!s) return () => {};
    s.on("new_message", handler);
    return () => { s.off("new_message", handler); };
  }, []);

  const onDashboardStatsUpdated = useCallback((handler: (stats: DashboardStatsDto) => void) => {
    const s = socketRef.current;
    if (!s) return () => {};
    s.on("dashboard_stats_updated", handler);
    return () => { s.off("dashboard_stats_updated", handler); };
  }, []);

  const onSiteNotification = useCallback((handler: (payload: unknown) => void) => {
    const s = socketRef.current;
    if (!s) return () => {};
    s.on("site_notification", handler);
    return () => { s.off("site_notification", handler); };
  }, []);

  // ── Construction/Delivery (Sprint 1/2) ────────────────────────────────────
  // Generic on/off wiring: every subscriber MUST call the returned unsubscribe
  // in a `useEffect` cleanup to avoid leaking listeners across re-renders.
  const onConstructionUpdateEvent = useCallback(
    (
      event: "construction:update_created" | "construction:update_published" | "construction:update_updated" | "construction:update_deleted",
      handler: (payload: ConstructionUpdateEventPayload) => void,
    ) => {
      const s = socketRef.current;
      if (!s) return () => {};
      s.on(event, handler);
      return () => { s.off(event, handler); };
    },
    [],
  );

  const onConstructionMilestoneEvent = useCallback(
    (
      event: "construction:milestone_created" | "construction:milestone_updated",
      handler: (payload: ConstructionMilestoneEventPayload) => void,
    ) => {
      const s = socketRef.current;
      if (!s) return () => {};
      s.on(event, handler);
      return () => { s.off(event, handler); };
    },
    [],
  );

  const onDeliveryFileEvent = useCallback(
    (
      event: "delivery:file_signed" | "delivery:file_updated",
      handler: (payload: DeliveryFileEventPayload) => void,
    ) => {
      const s = socketRef.current;
      if (!s) return () => {};
      s.on(event, handler);
      return () => { s.off(event, handler); };
    },
    [],
  );

  return (
    <SocketContext.Provider
      value={{
        joinChat,
        leaveChat,
        onNewMessage,
        onDashboardStatsUpdated,
        onSiteNotification,
        onConstructionUpdateEvent,
        onConstructionMilestoneEvent,
        onDeliveryFileEvent,
        connected,
      }}
    >
      {children}
    </SocketContext.Provider>
  );
}

export function useSocket() {
  return useContext(SocketContext);
}
