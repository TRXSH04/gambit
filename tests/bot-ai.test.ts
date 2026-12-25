import { Chess } from "chess.js";
import { describe, expect, it } from "vitest";
import { computeBestMove } from "@/ai/botEngine";

describe("botEngine", () => {
  it("returns valid legal moves across easy, medium, and hard within latency budget", () => {
    const positions = [
      new Chess().fen(),
      "r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3",
      "r2q1rk1/ppp2ppp/2np1n2/2b1p1B1/2B1P1b1/2NP1N2/PPP2PPP/R2Q1RK1 w - - 4 8",
    ];

    for (const fen of positions) {
      for (const diff of ["easy", "medium", "hard"] as const) {
        const t0 = performance.now();
        const res = computeBestMove(fen, diff);
        const dt = performance.now() - t0;

        expect(res).not.toBeNull();
        expect(dt).toBeLessThan(2000);

        const verify = new Chess(fen);
        const move = verify.move({
          from: res!.from,
          to: res!.to,
          promotion: res!.promotion,
        });
        expect(move).not.toBeNull();
      }
    }
  });

  it("finds obvious mate-in-1 on hard difficulty", () => {
    // Scholar's mate: Qxf7#
    const scholars = "r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4";
    const res1 = computeBestMove(scholars, "hard");
    expect(res1).not.toBeNull();
    expect(res1!.from).toBe("h5");
    expect(res1!.to).toBe("f7");
    const v1 = new Chess(scholars);
    v1.move({ from: res1!.from, to: res1!.to });
    expect(v1.isCheckmate()).toBe(true);

    // Back-rank mate: Re8#
    const backRank = "6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1";
    const res2 = computeBestMove(backRank, "hard");
    expect(res2).not.toBeNull();
    const v2 = new Chess(backRank);
    v2.move({ from: res2!.from, to: res2!.to });
    expect(v2.isCheckmate()).toBe(true);
  });

  it("captures a hanging queen on medium and hard", () => {
    // Black's queen sits undefended on d5; White's knight on f6 or queen on d1 can take it cleanly
    const fen = "r1b1kbnr/ppp2ppp/2n5/3q4/8/2N5/PPPP1PPP/R1BQKBNR w KQkq - 0 4";
    for (const diff of ["medium", "hard"] as const) {
      const res = computeBestMove(fen, diff);
      expect(res).not.toBeNull();
      expect(res!.to).toBe("d5");
      expect(["c3", "d1"]).toContain(res!.from);
    }
  });
});
