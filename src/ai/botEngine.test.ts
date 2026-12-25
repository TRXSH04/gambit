import { Chess } from "chess.js";
import { describe, expect, it } from "vitest";
import { computeBestMove } from "./botEngine";

describe("botEngine", () => {
  it("returns legal moves for easy, medium, and hard within budget", () => {
    const startFen = new Chess().fen();
    for (const diff of ["easy", "medium", "hard"] as const) {
      const res = computeBestMove(startFen, diff);
      expect(res).not.toBeNull();
      const chess = new Chess(startFen);
      const played = chess.move({
        from: res!.from,
        to: res!.to,
        promotion: res!.promotion,
      });
      expect(played).not.toBeNull();
    }
  });

  it("finds a forced mate in 1 on hard difficulty", () => {
    // Scholar's mate setup: White Queen h5 + Bishop c4, Black to suffer Qxf7#
    const fen = "r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4";
    const res = computeBestMove(fen, "hard");
    expect(res).not.toBeNull();
    expect(res!.from).toBe("h5");
    expect(res!.to).toBe("f7");
  });
});
