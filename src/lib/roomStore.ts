import crypto from "node:crypto";
import { Chess } from "chess.js";
import {
  TIME_CONTROLS,
  computeCapturedState,
  type GameResultReason,
  type MatchCompletionEvent,
  type MoveRecord,
  type PieceColor,
  type PieceType,
  type Square,
  type TimeControlId,
} from "@/types/chess";
import {
  KILL_CATALOG,
  KILLS_BY_PIECE,
  formatKillFeedText,
  isKillId,
  isKillValidForPiece,
  type CutsceneRequest,
  type KillId,
  type SpecialKillType,
} from "@/types/kill";
import {
  ROOM_REACTIONS,
  type CreateRoomRequest,
  type JoinRoomRequest,
  type PlayerRole,
  type RoomActionRequest,
  type RoomMoveRequest,
  type RoomPlayer,
  type RoomReactionId,
  type RoomState,
} from "@/types/room";
import { computeKillModifier } from "./killModifiers";
import { getJson, setJson } from "./storage";

const ROOM_TTL_SECONDS = 60 * 60 * 12; // 12h
const SPECTATOR_TTL_MS = 20_000;
const PLAYER_CONNECTED_TTL_MS = 35_000;
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

interface StoredRoom extends Omit<RoomState, "spectatorCount"> {
  matchId: string;
  spectators: Record<string, number>;
  completionEmittedForMatchId: string | null;
}

export type MatchCompletionListener = (
  event: MatchCompletionEvent
) => void | Promise<void>;

const completionListeners = new Set<MatchCompletionListener>();

/** Clean Phase 2 Elo hook: register a listener for finalized matches */
export function registerMatchCompletionListener(
  listener: MatchCompletionListener
): () => void {
  completionListeners.add(listener);
  return () => completionListeners.delete(listener);
}

function emitMatchCompletion(event: MatchCompletionEvent): void {
  for (const listener of completionListeners) {
    try {
      void listener(event);
    } catch {
      // Never let downstream analytics listeners break gameplay
    }
  }
}

export class RoomError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "RoomError";
    this.status = status;
  }
}

/** Normalize user input to raw 6-char uppercase alphanumeric code */
export function normalizeRoomCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
}

/** Format raw 6-char code as XXX-XXX for display */
export function formatRoomCode(raw: string): string {
  const clean = normalizeRoomCode(raw);
  if (clean.length <= 3) return clean;
  return `${clean.slice(0, 3)}-${clean.slice(3, 6)}`;
}

function roomKey(rawCode: string): string {
  return `gambit:room:${normalizeRoomCode(rawCode)}`;
}

