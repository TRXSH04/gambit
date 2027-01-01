import { describe, expect, it } from "vitest";
import {
  applyRoomAction,
  applyRoomMove,
  createRoom,
  getRoomState,
  joinRoom,
  normalizeRoomCode,
  registerMatchCompletionListener,
  syncClocks,
} from "./roomStore";
import { ALL_KILL_IDS, KILLS_BY_PIECE, KILL_CATALOG } from "@/types/kill";
import type { MatchCompletionEvent } from "@/types/chess";

describe("kill catalog contract", () => {
  it("contains all 24 unique kills with valid durations", () => {
    expect(ALL_KILL_IDS.length).toBe(24);
    for (const id of ALL_KILL_IDS) {
      const meta = KILL_CATALOG[id];
      expect(meta.id).toBe(id);
      expect(meta.durationSec).toBeGreaterThanOrEqual(3.5);
      expect(meta.durationSec).toBeLessThanOrEqual(5.2);
    }
    expect(KILLS_BY_PIECE.p.length).toBe(5);
    expect(KILLS_BY_PIECE.r.length).toBe(4);
    expect(KILLS_BY_PIECE.n.length).toBe(4);
    expect(KILLS_BY_PIECE.b.length).toBe(2);
    expect(KILLS_BY_PIECE.q.length).toBe(4);
    expect(KILLS_BY_PIECE.k.length).toBe(2);
  });
});

describe("roomStore", () => {
  it("creates, joins, auto-spectates, validates moves, pauses cutscene clocks, and swaps colors on rematch", async () => {
    const completions: MatchCompletionEvent[] = [];
    const off = registerMatchCompletionListener((e) => {
      completions.push(e);
    });

    try {
      const created = await createRoom({
        timeControl: "3+2",
        colorPreference: "w",
        playerName: "Alice",
        clientId: "alice-1",
      });
      expect(created.role).toBe("w");
      expect(created.room.code).toMatch(/^[A-Z0-9]{3}-[A-Z0-9]{3}$/);
      expect(normalizeRoomCode(created.room.code)).toHaveLength(6);

      const joined = await joinRoom(created.room.code.toLowerCase().replace("-", ""), {
        clientId: "bob-1",
        playerName: "Bob",
      });
      expect(joined.role).toBe("b");
      expect(joined.room.status.phase).toBe("playing");

      const spec = await joinRoom(created.room.code, {
        clientId: "spec-1",
        playerName: "Watcher",
      });
      expect(spec.role).toBe("spectator");
      expect(spec.room.spectatorCount).toBe(1);

      // Illegal move rejected
      await expect(
        applyRoomMove(created.room.code, {
          clientId: "alice-1",
          from: "e2",
          to: "e5",
        })
      ).rejects.toThrow(/Illegal/i);

      // Spectator move rejected
      await expect(
        applyRoomMove(created.room.code, {
          clientId: "spec-1",
          from: "e2",
          to: "e4",
        })
      ).rejects.toThrow(/Spectator/i);

      // Play into a capture with preferredKillId
      await applyRoomMove(created.room.code, {
        clientId: "alice-1",
        from: "e2",
        to: "e4",
      });
      await applyRoomMove(created.room.code, {
        clientId: "bob-1",
        from: "d7",
        to: "d5",
      });
      const captureRes = await applyRoomMove(created.room.code, {
        clientId: "alice-1",
        from: "e4",
        to: "d5",
        preferredKillId: "pawn_bonk",
      });

      expect(captureRes.cutscene).not.toBeNull();
      expect(captureRes.cutscene?.killId).toBe("pawn_bonk");
      expect(captureRes.room.clocks.clockPausedUntil).not.toBeNull();

      // Verify cutscene pause charges 0ms
      const pausedState = captureRes.room;
      const beforeW = pausedState.clocks.w!;
      const beforeB = pausedState.clocks.b!;
      const simRoom = {
        ...pausedState,
        matchId: "m1",
        spectators: {},
        completionEmittedForMatchId: null,
        clocks: { ...pausedState.clocks },
      };
      // Mid-cutscene check: zero time lost
      syncClocks(simRoom, pausedState.clocks.lastTickAt + 2000);
      expect(simRoom.clocks.w).toBe(beforeW);
      expect(simRoom.clocks.b).toBe(beforeB);

      // Resuming early via cutscene_done from both players clears pause
      await applyRoomAction(created.room.code, {
        clientId: "alice-1",
        action: "cutscene_done",
        cutsceneId: captureRes.cutscene!.id,
      });
      const resumed = await applyRoomAction(created.room.code, {
        clientId: "bob-1",
        action: "cutscene_done",
        cutsceneId: captureRes.cutscene!.id,
      });
      expect(resumed.clocks.clockPausedUntil).toBeNull();
      expect(resumed.activeCutscene).toBeNull();

      // Resign updates sessionScore & emits MatchCompletionEvent
      const ended = await applyRoomAction(created.room.code, {
        clientId: "bob-1",
        action: "resign",
      });
      expect(ended.status.phase).toBe("ended");
      expect(ended.status.winner).toBe("w");
      expect(ended.sessionScore.slotA).toBe(1);
      expect(ended.sessionScore.slotB).toBe(0);
      expect(ended.sessionScore.gamesPlayed).toBe(1);
      expect(completions).toHaveLength(1);
      expect(completions[0].winner).toBe("w");

      // Rematch swaps colors in the same room and preserves sessionScore
      await applyRoomAction(created.room.code, {
        clientId: "alice-1",
        action: "rematch",
      });
      const rematch = await applyRoomAction(created.room.code, {
        clientId: "bob-1",
        action: "rematch",
      });
      expect(rematch.status.phase).toBe("playing");
      expect(rematch.players.w?.clientId).toBe("bob-1");
      expect(rematch.players.b?.clientId).toBe("alice-1");
      expect(rematch.sessionScore.slotA).toBe(1);
      expect(rematch.sessionScore.gamesPlayed).toBe(1);
      expect(rematch.moves).toHaveLength(0);

      // Presence check keeps alice as black now
      const stateCheck = await getRoomState(created.room.code, {
        clientId: "alice-1",
        touchPresence: true,
      });
      expect(stateCheck.role).toBe("b");

      // Reaction ping broadcasts cleanly, rejects invalid IDs, and rate-limits rapid spam
      await expect(
        applyRoomAction(created.room.code, {
          clientId: "alice-1",
          action: "react",
          reaction: "invalid" as unknown as "skull",
        })
      ).rejects.toThrow(/Invalid reaction/i);

      const reacted = await applyRoomAction(created.room.code, {
        clientId: "alice-1",
        action: "react",
        reaction: "skull",
      });
      expect(reacted.lastReaction?.by).toBe("b");
      expect(reacted.lastReaction?.reaction).toBe("skull");
      const firstRxnId = reacted.lastReaction?.id;

      // Second reaction within 1.5s from same player is silently ignored (rate-limited)
      const spam = await applyRoomAction(created.room.code, {
        clientId: "alice-1",
        action: "react",
        reaction: "fire",
      });
      expect(spam.lastReaction?.id).toBe(firstRxnId);
      expect(spam.lastReaction?.reaction).toBe("skull");

      // Different player can react immediately
      const reply = await applyRoomAction(created.room.code, {
        clientId: "bob-1",
        action: "react",
        reaction: "gg",
      });
      expect(reply.lastReaction?.by).toBe("w");
      expect(reply.lastReaction?.reaction).toBe("gg");
    } finally {
      off();
    }
  });
});
