import * as THREE from "three";
import {
  FILES,
  RANKS,
  getEnPassantCapturedSquare,
  isLightSquareIndices,
  parseFenToPieces,
  type ParsedPiece,
} from "@/lib/boardHelpers";
import type { Square } from "@/types/chess";

export {
  FILES,
  RANKS,
  getEnPassantCapturedSquare,
  isLightSquareIndices,
  parseFenToPieces,
  type ParsedPiece,
};

export const SQUARE_SIZE = 1.0;
export const BOARD_HALF = 4.0 * SQUARE_SIZE;

export const ALL_SQUARES: readonly Square[] = (() => {
  const squares: Square[] = [];
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      squares.push(`${FILES[f]}${RANKS[r]}` as Square);
    }
  }
  return squares;
})();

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
  return isLightSquareIndices(fileIdx, rankIdx);
}