function generateRoomCode(): string {
  const bytes = crypto.randomBytes(6);
  let raw = "";
  for (let i = 0; i < 6; i++) {
    raw += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return `${raw.slice(0, 3)}-${raw.slice(3, 6)}`;
}

function generateId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString("hex")}`;
}

function sanitizeName(name: string | undefined, fallback: string): string {
  const trimmed = (name ?? "").trim().replace(/\s+/g, " ").slice(0, 24);
  return trimmed.length > 0 ? trimmed : fallback;
}

function isValidTimeControl(value: unknown): value is TimeControlId {
  return typeof value === "string" && value in TIME_CONTROLS;
}

function toPublicRoom(room: StoredRoom, now = Date.now()): RoomState {
  let activeSpectators = 0;
  for (const seenAt of Object.values(room.spectators)) {
    if (now - seenAt <= SPECTATOR_TTL_MS) {
      activeSpectators++;
    }
  }

  const mapPlayer = (p: RoomPlayer | null): RoomPlayer | null => {
    if (!p) return null;
    return {
      ...p,
      connected: now - p.lastSeenAt <= PLAYER_CONNECTED_TTL_MS,
    };
  };

  return {
    code: room.code,
    version: room.version,
    createdAt: room.createdAt,
    updatedAt: room.updatedAt,
    timeControl: room.timeControl,
    fen: room.fen,
    status: room.status,
    moves: room.moves,
    captured: room.captured,
    lastMove: room.lastMove,
    activeCutscene: room.activeCutscene,
    lastReaction: room.lastReaction ?? null,
    players: {
      w: mapPlayer(room.players.w),
      b: mapPlayer(room.players.b),
    },
    spectatorCount: activeSpectators,
    drawOfferBy: room.drawOfferBy,
    rematchOfferBy: room.rematchOfferBy,
    sessionScore: room.sessionScore,
    clocks: { ...room.clocks, cutsceneDoneBy: [...room.clocks.cutsceneDoneBy] },
  };
}

function pruneSpectators(room: StoredRoom, now: number): boolean {
  let changed = false;
  for (const [id, ts] of Object.entries(room.spectators)) {
    if (now - ts > SPECTATOR_TTL_MS) {
      delete room.spectators[id];
      changed = true;
    }
  }
  return changed;
}

function findPlayerRole(room: StoredRoom, clientId?: string): PlayerRole | null {
  if (!clientId) return null;
  if (room.players.w?.clientId === clientId) return "w";
  if (room.players.b?.clientId === clientId) return "b";
  return "spectator";
}

function applyMatchEnd(
  room: StoredRoom,
  winner: PieceColor | "draw",
  reason: GameResultReason,
  now: number
): void {
  if (room.status.phase === "ended") return;

  room.status = {
    ...room.status,
    phase: "ended",
    winner,
    reason,
  };
  room.clocks.running = false;
  room.clocks.activeColor = null;
  room.clocks.lastTickAt = now;
  room.drawOfferBy = null;

  // Update head-to-head sessionScore keyed by persistent player slots
  if (winner === "draw") {
    room.sessionScore.draws += 1;
  } else {
    const winningPlayer = room.players[winner];
    if (winningPlayer?.slot === "slotA") {
      room.sessionScore.slotA += 1;
    } else if (winningPlayer?.slot === "slotB") {
      room.sessionScore.slotB += 1;
    }
  }
  room.sessionScore.gamesPlayed += 1;

  // Emit MatchCompletionEvent once per match
  if (
    room.completionEmittedForMatchId !== room.matchId &&
    room.players.w &&
    room.players.b
  ) {
    room.completionEmittedForMatchId = room.matchId;
    emitMatchCompletion({
      matchId: room.matchId,
      roomCode: room.code,
      mode: "play",
      timeControl: room.timeControl,
      whiteClientId: room.players.w.clientId,
      blackClientId: room.players.b.clientId,
      whiteName: room.players.w.name,
      blackName: room.players.b.name,
      winner,
      reason,
      moveCount: room.moves.length,
      finalFen: room.fen,
      completedAt: now,
    });
  }
}

/**
 * Sync clocks while strictly respecting cutscene pauses (`clockPausedUntil`).
 * Time during a cutscene is NEVER deducted from either player's clock.
 */
export function syncClocks(room: StoredRoom, now: number): boolean {
  let changed = false;

  // Clear expired cutscene pause without charging the paused window
  if (room.clocks.clockPausedUntil !== null && now >= room.clocks.clockPausedUntil) {
    const resumeAt = room.clocks.clockPausedUntil;
    room.clocks.clockPausedUntil = null;
    if (room.clocks.lastTickAt < resumeAt) {
      room.clocks.lastTickAt = resumeAt;
    }
    room.clocks.cutsceneDoneBy = [];
    // Clear stale active cutscene so late joiners/reloads don't replay finished kills
    room.activeCutscene = null;
    changed = true;
  }

  if (
    room.status.phase !== "playing" ||
    !room.clocks.running ||
    room.clocks.activeColor === null ||
    room.clocks.initialMs === null
  ) {
    return changed;
  }

  // Currently paused for an active cutscene: do not deduct any time
  if (room.clocks.clockPausedUntil !== null && now < room.clocks.clockPausedUntil) {
    return changed;
  }

  const elapsed = Math.max(0, now - room.clocks.lastTickAt);
  if (elapsed <= 0) return changed;

  const active = room.clocks.activeColor;
  const remaining = room.clocks[active];
  if (remaining === null) return changed;

  const nextRemaining = Math.max(0, remaining - elapsed);
  room.clocks[active] = nextRemaining;
  room.clocks.lastTickAt = now;

  if (nextRemaining === 0) {
    const winner: PieceColor = active === "w" ? "b" : "w";
    applyMatchEnd(room, winner, "timeout", now);
    changed = true;
  }

  return changed;
}

export function selectKillId(params: {
  piece: PieceType;
  captured?: PieceType;
  promotion?: PieceType;
  isEnPassant?: boolean;
  isCheckmate?: boolean;
  preferredKillId?: KillId | "random";
}): { killId: KillId; specialType?: SpecialKillType } | null {
  const { piece, captured, promotion, isEnPassant, isCheckmate, preferredKillId } = params;

  if (isCheckmate) {
    return { killId: "special_checkmate", specialType: "checkmate" };
  }
  if (isEnPassant) {
    return { killId: "special_en_passant", specialType: "en_passant" };
  }
  if (promotion) {
    return { killId: "special_promotion", specialType: "promotion" };
  }
  if (!captured) {
    return null;
  }

  if (
    preferredKillId &&
    preferredKillId !== "random" &&
    isKillId(preferredKillId) &&
    isKillValidForPiece(preferredKillId, piece)
  ) {
    return { killId: preferredKillId };
  }

  const pool = KILLS_BY_PIECE[piece];
  const idx = crypto.randomInt(pool.length);
  return { killId: pool[idx] };
}

async function loadStoredRoom(code: string): Promise<StoredRoom | null> {
  const normalized = normalizeRoomCode(code);
  if (normalized.length !== 6) return null;
  return getJson<StoredRoom>(roomKey(normalized));
}

async function saveStoredRoom(room: StoredRoom): Promise<void> {
  await setJson(roomKey(room.code), room, ROOM_TTL_SECONDS);
}

export async function createRoom(input: CreateRoomRequest): Promise<{
  room: RoomState;
  role: PieceColor;
}> {
  const clientId = (input.clientId ?? "").trim();
  if (!clientId) throw new RoomError("Missing clientId", 400);

  const timeControl: TimeControlId = isValidTimeControl(input.timeControl)
    ? input.timeControl
    : "5+0";
  const tc = TIME_CONTROLS[timeControl];

  const color: PieceColor =
    input.colorPreference === "w" || input.colorPreference === "b"
      ? input.colorPreference
      : crypto.randomInt(2) === 0
      ? "w"
      : "b";

  let code = generateRoomCode();
  for (let attempt = 0; attempt < 5; attempt++) {
    const existing = await loadStoredRoom(code);
    if (!existing) break;
    code = generateRoomCode();
  }

  const now = Date.now();
  const hostName = sanitizeName(input.playerName, "Host");
  const chess = new Chess();

  const hostPlayer: RoomPlayer = {
    clientId,
    slot: "slotA",
    name: hostName,
    color,
    connected: true,
    lastSeenAt: now,
  };

  const room: StoredRoom = {
    code,
    version: 1,
    createdAt: now,
    updatedAt: now,
    matchId: generateId("match"),
    timeControl,
    fen: chess.fen(),
    status: {
      phase: "waiting",
      turn: "w",
      inCheck: false,
      winner: null,
      reason: null,
    },
    moves: [],
    captured: { w: [], b: [], materialDelta: 0 },
    lastMove: null,
    activeCutscene: null,
    lastReaction: null,
    players: {
      w: color === "w" ? hostPlayer : null,
      b: color === "b" ? hostPlayer : null,
    },
    spectators: {},
    drawOfferBy: null,
    rematchOfferBy: null,
    sessionScore: {
      slotA: 0,
      slotB: 0,
      draws: 0,
      gamesPlayed: 0,
    },
    clocks: {
      initialMs: tc.initialMs,
      incrementMs: tc.incrementMs,
      w: tc.initialMs,
      b: tc.initialMs,
      running: false,
      activeColor: null,
      lastTickAt: now,
      clockPausedUntil: null,
      cutsceneDoneBy: [],
    },
    completionEmittedForMatchId: null,
  };

  await saveStoredRoom(room);
  return { room: toPublicRoom(room, now), role: color };
}

export async function getRoomState(
  code: string,
  options?: { clientId?: string; touchPresence?: boolean }
): Promise<{ room: RoomState; role: PlayerRole }> {
  const room = await loadStoredRoom(code);
  if (!room) throw new RoomError("Room not found", 404);

  const now = Date.now();
  let mutated = false;
  let shouldBumpVersion = false;

  if (syncClocks(room, now)) {
    mutated = true;
    shouldBumpVersion = true;
  }

  const clientId = options?.clientId?.trim();
  let role: PlayerRole = "spectator";

  if (clientId) {
    if (room.players.w?.clientId === clientId) {
      role = "w";
      if (options?.touchPresence && now - room.players.w.lastSeenAt > 4000) {
        room.players.w.lastSeenAt = now;
        mutated = true;
      }
    } else if (room.players.b?.clientId === clientId) {
      role = "b";
      if (options?.touchPresence && now - room.players.b.lastSeenAt > 4000) {
        room.players.b.lastSeenAt = now;
        mutated = true;
      }
    } else {
      role = "spectator";
      if (options?.touchPresence) {
        const prev = room.spectators[clientId];
        const prevCount = Object.keys(room.spectators).length;
        room.spectators[clientId] = now;
        const pruned = pruneSpectators(room, now);
        // Only bump room version when spectator joins or count changes
        if (prev === undefined || pruned || prevCount !== Object.keys(room.spectators).length) {
          shouldBumpVersion = true;
        }
        mutated = true;
      }
    }
  }

  if (mutated) {
    if (shouldBumpVersion) {
      room.version += 1;
      room.updatedAt = now;
    }
    await saveStoredRoom(room);
  }

  return { room: toPublicRoom(room, now), role };
}

export async function getRoomVersion(code: string): Promise<number | null> {
  const room = await loadStoredRoom(code);
  return room ? room.version : null;
}

export async function joinRoom(
  code: string,
  input: JoinRoomRequest
): Promise<{ room: RoomState; role: PlayerRole }> {
  const clientId = (input.clientId ?? "").trim();
  if (!clientId) throw new RoomError("Missing clientId", 400);

  const room = await loadStoredRoom(code);
  if (!room) throw new RoomError("Room not found", 404);

  const now = Date.now();
  syncClocks(room, now);

  // Already seated as White or Black?
  if (room.players.w?.clientId === clientId) {
    room.players.w.lastSeenAt = now;
    if (input.playerName) {
      room.players.w.name = sanitizeName(input.playerName, room.players.w.name);
    }
    room.version += 1;
    room.updatedAt = now;
    await saveStoredRoom(room);
    return { room: toPublicRoom(room, now), role: "w" };
  }

  if (room.players.b?.clientId === clientId) {
    room.players.b.lastSeenAt = now;
    if (input.playerName) {
      room.players.b.name = sanitizeName(input.playerName, room.players.b.name);
    }
    room.version += 1;
    room.updatedAt = now;
    await saveStoredRoom(room);
    return { room: toPublicRoom(room, now), role: "b" };
  }

  // Open seat available?
  const openColor: PieceColor | null = !room.players.w
    ? "w"
    : !room.players.b
    ? "b"
    : null;

  if (openColor && room.status.phase === "waiting") {
    const existingOther = openColor === "w" ? room.players.b : room.players.w;
    const slot: "slotA" | "slotB" = existingOther?.slot === "slotA" ? "slotB" : "slotA";

    room.players[openColor] = {
      clientId,
      slot,
      name: sanitizeName(input.playerName, "Friend"),
      color: openColor,
      connected: true,
      lastSeenAt: now,
    };

    room.status.phase = "playing";
    room.clocks.lastTickAt = now;
    // Wait until White plays move 1 before ticking so neither player loses load time
    room.clocks.running = false;
    room.clocks.activeColor = null;

    // Remove from spectator list if they transitioned from spectator
    delete room.spectators[clientId];
    room.version += 1;
    room.updatedAt = now;
    await saveStoredRoom(room);
    return { room: toPublicRoom(room, now), role: openColor };
  }

  // Auto-join as spectator
  room.spectators[clientId] = now;
  pruneSpectators(room, now);
  room.version += 1;
  room.updatedAt = now;
  await saveStoredRoom(room);
  return { room: toPublicRoom(room, now), role: "spectator" };
}

export async function applyRoomMove(
  code: string,
  input: RoomMoveRequest
): Promise<{ room: RoomState; move: MoveRecord; cutscene: CutsceneRequest | null }> {
  const clientId = (input.clientId ?? "").trim();
  if (!clientId) throw new RoomError("Missing clientId", 400);

  const room = await loadStoredRoom(code);
  if (!room) throw new RoomError("Room not found", 404);

  const now = Date.now();
  const clockChanged = syncClocks(room, now);
  if (room.status.phase === "ended") {
    if (clockChanged) {
      room.version += 1;
      room.updatedAt = now;
      await saveStoredRoom(room);
    }
    throw new RoomError("Game has already ended", 409);
  }
  if (room.status.phase !== "playing") {
    throw new RoomError("Waiting for opponent to join", 409);
  }

  const role = findPlayerRole(room, clientId);
  if (role !== "w" && role !== "b") {
    throw new RoomError("Spectators cannot make moves", 403);
  }

  const chess = new Chess(room.fen);
  if (chess.turn() !== role) {
    throw new RoomError("Not your turn", 409);
  }

  let chessMove;
  try {
    chessMove = chess.move({
      from: input.from,
      to: input.to,
      promotion: input.promotion,
    });
  } catch {
    throw new RoomError("Illegal move", 400);
  }
  if (!chessMove) {
    throw new RoomError("Illegal move", 400);
  }

  // Update mover presence
  const mover = room.players[role];
  if (mover) mover.lastSeenAt = now;

  // Apply increment to mover's clock if timed
  if (room.clocks.initialMs !== null) {
    const currentRemaining = room.clocks[role];
    if (currentRemaining !== null && room.moves.length >= 1) {
      room.clocks[role] = currentRemaining + room.clocks.incrementMs;
    }
  }

  const isEnPassant = chessMove.flags.includes("e");
  const isCastling = chessMove.flags.includes("k") || chessMove.flags.includes("q");
  const isCheckmate = chess.isCheckmate();
  const isCheck = chess.isCheck();
  const piece = chessMove.piece as PieceType;
  const captured = chessMove.captured as PieceType | undefined;
  const promotion = chessMove.promotion as PieceType | undefined;

  const killPick = selectKillId({
    piece,
    captured,
    promotion,
    isEnPassant,
    isCheckmate,
    preferredKillId: input.preferredKillId,
  });

  const moveRecord: MoveRecord = {
    ply: room.moves.length + 1,
    san: chessMove.san,
    uci: `${chessMove.from}${chessMove.to}${promotion ?? ""}`,
    from: chessMove.from as Square,
    to: chessMove.to as Square,
    color: role,
    piece,
    captured,
    promotion,
    isEnPassant: isEnPassant || undefined,
    isCastling: isCastling || undefined,
    isCheck: isCheck || undefined,
    isCheckmate: isCheckmate || undefined,
    fenAfter: chess.fen(),
    killId: killPick?.killId,
    timestamp: now,
  };

  let cutscene: CutsceneRequest | null = null;
  if (killPick) {
    const meta = KILL_CATALOG[killPick.killId];
    const victimPiece: PieceType = isCheckmate
      ? "k"
      : captured ?? piece;
    const victimColor: PieceColor =
      killPick.specialType === "promotion" ? role : role === "w" ? "b" : "w";

    const modifierInfo = computeKillModifier(room.moves, {
      color: role,
      attacker: piece,
      captured,
      isCheckmate,
    });

    cutscene = {
      id: generateId("cut"),
      killId: killPick.killId,
      attacker: piece,
      victim: victimPiece,
      fromSquare: chessMove.from as Square,
      toSquare: chessMove.to as Square,
      attackerColor: role,
      victimColor,
      promotedTo: promotion,
      specialType: killPick.specialType,
      feedText: formatKillFeedText(piece, victimPiece, killPick.killId),
      modifier: modifierInfo?.modifier,
      modifierLabel: modifierInfo?.label,
      modifierColor: modifierInfo?.color,
    };

    room.activeCutscene = cutscene;
    // Pause both clocks strictly during the cutscene window
    const durationMs = Math.round(meta.durationSec * 1000);
    room.clocks.clockPausedUntil = now + durationMs;
    room.clocks.cutsceneDoneBy = [];
    room.clocks.lastTickAt = now;
  } else {
    room.activeCutscene = null;
    room.clocks.clockPausedUntil = null;
    room.clocks.cutsceneDoneBy = [];
    room.clocks.lastTickAt = now;
  }

  room.fen = chess.fen();
  room.moves.push(moveRecord);
  room.captured = computeCapturedState(room.moves);
  room.lastMove = { from: moveRecord.from, to: moveRecord.to };
  room.drawOfferBy = null;

  const nextTurn = chess.turn() as PieceColor;
  room.status.turn = nextTurn;
  room.status.inCheck = isCheck;

  if (isCheckmate) {
    applyMatchEnd(room, role, "checkmate", now);
  } else if (chess.isStalemate()) {
    applyMatchEnd(room, "draw", "stalemate", now);
  } else if (chess.isThreefoldRepetition()) {
    applyMatchEnd(room, "draw", "threefold", now);
  } else if (chess.isInsufficientMaterial()) {
    applyMatchEnd(room, "draw", "insufficient", now);
  } else if (chess.isDraw()) {
    applyMatchEnd(room, "draw", "fifty_move", now);
  } else if (room.clocks.initialMs !== null) {
    room.clocks.running = true;
    room.clocks.activeColor = nextTurn;
  }

  room.version += 1;
  room.updatedAt = now;
  await saveStoredRoom(room);

  return { room: toPublicRoom(room, now), move: moveRecord, cutscene };
}

export async function applyRoomAction(
  code: string,
  input: RoomActionRequest
): Promise<RoomState> {
  const clientId = (input.clientId ?? "").trim();
  if (!clientId) throw new RoomError("Missing clientId", 400);

  const room = await loadStoredRoom(code);
  if (!room) throw new RoomError("Room not found", 404);

  const now = Date.now();
  syncClocks(room, now);

  const role = findPlayerRole(room, clientId);
  if (role !== "w" && role !== "b") {
    throw new RoomError("Only seated players can perform room actions", 403);
  }

  const player = room.players[role];
  if (player) player.lastSeenAt = now;

  switch (input.action) {
    case "rename": {
      if (player && input.playerName) {
        player.name = sanitizeName(input.playerName, player.name);
      }
      break;
    }

    case "resign": {
      if (room.status.phase !== "playing") {
        throw new RoomError("No active game to resign", 409);
      }
      const winner: PieceColor = role === "w" ? "b" : "w";
      applyMatchEnd(room, winner, "resignation", now);
      break;
    }

    case "offer_draw": {
      if (room.status.phase !== "playing") {
        throw new RoomError("No active game", 409);
      }
      room.drawOfferBy = role;
      break;
    }

    case "accept_draw": {
      if (room.status.phase !== "playing") {
        throw new RoomError("No active game", 409);
      }
      if (!room.drawOfferBy || room.drawOfferBy === role) {
        throw new RoomError("No draw offer to accept", 409);
      }
      applyMatchEnd(room, "draw", "draw_agreement", now);
      break;
    }

    case "decline_draw": {
      if (room.drawOfferBy && room.drawOfferBy !== role) {
        room.drawOfferBy = null;
      }
      break;
    }

    case "rematch": {
      if (room.status.phase !== "ended") {
        throw new RoomError("Rematch is only available after the game ends", 409);
      }

      const otherRole: PieceColor = role === "w" ? "b" : "w";
      const otherPlayer = room.players[otherRole];
      const otherConnected =
        otherPlayer !== null && now - otherPlayer.lastSeenAt <= PLAYER_CONNECTED_TTL_MS;

      const shouldStartImmediately =
        (room.rematchOfferBy !== null && room.rematchOfferBy !== role) ||
        !otherConnected;

      if (!shouldStartImmediately) {
        room.rematchOfferBy = role;
        break;
      }

      // Swap colors in the same room while preserving persistent slotA/slotB & sessionScore
      const prevW = room.players.w;
      const prevB = room.players.b;
      room.players = {
        w: prevB ? { ...prevB, color: "w" } : null,
        b: prevW ? { ...prevW, color: "b" } : null,
      };

      const chess = new Chess();
      const tc = TIME_CONTROLS[room.timeControl];
      room.matchId = generateId("match");
      room.completionEmittedForMatchId = null;
      room.fen = chess.fen();
      room.moves = [];
      room.captured = { w: [], b: [], materialDelta: 0 };
      room.lastMove = null;
      room.activeCutscene = null;
      room.lastReaction = null;
      room.drawOfferBy = null;
      room.rematchOfferBy = null;
      room.status = {
        phase: room.players.w && room.players.b ? "playing" : "waiting",
        turn: "w",
        inCheck: false,
        winner: null,
        reason: null,
      };
      room.clocks = {
        initialMs: tc.initialMs,
        incrementMs: tc.incrementMs,
        w: tc.initialMs,
        b: tc.initialMs,
        running: false,
        activeColor: null,
        lastTickAt: now,
        clockPausedUntil: null,
        cutsceneDoneBy: [],
      };
      break;
    }

    case "cutscene_done": {
      if (
        room.activeCutscene &&
        (!input.cutsceneId || input.cutsceneId === room.activeCutscene.id)
      ) {
        if (!room.clocks.cutsceneDoneBy.includes(clientId)) {
          room.clocks.cutsceneDoneBy.push(clientId);
        }

        const connectedIds: string[] = [];
        if (room.players.w && now - room.players.w.lastSeenAt <= PLAYER_CONNECTED_TTL_MS) {
          connectedIds.push(room.players.w.clientId);
        }
        if (room.players.b && now - room.players.b.lastSeenAt <= PLAYER_CONNECTED_TTL_MS) {
          connectedIds.push(room.players.b.clientId);
        }

        const allDone =
          connectedIds.length > 0 &&
          connectedIds.every((id) => room.clocks.cutsceneDoneBy.includes(id));

        if (allDone) {
          room.clocks.clockPausedUntil = null;
          room.clocks.lastTickAt = now;
          room.clocks.cutsceneDoneBy = [];
          room.activeCutscene = null;
        }
      }
      break;
    }

    case "react": {
      const validIds = ROOM_REACTIONS.map((r) => r.id) as ReadonlyArray<string>;
      if (!input.reaction || !validIds.includes(input.reaction)) {
        throw new RoomError("Invalid reaction", 400);
      }
      if (
        room.lastReaction &&
        room.lastReaction.by === role &&
        now - room.lastReaction.at < 1500
      ) {
        return toPublicRoom(room, now);
      }
      room.lastReaction = {
        id: generateId("rxn"),
        by: role,
        reaction: input.reaction as RoomReactionId,
        at: now,
      };
      break;
    }

    default:
      throw new RoomError("Unknown room action", 400);
  }

  room.version += 1;
  room.updatedAt = now;
  await saveStoredRoom(room);
  return toPublicRoom(room, now);
}
