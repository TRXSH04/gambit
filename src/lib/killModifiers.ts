import type { MoveRecord, PieceColor, PieceType } from "@/types/chess";
import type { KillModifier } from "@/types/kill";

export interface KillModifierInfo {
  modifier: KillModifier;
  label: string;
  color: string;
  impactStyle: "gold" | "crimson";
  bonusHitStopSec: number;
}

export function computeKillModifier(
  movesBefore: ReadonlyArray<Pick<MoveRecord, "color" | "captured">>,
  current: {
    color: PieceColor;
    attacker: PieceType;
    captured?: PieceType;
    isCheckmate?: boolean;
  }
): KillModifierInfo | null {
  if (current.isCheckmate) {
    return {
      modifier: "checkmate_finale",
      label: "CHECKMATE FINALE",
      color: "#ff384c",
      impactStyle: "crimson",
      bonusHitStopSec: 0.04,
    };
  }

  if (!current.captured) {
    return null;
  }

  // Count consecutive captures by the same color without an intervening capture by the opponent
  let streak = 0;
  for (let i = movesBefore.length - 1; i >= 0; i--) {
    const m = movesBefore[i];
    if (!m.captured) continue;
    if (m.color === current.color) {
      streak += 1;
    } else {
      break;
    }
  }
  streak += 1;

  if (
    (current.captured === "q" &&
      (current.attacker === "p" ||
        current.attacker === "n" ||
        current.attacker === "b")) ||
    (current.captured === "r" && current.attacker === "p")
  ) {
    return {
      modifier: "giant_slayer",
      label: "GIANT SLAYER",
      color: "#facc15",
      impactStyle: "gold",
      bonusHitStopSec: 0.04,
    };
  }

  if (current.captured === "q") {
    return {
      modifier: "royal_execution",
      label: "ROYAL EXECUTION",
      color: "#fbbf24",
      impactStyle: "gold",
      bonusHitStopSec: 0.04,
    };
  }

  if (streak >= 5) {
    return {
      modifier: "rampage",
      label: `RAMPAGE · ${streak}×`,
      color: "#ff2e4c",
      impactStyle: "crimson",
      bonusHitStopSec: 0.035,
    };
  }

  if (streak >= 3) {
    return {
      modifier: "killing_spree",
      label: `KILLING SPREE · ${streak}×`,
      color: "#f97316",
      impactStyle: "crimson",
      bonusHitStopSec: 0.03,
    };
  }

  return null;
}
