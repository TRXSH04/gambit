export type PieceType = "p" | "n" | "b" | "r" | "q" | "k";
export type PieceColor = "w" | "b";

export type FileChar = "a" | "b" | "c" | "d" | "e" | "f" | "g" | "h";
export type RankChar = "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8";
export type Square = `${FileChar}${RankChar}`;

export type GameMode = "play" | "bot" | "local" | "lab";
export type BotDifficulty = "easy" | "medium" | "hard";

export type TimeControlId = "untimed" | "3+2" | "5+0" | "10+0";

export interface TimeControlConfig {
  id: TimeControlId;
  label: string;
  initialMs: number | null;
  incrementMs: number;
}

export const TIME_CONTROLS: Record<TimeControlId, TimeControlConfig> = {
  untimed: { id: "untimed", label: "Untimed", initialMs: null, incrementMs: 0 },
  "3+2": { id: "3+2", label: "3+2", initialMs: 3 * 60 * 1000, incrementMs: 2000 },
  "5+0": { id: "5+0", label: "5+0", initialMs: 5 * 60 * 1000, incrementMs: 0 },
  "10+0": { id: "10+0", label: "10+0", initialMs: 10 * 60 * 1000, incrementMs: 0 },
};

export const PIECE_NAMES: Record<PieceType, string> = {
  p: "Pawn",
  n: "Knight",
  b: "Bishop",
  r: "Rook",
  q: "Queen",
  k: "King",
};

export const PIECE_VALUES: Record<PieceType, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

export interface MoveRecord {
  ply: number;
  san: string;
  uci: string;
  from: Square;
  to: Square;
  color: PieceColor;
  piece: PieceType;
  captured?: PieceType;
  promotion?: PieceType;
  isEnPassant?: boolean;
  isCastling?: boolean;
  isCheck?: boolean;
  isCheckmate?: boolean;
  fenAfter: string;
  killId?: string;
  timestamp: number;
}

export interface CapturedState {
  /** Pieces captured BY white (i.e., black pieces taken off the board) */
  w: PieceType[];
  /** Pieces captured BY black (i.e., white pieces taken off the board) */
  b: PieceType[];
  /** Material advantage from white's perspective (positive = white ahead) */
  materialDelta: number;
}

export type GameResultReason =
  | "checkmate"
  | "stalemate"
  | "draw_agreement"
  | "threefold"
  | "insufficient"
  | "fifty_move"
  | "resignation"
  | "timeout";

export type GamePhase = "waiting" | "playing" | "ended";

export interface GameStatus {
  phase: GamePhase;
  turn: PieceColor;
  inCheck: boolean;
  winner: PieceColor | "draw" | null;
  reason: GameResultReason | null;
}

/** Head-to-head session score keyed by persistent player slots */
export interface SessionScore {
  /** Player slot A (room creator / host) */
  slotA: number;
  /** Player slot B (opponent) */
  slotB: number;
  draws: number;
  gamesPlayed: number;
}

/** Clean Elo-ready match completion boundary for Phase 2 rating updates */
export interface MatchCompletionEvent {
  matchId: string;
  roomCode?: string;
  mode: Exclude<GameMode, "lab">;
  timeControl: TimeControlId;
  whiteClientId: string;
  blackClientId: string;
  whiteName: string;
  blackName: string;
  winner: PieceColor | "draw";
  reason: GameResultReason;
  moveCount: number;
  finalFen: string;
  completedAt: number;
}

export function computeCapturedState(
  moves: Pick<MoveRecord, "color" | "captured">[]
): CapturedState {
  const w: PieceType[] = [];
  const b: PieceType[] = [];
  let delta = 0;

  for (const m of moves) {
    if (!m.captured) continue;
    if (m.color === "w") {
      w.push(m.captured);
      delta += PIECE_VALUES[m.captured];
    } else {
      b.push(m.captured);
      delta -= PIECE_VALUES[m.captured];
    }
  }

  return { w, b, materialDelta: delta };
}
