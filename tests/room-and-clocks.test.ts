import { Chess } from "chess.js";
import { describe, expect, it } from "vitest";
import {
  applyRoomAction,
  applyRoomMove,
  createRoom,
  getRoomState,
  joinRoom,
  normalizeRoomCode,
  registerMatchCompletionListener,
  selectKillId,
  syncClocks,
} from "@/lib/roomStore";
import type { MatchCompletionEvent } from "@/types/chess";
import type { KillId } from "@/types/kill";

async function startTwoPlayerRoom(timeControl: "untimed" | "3+2" | "5+0" | "10+0" = "5+0") {
  const created = await createRoom({
    timeControl,
    colorPreference: "w",
    playerName: "Alice",
    clientId: `alice_${Math.random().toString(36).slice(2, 8)}`,
  });
  const aliceId = created.room.players.w!.clientId;
  const bobId = `bob_${Math.random().toString(36).slice(2, 8)}`;
  const joined = await joinRoom(created.room.code, {
    clientId: bobId,
    playerName: "Bob",
  });
  return {
    code: created.room.code,
    aliceId,
    bobId,
    initialRoom: joined.room,
  };
}

describe("room-and-clocks: authoritative chess validation", () => {
  it("normalizes room codes and formats them as XXX-XXX", async () => {
    const created = await createRoom({
      timeControl: "3+2",
      colorPreference: "w",
      playerName: "Host",
      clientId: `host_${Math.random().toString(36).slice(2, 8)}`,
    });
    expect(created.room.code).toMatch(/^[A-Z0-9]{3}-[A-Z0-9]{3}$/);
    const rawLower = created.room.code.toLowerCase().replace("-", "");
    expect(normalizeRoomCode(rawLower)).toHaveLength(6);

    const fetched = await getRoomState(rawLower);
    expect(fetched.room.code).toBe(created.room.code);
  });

  it("accepts legal moves, rejects illegal moves, and rejects wrong-turn moves", async () => {
    const { code, aliceId, bobId } = await startTwoPlayerRoom("5+0");

    // Wrong turn: Black tries to move first
    await expect(
      applyRoomMove(code, { clientId: bobId, from: "e7", to: "e5" })
    ).rejects.toThrow(/Not your turn/i);

    // Illegal move: White pawn jumps 3 squares
    await expect(
      applyRoomMove(code, { clientId: aliceId, from: "e2", to: "e5" })
    ).rejects.toThrow(/Illegal/i);

    // Legal move succeeds and advances FEN & turn
    const res1 = await applyRoomMove(code, {
      clientId: aliceId,
      from: "e2",
      to: "e4",
    });
    expect(res1.move.san).toBe("e4");
    expect(res1.cutscene).toBeNull();
    expect(res1.room.status.turn).toBe("b");
    expect(res1.room.moves).toHaveLength(1);
    expect(res1.room.lastMove).toEqual({ from: "e2", to: "e4" });

    // Wrong turn: White tries to move twice in a row
    await expect(
      applyRoomMove(code, { clientId: aliceId, from: "d2", to: "d4" })
    ).rejects.toThrow(/Not your turn/i);

    // Verify FEN is authoritative
    const verify = new Chess(res1.room.fen);
    expect(verify.turn()).toBe("b");
    expect(verify.get("e4")?.type).toBe("p");
  });
});

