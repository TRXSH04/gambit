import { describe, expect, it } from "vitest";
import { computeKillModifier } from "./killModifiers";

describe("computeKillModifier", () => {
  it("returns null on normal non-streak captures and non-captures", () => {
    expect(
      computeKillModifier([], { color: "w", attacker: "p", captured: "p" })
    ).toBeNull();
    expect(
      computeKillModifier([], { color: "w", attacker: "q" })
    ).toBeNull();
  });

  it("prioritizes checkmate finale over everything else", () => {
    const info = computeKillModifier(
      [
        { color: "w", captured: "p" },
        { color: "w", captured: "p" },
      ],
      { color: "w", attacker: "p", captured: "q", isCheckmate: true }
    );
    expect(info?.modifier).toBe("checkmate_finale");
    expect(info?.impactStyle).toBe("crimson");
  });

  it("detects giant slayer for minor pieces taking queen or pawn taking rook", () => {
    expect(
      computeKillModifier([], { color: "w", attacker: "p", captured: "q" })
        ?.modifier
    ).toBe("giant_slayer");
    expect(
      computeKillModifier([], { color: "w", attacker: "n", captured: "q" })
        ?.modifier
    ).toBe("giant_slayer");
    expect(
      computeKillModifier([], { color: "b", attacker: "b", captured: "q" })
        ?.modifier
    ).toBe("giant_slayer");
    expect(
      computeKillModifier([], { color: "w", attacker: "p", captured: "r" })
        ?.modifier
    ).toBe("giant_slayer");
  });

  it("detects royal execution when rook/queen/king takes queen", () => {
    expect(
      computeKillModifier([], { color: "w", attacker: "q", captured: "q" })
        ?.modifier
    ).toBe("royal_execution");
    expect(
      computeKillModifier([], { color: "b", attacker: "r", captured: "q" })
        ?.modifier
    ).toBe("royal_execution");
  });

  it("tracks unanswered capture streaks and resets when opponent captures", () => {
    const spree = computeKillModifier(
      [
        { color: "w", captured: "p" },
        { color: "b" },
        { color: "w", captured: "n" },
        { color: "b" },
      ],
      { color: "w", attacker: "r", captured: "p" }
    );
    expect(spree?.modifier).toBe("killing_spree");
    expect(spree?.label).toBe("KILLING SPREE · 3×");

    const rampage = computeKillModifier(
      [
        { color: "w", captured: "p" },
        { color: "w", captured: "p" },
        { color: "w", captured: "n" },
        { color: "w", captured: "b" },
      ],
      { color: "w", attacker: "q", captured: "r" }
    );
    expect(rampage?.modifier).toBe("rampage");
    expect(rampage?.label).toBe("RAMPAGE · 5×");

    // Reset by opponent capture in between
    const reset = computeKillModifier(
      [
        { color: "w", captured: "p" },
        { color: "w", captured: "p" },
        { color: "b", captured: "p" },
        { color: "w", captured: "n" },
      ],
      { color: "w", attacker: "r", captured: "p" }
    );
    expect(reset).toBeNull();
  });
});
