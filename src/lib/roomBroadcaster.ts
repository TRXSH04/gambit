import type { RoomState } from "@/types/room";
import { RoomError, getRoomState, normalizeRoomCode } from "./roomStore";

const ACTIVE_POLL_INTERVAL_MS = 240;
const IDLE_POLL_INTERVAL_MS = 1200;

const GLOBAL_BROADCASTER_KEY = "__gambit_room_broadcaster__";

interface RoomSubscriber {
  onRoom: (room: RoomState) => void;
  onError?: (err: Error) => void;
}

interface RoomChannel {
  code: string;
  subscribers: Set<RoomSubscriber>;
  timer: ReturnType<typeof setTimeout> | null;
  polling: boolean;
  lastVersion: number;
  currentIntervalMs: number;
}

function getChannels(): Map<string, RoomChannel> {
  const g = globalThis as unknown as Record<
    string,
    Map<string, RoomChannel> | undefined
  >;
  if (!g[GLOBAL_BROADCASTER_KEY]) {
    g[GLOBAL_BROADCASTER_KEY] = new Map<string, RoomChannel>();
  }
  return g[GLOBAL_BROADCASTER_KEY]!;
}

function intervalForPhase(room: RoomState): number {
  return room.status.phase === "playing"
    ? ACTIVE_POLL_INTERVAL_MS
    : IDLE_POLL_INTERVAL_MS;
}

function clearChannelTimer(channel: RoomChannel): void {
  if (channel.timer !== null) {
    clearTimeout(channel.timer);
    channel.timer = null;
  }
}

function destroyChannel(channel: RoomChannel): void {
  clearChannelTimer(channel);
  const channels = getChannels();
  if (channels.get(channel.code) === channel) {
    channels.delete(channel.code);
  }
}

function fanOutRoom(channel: RoomChannel, room: RoomState): void {
  const snapshot = Array.from(channel.subscribers);
  for (const sub of snapshot) {
    try {
      sub.onRoom(room);
    } catch {
      // Never let one subscriber break fan-out for others
    }
  }
}

function fanOutError(channel: RoomChannel, err: Error): void {
  const snapshot = Array.from(channel.subscribers);
  for (const sub of snapshot) {
    try {
      sub.onError?.(err);
    } catch {
      // Never let one subscriber break fan-out for others
    }
  }
}

function schedulePoll(channel: RoomChannel, delayMs: number): void {
  clearChannelTimer(channel);
  if (channel.subscribers.size === 0) {
    destroyChannel(channel);
    return;
  }
  if (getChannels().get(channel.code) !== channel) {
    return;
  }

  channel.timer = setTimeout(() => {
    channel.timer = null;
    void pollChannel(channel);
  }, delayMs);
}

async function pollChannel(channel: RoomChannel): Promise<void> {
  if (channel.polling || channel.subscribers.size === 0) {
    if (channel.subscribers.size === 0) destroyChannel(channel);
    return;
  }
  if (getChannels().get(channel.code) !== channel) {
    return;
  }

  channel.polling = true;
  let fatalNotFound = false;

  try {
    const snapshot = await getRoomState(channel.code, { touchPresence: false });
    if (getChannels().get(channel.code) !== channel || channel.subscribers.size === 0) {
      return;
    }

    if (snapshot.room.version > channel.lastVersion) {
      channel.lastVersion = snapshot.room.version;
      channel.currentIntervalMs = ACTIVE_POLL_INTERVAL_MS;
      fanOutRoom(channel, snapshot.room);
    } else {
      channel.currentIntervalMs = intervalForPhase(snapshot.room);
    }
  } catch (err) {
    if (err instanceof RoomError && err.status === 404) {
      fatalNotFound = true;
      fanOutError(channel, err);
      destroyChannel(channel);
    } else if (err instanceof Error) {
      fanOutError(channel, err);
    }
  } finally {
    channel.polling = false;
    if (!fatalNotFound && channel.subscribers.size > 0 && getChannels().get(channel.code) === channel) {
      schedulePoll(channel, channel.currentIntervalMs);
    } else if (channel.subscribers.size === 0) {
      destroyChannel(channel);
    }
  }
}

/**
 * Subscribe to coalesced per-room updates on this Fluid Compute instance.
 * Multiple concurrent SSE clients for the same room share one Redis poll loop.
 */
export function subscribeRoomBroadcast(
  code: string,
  onRoom: (room: RoomState) => void,
  onError?: (err: Error) => void
): () => void {
  const normalized = normalizeRoomCode(code);
  if (!normalized) {
    return () => {};
  }

  const channels = getChannels();
  let channel = channels.get(normalized);
  if (!channel) {
    channel = {
      code: normalized,
      subscribers: new Set<RoomSubscriber>(),
      timer: null,
      polling: false,
      lastVersion: -1,
      currentIntervalMs: ACTIVE_POLL_INTERVAL_MS,
    };
    channels.set(normalized, channel);
  }

  const subscriber: RoomSubscriber = { onRoom, onError };
  channel.subscribers.add(subscriber);

  if (channel.timer === null && !channel.polling) {
    schedulePoll(channel, channel.currentIntervalMs);
  }

  let unsubscribed = false;
  return () => {
    if (unsubscribed) return;
    unsubscribed = true;

    const current = channels.get(normalized);
    if (!current) return;

    current.subscribers.delete(subscriber);
    if (current.subscribers.size === 0) {
      destroyChannel(current);
    }
  };
}

/**
 * Immediately fan out a freshly mutated RoomState to all local SSE subscribers
 * on this Fluid Compute instance (<5ms latency, zero extra Redis reads).
 */
export function notifyRoomUpdated(room: RoomState): void {
  const normalized = normalizeRoomCode(room.code);
  if (!normalized) return;

  const channel = getChannels().get(normalized);
  if (!channel || channel.subscribers.size === 0) return;

  if (room.version <= channel.lastVersion) {
    return;
  }

  channel.lastVersion = room.version;
  channel.currentIntervalMs = ACTIVE_POLL_INTERVAL_MS;
  fanOutRoom(channel, room);

  if (!channel.polling) {
    schedulePoll(channel, ACTIVE_POLL_INTERVAL_MS);
  }
}
