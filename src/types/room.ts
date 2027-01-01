import type {
  CapturedState,
  GameStatus,
  MoveRecord,
  PieceColor,
  PieceType,
  SessionScore,
  Square,
  TimeControlId,
} from "./chess";
import type { CutsceneRequest, KillId } from "./kill";

export type PlayerRole = "w" | "b" | "spectator";

export type RoomReactionId = "skull" | "fire" | "eyes" | "gg" | "what";

export const ROOM_REACTIONS: ReadonlyArray<{
  id: RoomReactionId;
  display: string;
  label: string;
}> = [
  { id: "skull", display: "💀", label: "Skull" },
  { id: "fire", display: "🔥", label: "Fire" },
  { id: "eyes", display: "👀", label: "Eyes" },
  { id: "gg", display: "GG", label: "Good game" },
  { id: "what", display: "?!", label: "Wait what" },
];

export interface RoomReaction {
  id: string;
  by: PieceColor;
  reaction: RoomReactionId;
  at: number;
}

export interface RoomPlayer {
  clientId: string;
  slot: "slotA" | "slotB";
  name: string;
  color: PieceColor;
  connected: boolean;
  lastSeenAt: number;
}

export interface RoomClockState {
  initialMs: number | null;
  incrementMs: number;
  /** Remaining ms for white as of lastTickAt */
  w: number | null;
  /** Remaining ms for black as of lastTickAt */
  b: number | null;
  /** Whether a clock is actively counting down right now */
  running: boolean;
  /** Active color whose clock ticks when running & not paused */
  activeColor: PieceColor | null;
  /** Timestamp when remaining ms values were last synced */
  lastTickAt: number;
  /** If set and in the future, clocks are paused for a cutscene until this epoch ms */
  clockPausedUntil: number | null;
  /** Players who have acknowledged cutscene completion early */
  cutsceneDoneBy: string[];
}

export interface RoomState {
  code: string;
  version: number;
  createdAt: number;
  updatedAt: number;
  timeControl: TimeControlId;
  fen: string;
  status: GameStatus;
  moves: MoveRecord[];
  captured: CapturedState;
  lastMove: { from: Square; to: Square } | null;
  activeCutscene: CutsceneRequest | null;
  lastReaction?: RoomReaction | null;
  players: {
    w: RoomPlayer | null;
    b: RoomPlayer | null;
  };
  spectatorCount: number;
  drawOfferBy: PieceColor | null;
  rematchOfferBy: PieceColor | null;
  sessionScore: SessionScore;
  clocks: RoomClockState;
}

export interface CreateRoomRequest {
  timeControl: TimeControlId;
  colorPreference: PieceColor | "random";
  playerName?: string;
  clientId: string;
}

export interface JoinRoomRequest {
  clientId: string;
  playerName?: string;
}

export interface RoomMoveRequest {
  clientId: string;
  from: Square;
  to: Square;
  promotion?: PieceType;
  preferredKillId?: KillId | "random";
}

export type RoomActionType =
  | "resign"
  | "offer_draw"
  | "accept_draw"
  | "decline_draw"
  | "rematch"
  | "rename"
  | "cutscene_done"
  | "react";

export interface RoomActionRequest {
  clientId: string;
  action: RoomActionType;
  playerName?: string;
  cutsceneId?: string;
  reaction?: RoomReactionId;
}
