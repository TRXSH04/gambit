import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  FILES,
  RANKS,
  computePremoveTargets,
  getEnPassantCapturedSquare,
  isLightSquareIndices,
  parseFenToPieces,
} from "./boardHelpers";

const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

describe("boardHelpers", () => {
  it("has zero dependency on three", () => {
    const src = readFileSync(path.resolve(__dirname, "boardHelpers.ts"), "utf8");
    expect(src).not.toMatch(/from\s+["']three["']/);
    expect(src).not.toMatch(/require\(["']three["']\)/);
  });

  it("exports standard FILES, RANKS, and square coloring", () => {
    expect(FILES).toEqual(["a", "b", "c", "d", "e", "f", "g", "h"]);
    expect(RANKS).toEqual(["1", "2", "3", "4", "5", "6", "7", "8"]);
    expect(isLightSquareIndices(0, 0)).toBe(false); // a1 dark
    expect(isLightSquareIndices(7, 0)).toBe(true); // h1 light
    expect(isLightSquareIndices(0, 7)).toBe(true); // a8 light
    expect(isLightSquareIndices(7, 7)).toBe(false); // h8 dark
  });

  it("parses FEN pieces and en passant capture squares", () => {
    const pieces = parseFenToPieces(START_FEN);
    expect(pieces).toHaveLength(32);
    expect(pieces.find((p) => p.square === "e1")).toEqual({
      square: "e1",
      type: "k",
      color: "w",
    });
    expect(getEnPassantCapturedSquare("e5", "d6")).toBe("d5");
    expect(getEnPassantCapturedSquare("b4", "a3")).toBe("a4");
  });

  it("computes pseudo-legal premove targets for pawns", () => {
    // White pawn on starting rank e2
    expect(new Set(computePremoveTargets(START_FEN, "e2", "w"))).toEqual(
      new Set(["e3", "e4", "d3", "f3"])
    );
    // White edge pawn a2
    expect(new Set(computePremoveTargets(START_FEN, "a2", "w"))).toEqual(
      new Set(["a3", "a4", "b3"])
    );
    // Black pawn on starting rank d7
    expect(new Set(computePremoveTargets(START_FEN, "d7", "b"))).toEqual(
      new Set(["d6", "d5", "c6", "e6"])
    );
    // White pawn after advancing (no double push)
    const advancedFen = "8/8/8/4P3/8/8/8/8 w - - 0 1";
    expect(new Set(computePremoveTargets(advancedFen, "e5", "w"))).toEqual(
      new Set(["e6", "d6", "f6"])
    );
  });

  it("computes premove targets for knights, bishops, rooks, queens", () => {
    expect(new Set(computePremoveTargets(START_FEN, "b1", "w"))).toEqual(
      new Set(["a3", "c3", "d2"])
    );

    const openFen = "8/8/8/3Q4/8/8/8/8 w - - 0 1";
    const queenTargets = computePremoveTargets(openFen, "d5", "w");
    expect(queenTargets).not.toContain("d5");
    expect(queenTargets).toHaveLength(27);

    const bishopFen = "8/8/8/3B4/8/8/8/8 w - - 0 1";
    const bishopTargets = computePremoveTargets(bishopFen, "d5", "w");
    expect(bishopTargets).not.toContain("d5");
    expect(bishopTargets).toHaveLength(13);

    const rookFen = "8/8/8/3R4/8/8/8/8 w - - 0 1";
    const rookTargets = computePremoveTargets(rookFen, "d5", "w");
    expect(rookTargets).not.toContain("d5");
    expect(rookTargets).toHaveLength(14);
    // Starting rook ignores blockers along rays
    const startRookTargets = computePremoveTargets(START_FEN, "a1", "w");
    expect(startRookTargets).toContain("a8");
    expect(startRookTargets).toContain("h1");
    expect(startRookTargets).not.toContain("a1");
  });

  it("computes premove targets for kings including castling", () => {
    expect(new Set(computePremoveTargets(START_FEN, "e1", "w"))).toEqual(
      new Set(["d1", "f1", "d2", "e2", "f2", "g1", "c1"])
    );
    expect(new Set(computePremoveTargets(START_FEN, "e8", "b"))).toEqual(
      new Set(["d8", "f8", "d7", "e7", "f7", "g8", "c8"])
    );
    const movedKingFen = "8/8/8/8/8/8/4K3/8 w - - 0 1";
    expect(new Set(computePremoveTargets(movedKingFen, "e2", "w"))).toEqual(
      new Set(["d1", "e1", "f1", "d2", "f2", "d3", "e3", "f3"])
    );
  });

  it("returns empty array for empty square or wrong color", () => {
    expect(computePremoveTargets(START_FEN, "e4", "w")).toEqual([]);
    expect(computePremoveTargets(START_FEN, "e2", "b")).toEqual([]);
  });
});