describe("room-and-clocks: deterministic killId assignment", () => {
  it("honors valid preferredKillId and rejects mismatched piece killId", () => {
    const valid = selectKillId({
      piece: "b",
      captured: "p",
      preferredKillId: "bishop_360_noscope",
    });
    expect(valid).toEqual({ killId: "bishop_360_noscope" });

    // Asking for a queen kill on a pawn should fall back to a valid pawn kill
    const mismatched = selectKillId({
      piece: "p",
      captured: "p",
      preferredKillId: "queen_orbital_laser",
    });
    expect(mismatched).not.toBeNull();
    const pawnKills: KillId[] = [
      "pawn_dropkick",
      "pawn_bat",
      "pawn_glock",
      "pawn_grenade",
      "pawn_bonk",
    ];
    expect(pawnKills).toContain(mismatched!.killId);
  });

  it("assigns special_en_passant, special_promotion, and special_checkmate properly", async () => {
    // Direct selector checks
    expect(
      selectKillId({ piece: "p", captured: "p", isEnPassant: true })
    ).toEqual({ killId: "special_en_passant", specialType: "en_passant" });
    expect(
      selectKillId({ piece: "p", promotion: "q" })
    ).toEqual({ killId: "special_promotion", specialType: "promotion" });
    expect(
      selectKillId({ piece: "q", captured: "p", isCheckmate: true })
    ).toEqual({ killId: "special_checkmate", specialType: "checkmate" });

    // Live room en passant sequence: 1. e4 a6 2. e5 d5 3. exd6
    const ep = await startTwoPlayerRoom("untimed");
    await applyRoomMove(ep.code, { clientId: ep.aliceId, from: "e2", to: "e4" });
    await applyRoomMove(ep.code, { clientId: ep.bobId, from: "a7", to: "a6" });
    await applyRoomMove(ep.code, { clientId: ep.aliceId, from: "e4", to: "e5" });
    await applyRoomMove(ep.code, { clientId: ep.bobId, from: "d7", to: "d5" });
    const epCapture = await applyRoomMove(ep.code, {
      clientId: ep.aliceId,
      from: "e5",
      to: "d6",
      preferredKillId: "pawn_bonk",
    });
    expect(epCapture.move.isEnPassant).toBe(true);
    expect(epCapture.cutscene?.killId).toBe("special_en_passant");
    expect(epCapture.cutscene?.specialType).toBe("en_passant");

    // Live room Fool's Mate -> special_checkmate
    const mate = await startTwoPlayerRoom("untimed");
    await applyRoomMove(mate.code, { clientId: mate.aliceId, from: "f2", to: "f3" });
    await applyRoomMove(mate.code, { clientId: mate.bobId, from: "e7", to: "e5" });
    await applyRoomMove(mate.code, { clientId: mate.aliceId, from: "g2", to: "g4" });
    const checkmate = await applyRoomMove(mate.code, {
      clientId: mate.bobId,
      from: "d8",
      to: "h4",
    });
    expect(checkmate.move.isCheckmate).toBe(true);
    expect(checkmate.cutscene?.killId).toBe("special_checkmate");
    expect(checkmate.cutscene?.specialType).toBe("checkmate");
    expect(checkmate.room.status.phase).toBe("ended");
    expect(checkmate.room.status.winner).toBe("b");
    expect(checkmate.room.status.reason).toBe("checkmate");
  });

  it("triggers special_promotion in a real room game", async () => {
    const promo = await startTwoPlayerRoom("untimed");
    const moves: Array<[string, string, string, string?]> = [
      ["a", "a2", "a4"],
      ["b", "b7", "b5"],
      ["a", "a4", "b5"],
      ["b", "a7", "a6"],
      ["a", "b5", "a6"],
      ["b", "c7", "c6"],
      ["a", "a6", "a7"],
      ["b", "d7", "d6"],
      ["a", "a7", "b8", "q"],
    ];
    let last;
    for (const [who, from, to, promotion] of moves) {
      last = await applyRoomMove(promo.code, {
        clientId: who === "a" ? promo.aliceId : promo.bobId,
        from: from as never,
        to: to as never,
        promotion: promotion as never,
      });
    }
    expect(last?.move.promotion).toBe("q");
    expect(last?.cutscene?.killId).toBe("special_promotion");
    expect(last?.cutscene?.specialType).toBe("promotion");
    expect(last?.cutscene?.promotedTo).toBe("q");
  });
});

describe("room-and-clocks: cutscene clock pause and resume", () => {
  it("charges 0ms while paused during cutscene and resumes cleanly on cutscene_done or expiry", async () => {
    const { code, aliceId, bobId } = await startTwoPlayerRoom("3+2");
    await applyRoomMove(code, { clientId: aliceId, from: "e2", to: "e4" });
    await applyRoomMove(code, { clientId: bobId, from: "d7", to: "d5" });

    const capture = await applyRoomMove(code, {
      clientId: aliceId,
      from: "e4",
      to: "d5",
      preferredKillId: "pawn_glock",
    });
    expect(capture.cutscene?.killId).toBe("pawn_glock");
    expect(capture.room.clocks.clockPausedUntil).not.toBeNull();
    expect(capture.room.clocks.running).toBe(true);
    expect(capture.room.clocks.activeColor).toBe("b");

    const pausedAt = capture.room.clocks.lastTickAt;
    const pauseUntil = capture.room.clocks.clockPausedUntil!;
    const beforeW = capture.room.clocks.w!;
    const beforeB = capture.room.clocks.b!;

    // Simulate natural expiry: 0ms charged during pause, only post-expiry ms deducted
    const simExpiry = {
      ...capture.room,
      matchId: "sim-expiry",
      spectators: {},
      completionEmittedForMatchId: null,
      clocks: { ...capture.room.clocks },
    };

    // Mid-cutscene: 0ms charged
    const midChanged = syncClocks(simExpiry, pausedAt + 2500);
    expect(midChanged).toBe(false);
    expect(simExpiry.clocks.w).toBe(beforeW);
    expect(simExpiry.clocks.b).toBe(beforeB);
    expect(simExpiry.clocks.clockPausedUntil).toBe(pauseUntil);

    // Exactly at expiry: pause clears, 0ms charged
    const exactChanged = syncClocks(simExpiry, pauseUntil);
    expect(exactChanged).toBe(true);
    expect(simExpiry.clocks.clockPausedUntil).toBeNull();
    expect(simExpiry.activeCutscene).toBeNull();
    expect(simExpiry.clocks.b).toBe(beforeB);

    // 1000ms after expiry: exactly 1000ms deducted from active player (Black)
    syncClocks(simExpiry, pauseUntil + 1000);
    expect(simExpiry.clocks.b).toBe(beforeB - 1000);
    expect(simExpiry.clocks.w).toBe(beforeW);

    // Early resume when BOTH connected players send cutscene_done
    const afterOne = await applyRoomAction(code, {
      clientId: aliceId,
      action: "cutscene_done",
      cutsceneId: capture.cutscene!.id,
    });
    expect(afterOne.clocks.clockPausedUntil).not.toBeNull();

    const afterBoth = await applyRoomAction(code, {
      clientId: bobId,
      action: "cutscene_done",
      cutsceneId: capture.cutscene!.id,
    });
    expect(afterBoth.clocks.clockPausedUntil).toBeNull();
    expect(afterBoth.activeCutscene).toBeNull();
    expect(afterBoth.clocks.cutsceneDoneBy).toEqual([]);
  });
});

