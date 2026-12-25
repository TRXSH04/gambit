import * as THREE from "three";
import type { FileChar, PieceColor, PieceType, RankChar, Square } from "@/types/chess";

export const SQUARE_SIZE = 1.0;
export const BOARD_HALF = 4.0 * SQUARE_SIZE;

export const FILES: readonly FileChar[] = ["a", "b", "c", "d", "e", "f", "g", "h"];
export const RANKS: readonly RankChar[] = ["1", "2", "3", "4", "5", "6", "7", "8"];

export const ALL_SQUARES: readonly Square[] = (() => {
  const squares: Square[] = [];
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      squares.push(`${FILES[f]}${RANKS[r]}` as Square);
    }
  }
  return squares;
})();

export interface ParsedPiece {
  square: Square;
  type: PieceType;
  color: PieceColor;
}

export function squareToIndices(square: Square): { fileIdx: number; rankIdx: number } {
  const fileIdx = square.charCodeAt(0) - 97; // 'a' = 97
  const rankIdx = square.charCodeAt(1) - 49; // '1' = 49
  return { fileIdx, rankIdx };
}

/**
 * Maps a chess square to world coordinates on the board top surface (y = 0).
 * White rank 1 sits at z = +3.5, Black rank 8 sits at z = -3.5.
 * File a sits at x = -3.5, file h sits at x = +3.5.
 */
export function squareToWorld(square: Square, target?: THREE.Vector3): THREE.Vector3 {
  const fileIdx = square.charCodeAt(0) - 97;
  const rankIdx = square.charCodeAt(1) - 49;
  const x = (fileIdx - 3.5) * SQUARE_SIZE;
  const z = (3.5 - rankIdx) * SQUARE_SIZE;
  if (target) {
    return target.set(x, 0, z);
  }
  return new THREE.Vector3(x, 0, z);
}

/**
 * Maps world (x, z) coordinates on the board plane to a chess Square, or null if outside.
 */
export function worldToSquare(x: number, z: number): Square | null {
  const fileIdx = Math.floor(x / SQUARE_SIZE + 4);
  const rankIdx = Math.floor(4 - z / SQUARE_SIZE);
  if (fileIdx < 0 || fileIdx > 7 || rankIdx < 0 || rankIdx > 7) {
    return null;
  }
  return `${FILES[fileIdx]}${RANKS[rankIdx]}` as Square;
}

/**
 * Standard chessboard coloring: a1 is dark (false), h1 is light (true).
 */
export function isLightSquare(square: Square): boolean {
  const fileIdx = square.charCodeAt(0) - 97;
  const rankIdx = square.charCodeAt(1) - 49;
  return ((fileIdx + rankIdx) & 1) === 1;
}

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
export function getEnPassantCapturedSquare(from: Square, to: Square): Square {
  return `${to[0]}${from[1]}` as Square;
}
