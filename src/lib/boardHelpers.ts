import type { PieceColor, PieceType, Square } from "@/types/chess";

export const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"] as const;
export const RANKS = ["1", "2", "3", "4", "5", "6", "7", "8"] as const;

export interface ParsedPiece {
  square: Square;
  type: PieceType;
  color: PieceColor;
}

/**
 * Standard chessboard coloring: a1 is dark (false), h1 is light (true).
 */
export function isLightSquareIndices(fileIdx: number, rankIdx: number): boolean {
  return ((fileIdx + rankIdx) & 1) === 1;
}

/**
 * Parses the piece placement portion of a FEN string into positioned pieces.
 */
export function parseFenToPieces(fen: string): ParsedPiece[] {
  const placement = fen.trim().split(/\s+/)[0];
  if (!placement) return [];

  const rows = placement.split("/");
  const pieces: ParsedPiece[] = [];

  for (let rowIdx = 0; rowIdx < Math.min(rows.length, 8); rowIdx++) {
    const rankIdx = 7 - rowIdx; // FEN starts at rank 8
    const row = rows[rowIdx];
    let fileIdx = 0;

    for (let i = 0; i < row.length && fileIdx < 8; i++) {
      const ch = row[i];
      const digit = ch.charCodeAt(0) - 48;
      if (digit >= 1 && digit <= 8) {
        fileIdx += digit;
        continue;
      }

      const lower = ch.toLowerCase();
      if (
        lower === "p" ||
        lower === "n" ||
        lower === "b" ||
        lower === "r" ||
        lower === "q" ||
        lower === "k"
      ) {
        const color: PieceColor = ch === lower ? "b" : "w";
        const square = `${FILES[fileIdx]}${RANKS[rankIdx]}` as Square;
        pieces.push({
          square,
          type: lower as PieceType,
          color,
        });
        fileIdx++;
      }
    }
  }

  return pieces;
}

/**
 * Computes the captured pawn's square for an en passant move (fromSquare -> toSquare).
 */
export function getEnPassantCapturedSquare(from: Square, to: Square): Square | null {
  if (from.length < 2 || to.length < 2) return null;
  return `${to[0]}${from[1]}` as Square;
}

const KNIGHT_OFFSETS: readonly (readonly [number, number])[] = [
  [-2, -1],
  [-2, 1],
  [-1, -2],
  [-1, 2],
  [1, -2],
  [1, 2],
  [2, -1],
  [2, 1],
];

const BISHOP_DIRS: readonly (readonly [number, number])[] = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];

const ROOK_DIRS: readonly (readonly [number, number])[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

const QUEEN_DIRS: readonly (readonly [number, number])[] = [
  ...ROOK_DIRS,
  ...BISHOP_DIRS,
];

/**
 * Chess.com-style pseudo-legal premove target calculator.
 * Given a FEN, a `from` square (must hold a piece of `myColor`), returns all
 * squares that piece could plausibly move or capture to on the next turn
 * (ignoring blockers since the board state may change before the premove runs).
 */
export function computePremoveTargets(
  fen: string,
  from: Square,
  myColor: PieceColor
): Square[] {
  const fileIdx = from.charCodeAt(0) - 97;
  const rankIdx = from.charCodeAt(1) - 49;
  if (fileIdx < 0 || fileIdx > 7 || rankIdx < 0 || rankIdx > 7) {
    return [];
  }

  const piece = parseFenToPieces(fen).find((p) => p.square === from);
  if (!piece || piece.color !== myColor) {
    return [];
  }

  const targets: Square[] = [];
  const pushIfInBounds = (f: number, r: number) => {
    if (f < 0 || f > 7 || r < 0 || r > 7) return;
    if (f === fileIdx && r === rankIdx) return;
    targets.push(`${FILES[f]}${RANKS[r]}` as Square);
  };

  const pushRays = (dirs: readonly (readonly [number, number])[]) => {
    for (let d = 0; d < dirs.length; d++) {
      const df = dirs[d][0];
      const dr = dirs[d][1];
      for (let step = 1; step < 8; step++) {
        const nf = fileIdx + df * step;
        const nr = rankIdx + dr * step;
        if (nf < 0 || nf > 7 || nr < 0 || nr > 7) break;
        targets.push(`${FILES[nf]}${RANKS[nr]}` as Square);
      }
    }
  };

  switch (piece.type) {
    case "p": {
      const dir = myColor === "w" ? 1 : -1;
      const startRank = myColor === "w" ? 1 : 6;
      pushIfInBounds(fileIdx, rankIdx + dir);
      if (rankIdx === startRank) {
        pushIfInBounds(fileIdx, rankIdx + dir * 2);
      }
      pushIfInBounds(fileIdx - 1, rankIdx + dir);
      pushIfInBounds(fileIdx + 1, rankIdx + dir);
      break;
    }
    case "n": {
      for (let i = 0; i < KNIGHT_OFFSETS.length; i++) {
        pushIfInBounds(
          fileIdx + KNIGHT_OFFSETS[i][0],
          rankIdx + KNIGHT_OFFSETS[i][1]
        );
      }
      break;
    }
    case "b": {
      pushRays(BISHOP_DIRS);
      break;
    }
    case "r": {
      pushRays(ROOK_DIRS);
      break;
    }
    case "q": {
      pushRays(QUEEN_DIRS);
      break;
    }
    case "k": {
      for (let df = -1; df <= 1; df++) {
        for (let dr = -1; dr <= 1; dr++) {
          if (df === 0 && dr === 0) continue;
          pushIfInBounds(fileIdx + df, rankIdx + dr);
        }
      }
      if (myColor === "w" && from === "e1") {
        targets.push("g1", "c1");
      } else if (myColor === "b" && from === "e8") {
        targets.push("g8", "c8");
      }
      break;
    }
  }

  return targets;
}