describe("room-and-clocks: spectators, draws, resign, rematch & sessionScore", () => {
  it("auto-joins extra clients as spectators and tracks live spectator count", async () => {
    const { code } = await startTwoPlayerRoom("5+0");
    const s1 = await joinRoom(code, { clientId: "spec_a", playerName: "Viewer A" });
    expect(s1.role).toBe("spectator");
    expect(s1.room.spectatorCount).toBe(1);

    const s2 = await joinRoom(code, { clientId: "spec_b", playerName: "Viewer B" });
    expect(s2.role).toBe("spectator");
    expect(s2.room.spectatorCount).toBe(2);

    // Spectators cannot move or resign
    await expect(
      applyRoomMove(code, { clientId: "spec_a", from: "e2", to: "e4" })
    ).rejects.toThrow(/Spectator/i);
    await expect(
      applyRoomAction(code, { clientId: "spec_a", action: "resign" })
    ).rejects.toThrow(/seated players/i);
  });

  it("handles offer draw, decline draw, accept draw, resign, and rematch color swap with persistent sessionScore", async () => {
    const events: MatchCompletionEvent[] = [];
    const unsubscribe = registerMatchCompletionListener((e) => {
      events.push(e);
    });

    try {
      const { code, aliceId, bobId } = await startTwoPlayerRoom("5+0");

      // Game 1: Draw offer & decline
      const offered = await applyRoomAction(code, {
        clientId: aliceId,
        action: "offer_draw",
      });
      expect(offered.drawOfferBy).toBe("w");

      // Offerer cannot accept own draw
      await expect(
        applyRoomAction(code, { clientId: aliceId, action: "accept_draw" })
      ).rejects.toThrow(/No draw offer/i);

      const declined = await applyRoomAction(code, {
        clientId: bobId,
        action: "decline_draw",
      });
      expect(declined.drawOfferBy).toBeNull();
      expect(declined.status.phase).toBe("playing");

      // Offer & accept draw
      await applyRoomAction(code, { clientId: bobId, action: "offer_draw" });
      const drawn = await applyRoomAction(code, {
        clientId: aliceId,
        action: "accept_draw",
      });
      expect(drawn.status.phase).toBe("ended");
      expect(drawn.status.winner).toBe("draw");
      expect(drawn.status.reason).toBe("draw_agreement");
      expect(drawn.sessionScore).toEqual({
        slotA: 0,
        slotB: 0,
        draws: 1,
        gamesPlayed: 1,
      });

      // Rematch 1 -> swaps colors (Bob is now White, Alice is now Black)
      const r1a = await applyRoomAction(code, { clientId: aliceId, action: "rematch" });
      expect(r1a.rematchOfferBy).toBe("w");
      expect(r1a.status.phase).toBe("ended");

      const r1b = await applyRoomAction(code, { clientId: bobId, action: "rematch" });
      expect(r1b.status.phase).toBe("playing");
      expect(r1b.players.w?.clientId).toBe(bobId);
      expect(r1b.players.b?.clientId).toBe(aliceId);
      expect(r1b.sessionScore).toEqual({
        slotA: 0,
        slotB: 0,
        draws: 1,
        gamesPlayed: 1,
      });

      // Game 2: Alice (now Black) resigns -> Bob (slotB) wins
      const g2End = await applyRoomAction(code, { clientId: aliceId, action: "resign" });
      expect(g2End.status.winner).toBe("w");
      expect(g2End.status.reason).toBe("resignation");
      expect(g2End.sessionScore).toEqual({
        slotA: 0,
        slotB: 1,
        draws: 1,
        gamesPlayed: 2,
      });

      // Rematch 2 -> swaps back (Alice is White again)
      await applyRoomAction(code, { clientId: bobId, action: "rematch" });
      const r2 = await applyRoomAction(code, { clientId: aliceId, action: "rematch" });
      expect(r2.players.w?.clientId).toBe(aliceId);
      expect(r2.players.b?.clientId).toBe(bobId);
      expect(r2.sessionScore.slotB).toBe(1);
      expect(r2.sessionScore.gamesPlayed).toBe(2);
      expect(events).toHaveLength(2);
    } finally {
      unsubscribe();
    }
  });
});
