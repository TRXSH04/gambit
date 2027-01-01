"use client";

import type { PieceColor, PieceType, Square, TimeControlId } from "@/types/chess";
import type { KillId } from "@/types/kill";
import type {
  PlayerRole,
  RoomActionType,
  RoomReactionId,
  RoomState,
} from "@/types/room";

const CLIENT_ID_KEY = "gambit:client_id";
const PLAYER_NAME_KEY = "gambit:player_name";

export function getOrCreateClientId(): string {
  if (typeof window === "undefined") return "ssr";
  try {
    const existing = window.sessionStorage.getItem(CLIENT_ID_KEY);
    if (existing && existing.length >= 6) return existing;
    const generated =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `c_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    window.sessionStorage.setItem(CLIENT_ID_KEY, generated);
    return generated;
  } catch {
    return `c_${Math.random().toString(36).slice(2, 12)}`;
  }
}

export function getSavedPlayerName(): string {
  if (typeof window === "undefined") return "";
  try {
    return window.localStorage.getItem(PLAYER_NAME_KEY) ?? "";
  } catch {
    return "";
  }
}

export function savePlayerName(name: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PLAYER_NAME_KEY, name.trim().slice(0, 24));
  } catch {
    // ignore storage errors
  }
}

export function normalizeCodeClient(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
}

export function formatCodeClient(raw: string): string {
  const clean = normalizeCodeClient(raw);
  return clean.length > 3 ? `${clean.slice(0, 3)}-${clean.slice(3)}` : clean;
}

export interface RoomApiResponse {
  room: RoomState;
  role: PlayerRole;
}

async function parseError(res: Response): Promise<Error> {
  try {
    const body = (await res.json()) as { error?: string };
    return new Error(body.error || `Request failed (${res.status})`);
  } catch {
    return new Error(`Request failed (${res.status})`);
  }
}

export async function createRoom(params: {
  timeControl: TimeControlId;
  colorPreference: PieceColor | "random";
  playerName?: string;
  clientId?: string;
}): Promise<RoomApiResponse> {
  const res = await fetch("/api/rooms", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...params,
      clientId: params.clientId ?? getOrCreateClientId(),
    }),
  });
  if (!res.ok) throw await parseError(res);
  return res.json() as Promise<RoomApiResponse>;
}

export async function fetchRoom(
  code: string,
  options?: { clientId?: string; sinceVersion?: number }
): Promise<RoomApiResponse | null> {
  const qs = new URLSearchParams();
  if (options?.clientId) qs.set("clientId", options.clientId);
  if (options?.sinceVersion !== undefined) {
    qs.set("sinceVersion", String(options.sinceVersion));
  }
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  const res = await fetch(`/api/rooms/${normalizeCodeClient(code)}${suffix}`, {
    cache: "no-store",
  });
  if (res.status === 304) return null;
  if (!res.ok) throw await parseError(res);
  const data = (await res.json()) as RoomApiResponse & { unchanged?: boolean };
  if (data.unchanged) return null;
  return { room: data.room, role: data.role };
}

export async function joinRoom(
  code: string,
  options?: { playerName?: string; clientId?: string }
): Promise<RoomApiResponse> {
  const res = await fetch(`/api/rooms/${normalizeCodeClient(code)}/join`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      clientId: options?.clientId ?? getOrCreateClientId(),
      playerName: options?.playerName,
    }),
  });
  if (!res.ok) throw await parseError(res);
  return res.json() as Promise<RoomApiResponse>;
}

export async function submitRoomMove(
  code: string,
  move: {
    from: Square;
    to: Square;
    promotion?: PieceType;
    preferredKillId?: KillId | "random";
    clientId?: string;
  }
): Promise<{ room: RoomState; role?: PlayerRole }> {
  const res = await fetch(`/api/rooms/${normalizeCodeClient(code)}/move`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...move,
      clientId: move.clientId ?? getOrCreateClientId(),
    }),
  });
  if (!res.ok) throw await parseError(res);
  return res.json() as Promise<{ room: RoomState }>;
}

export async function submitRoomAction(
  code: string,
  action: RoomActionType,
  extra?: {
    playerName?: string;
    cutsceneId?: string;
    reaction?: RoomReactionId;
    clientId?: string;
  }
): Promise<{ room: RoomState }> {
  const res = await fetch(`/api/rooms/${normalizeCodeClient(code)}/action`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      action,
      clientId: extra?.clientId ?? getOrCreateClientId(),
      playerName: extra?.playerName,
      cutsceneId: extra?.cutsceneId,
      reaction: extra?.reaction,
    }),
  });
  if (!res.ok) throw await parseError(res);
  return res.json() as Promise<{ room: RoomState }>;
}

export type SyncTransportStatus = "connecting" | "sse" | "polling" | "error";

/**
 * Subscribe to low-latency room updates via SSE (`EventSource`) with automatic
 * adaptive polling fallback if SSE fails or disconnects.
 */
export function subscribeToRoom(
  code: string,
  clientId: string,
  onUpdate: (room: RoomState, role?: PlayerRole) => void,
  onStatus?: (status: SyncTransportStatus) => void
): () => void {
  const cleanCode = normalizeCodeClient(code);
  let closed = false;
  let lastVersion = -1;
  let es: EventSource | null = null;
  let pollTimer: ReturnType<typeof setTimeout> | null = null;
  let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  let sseFailures = 0;

  const stopPolling = () => {
    if (pollTimer !== null) {
      clearTimeout(pollTimer);
      pollTimer = null;
    }
  };

  const stopSse = () => {
    if (es) {
      es.close();
      es = null;
    }
  };

  const schedulePoll = (phase?: RoomState["status"]["phase"]) => {
    stopPolling();
    if (closed) return;
    const hidden = typeof document !== "undefined" && document.hidden;
    const delay = hidden ? 3500 : phase === "playing" ? 500 : 1200;
    pollTimer = setTimeout(async () => {
      if (closed) return;
      try {
        const res = await fetchRoom(cleanCode, {
          clientId,
          sinceVersion: lastVersion >= 0 ? lastVersion : undefined,
        });
        if (res && res.room.version >= lastVersion) {
          lastVersion = res.room.version;
          onUpdate(res.room, res.role);
          schedulePoll(res.room.status.phase);
          return;
        }
      } catch {
        onStatus?.("error");
      }
      schedulePoll(phase);
    }, delay);
  };

  const startPollingFallback = () => {
    stopSse();
    onStatus?.("polling");
    schedulePoll();
  };

  const connectSse = () => {
    if (closed || typeof EventSource === "undefined") {
      startPollingFallback();
      return;
    }
    stopPolling();
    onStatus?.("connecting");

    const url = `/api/rooms/${cleanCode}/stream?clientId=${encodeURIComponent(
      clientId
    )}&sinceVersion=${lastVersion}`;
    es = new EventSource(url);

    es.addEventListener("room", (evt) => {
      sseFailures = 0;
      onStatus?.("sse");
      try {
        const payload = JSON.parse((evt as MessageEvent<string>).data) as {
          room: RoomState;
          role?: PlayerRole;
        };
        if (payload.room && payload.room.version >= lastVersion) {
          lastVersion = payload.room.version;
          onUpdate(payload.room, payload.role);
        }
      } catch {
        // ignore malformed frame
      }
    });

    es.addEventListener("close_stream", () => {
      if (closed) return;
      stopSse();
      connectSse();
    });

    es.onerror = () => {
      if (closed) return;
      sseFailures += 1;
      stopSse();
      if (sseFailures >= 3) {
        startPollingFallback();
      } else {
        onStatus?.("polling");
        pollTimer = setTimeout(() => connectSse(), 800 * sseFailures);
      }
    };
  };

  const syncNowAndReconnect = () => {
    if (closed) return;
    void fetchRoom(cleanCode, {
      clientId,
      sinceVersion: lastVersion >= 0 ? lastVersion : undefined,
    })
      .then((res) => {
        if (!closed && res && res.room.version >= lastVersion) {
          lastVersion = res.room.version;
          onUpdate(res.room, res.role);
        }
      })
      .catch(() => {
        // ignore transient sync failure on wakeup
      });

    if (!es || es.readyState === EventSource.CLOSED) {
      sseFailures = 0;
      connectSse();
    }
  };

  const handleVisibilityChange = () => {
    if (typeof document !== "undefined" && !document.hidden) {
      syncNowAndReconnect();
    }
  };

  const handleOnline = () => {
    syncNowAndReconnect();
  };

  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", handleVisibilityChange);
  }
  if (typeof window !== "undefined") {
    window.addEventListener("online", handleOnline);
  }

  // Keep player/spectator heartbeat fresh even while SSE stays open
  heartbeatTimer = setInterval(() => {
    if (closed) return;
    void fetchRoom(cleanCode, { clientId, sinceVersion: lastVersion }).catch(() => {
      // ignore transient heartbeat failure
    });
  }, 10_000);

  connectSse();

  return () => {
    closed = true;
    stopSse();
    stopPolling();
    if (heartbeatTimer !== null) clearInterval(heartbeatTimer);
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    }
    if (typeof window !== "undefined") {
      window.removeEventListener("online", handleOnline);
    }
  };
}
