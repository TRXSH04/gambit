import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RoomState } from "@/types/room";

const mockGetRoomState = vi.fn();

vi.mock("./roomStore", () => {
  class MockRoomError extends Error {
    status: number;
    constructor(message: string, status = 400) {
      super(message);
      this.name = "RoomError";
      this.status = status;
    }
  }
  return {
    RoomError: MockRoomError,
    getRoomState: (...args: unknown[]) => mockGetRoomState(...args),
    normalizeRoomCode: (raw: string) =>
      raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6),
  };
});

import { notifyRoomUpdated, subscribeRoomBroadcast } from "./roomBroadcaster";
import { RoomError } from "./roomStore";

function makeRoom(
  code: string,
  version: number,
  phase: "waiting" | "playing" | "ended" = "playing"
): RoomState {
  return {
    code,
    version,
    createdAt: 1,
    updatedAt: version,
    timeControl: "5+0",
    fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
    status: {
      phase,
      turn: "w",
      inCheck: false,
      winner: null,
      reason: null,
    },
    moves: [],
    captured: { w: [], b: [], materialDelta: 0 },
    lastMove: null,
    activeCutscene: null,
    players: { w: null, b: null },
    spectatorCount: 0,
    drawOfferBy: null,
    rematchOfferBy: null,
    sessionScore: { slotA: 0, slotB: 0, draws: 0, gamesPlayed: 0 },
    clocks: {
      initialMs: 300_000,
      incrementMs: 0,
      w: 300_000,
      b: 300_000,
      running: false,
      activeColor: null,
      lastTickAt: 1,
      clockPausedUntil: null,
      cutsceneDoneBy: [],
    },
  };
}

describe("roomBroadcaster", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mockGetRoomState.mockReset();
    const g = globalThis as unknown as Record<string, Map<string, unknown> | undefined>;
    g.__gambit_room_broadcaster__?.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
    const g = globalThis as unknown as Record<string, Map<string, unknown> | undefined>;
    g.__gambit_room_broadcaster__?.clear();
  });

  it("coalesces N subscribers into a single Redis poll loop and cleans up at 0", async () => {
    mockGetRoomState.mockResolvedValue({ room: makeRoom("ABC-234", 1, "playing"), role: "spectator" });

    const sub1 = vi.fn();
    const sub2 = vi.fn();
    const sub3 = vi.fn();

    const u1 = subscribeRoomBroadcast("abc-234", sub1);
    const u2 = subscribeRoomBroadcast("ABC234", sub2);
    const u3 = subscribeRoomBroadcast("ABC-234", sub3);

    await vi.advanceTimersByTimeAsync(240);
    expect(mockGetRoomState).toHaveBeenCalledTimes(1);
    expect(sub1).toHaveBeenCalledTimes(1);
    expect(sub2).toHaveBeenCalledTimes(1);
    expect(sub3).toHaveBeenCalledTimes(1);

    // Unsubscribe all — channel and timers must be cleaned up
    u1();
    u2();
    u3();

    const g = globalThis as unknown as Record<string, Map<string, unknown> | undefined>;
    expect(g.__gambit_room_broadcaster__?.size ?? 0).toBe(0);

    await vi.advanceTimersByTimeAsync(5000);
    expect(mockGetRoomState).toHaveBeenCalledTimes(1);
  });

  it("adapts polling interval between 240ms (playing) and 1200ms (waiting/ended) and resets on update", async () => {
    mockGetRoomState.mockResolvedValue({ room: makeRoom("XYZ-789", 1, "waiting"), role: "spectator" });
    const sub = vi.fn();
    const unsub = subscribeRoomBroadcast("XYZ-789", sub);

    // First poll at 240ms sees version 1 (waiting) — resets interval to 240ms on update
    await vi.advanceTimersByTimeAsync(240);
    expect(mockGetRoomState).toHaveBeenCalledTimes(1);
    expect(sub).toHaveBeenCalledTimes(1);

    // Second poll at +240ms sees unchanged version 1 (waiting) — settles to 1200ms
    await vi.advanceTimersByTimeAsync(240);
    expect(mockGetRoomState).toHaveBeenCalledTimes(2);

    // Should NOT poll at +240ms, +480ms, +1000ms
    await vi.advanceTimersByTimeAsync(1100);
    expect(mockGetRoomState).toHaveBeenCalledTimes(2);

    // Polls at +1200ms
    await vi.advanceTimersByTimeAsync(100);
    expect(mockGetRoomState).toHaveBeenCalledTimes(3);

    // notifyRoomUpdated fans out immediately (0 extra reads) and resets timer to 240ms
    notifyRoomUpdated(makeRoom("XYZ-789", 2, "playing"));
    expect(sub).toHaveBeenCalledTimes(2);
    expect(sub).toHaveBeenLastCalledWith(expect.objectContaining({ version: 2 }));
    expect(mockGetRoomState).toHaveBeenCalledTimes(3);

    await vi.advanceTimersByTimeAsync(240);
    expect(mockGetRoomState).toHaveBeenCalledTimes(4);

    unsub();
  });

  it("rejects stale versions and destroys channel on 404", async () => {
    const sub = vi.fn();
    const onError = vi.fn();
    const unsub = subscribeRoomBroadcast("QWE-456", sub, onError);

    notifyRoomUpdated(makeRoom("QWE-456", 5, "playing"));
    expect(sub).toHaveBeenCalledTimes(1);

    // Stale poll result (v4 < v5) must be ignored
    mockGetRoomState.mockResolvedValueOnce({ room: makeRoom("QWE-456", 4, "playing"), role: "spectator" });
    await vi.advanceTimersByTimeAsync(240);
    expect(sub).toHaveBeenCalledTimes(1);

    // 404 notifies subscribers and stops channel
    mockGetRoomState.mockRejectedValueOnce(new RoomError("Room not found", 404));
    await vi.advanceTimersByTimeAsync(240);
    expect(onError).toHaveBeenCalledTimes(1);

    const g = globalThis as unknown as Record<string, Map<string, unknown> | undefined>;
    expect(g.__gambit_room_broadcaster__?.size ?? 0).toBe(0);

    unsub();
  });
});
