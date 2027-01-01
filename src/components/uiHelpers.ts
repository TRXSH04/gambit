"use client";

import type {
  GameResultReason,
  PieceColor,
  PieceType,
} from "@/types/chess";
import {
  DEFAULT_KILL_LOADOUT,
  KILLS_BY_PIECE,
  isKillId,
  isKillValidForPiece,
  type KillId,
  type KillLoadout,
} from "@/types/kill";

export type CameraMode = "3d" | "2d";
export type QualityPreset = "auto" | "high" | "eco";

const STORAGE_LOADOUT_KEY = "gambit.loadout";
const STORAGE_QUALITY_KEY = "gambit.quality";
const STORAGE_CAMERA_KEY = "gambit.cameraMode";
const STORAGE_AUTOFLIP_KEY = "gambit.autoFlipLocal";
const STORAGE_ZEN_MODE_KEY = "gambit.zenMode";

function hasStorage(): boolean {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

export function loadKillLoadout(): KillLoadout {
  if (!hasStorage()) return { ...DEFAULT_KILL_LOADOUT };
  try {
    const raw = window.localStorage.getItem(STORAGE_LOADOUT_KEY);
    if (!raw) return { ...DEFAULT_KILL_LOADOUT };
    const parsed = JSON.parse(raw) as Partial<Record<PieceType, unknown>>;
    const result: KillLoadout = { ...DEFAULT_KILL_LOADOUT };
    (["p", "n", "b", "r", "q", "k"] as PieceType[]).forEach((piece) => {
      const val = parsed[piece];
      if (val === "random") {
        result[piece] = "random";
      } else if (isKillId(val) && isKillValidForPiece(val, piece)) {
        result[piece] = val;
      }
    });
    return result;
  } catch {
    return { ...DEFAULT_KILL_LOADOUT };
  }
}

export function saveKillLoadout(loadout: KillLoadout): void {
  if (!hasStorage()) return;
  try {
    window.localStorage.setItem(STORAGE_LOADOUT_KEY, JSON.stringify(loadout));
  } catch {
    // ignore storage errors
  }
}

export function loadQualityPreset(): QualityPreset {
  if (!hasStorage()) return "auto";
  try {
    const val = window.localStorage.getItem(STORAGE_QUALITY_KEY);
    if (val === "auto" || val === "high" || val === "eco") return val;
  } catch {
    // ignore
  }
  return "auto";
}

export function saveQualityPreset(preset: QualityPreset): void {
  if (!hasStorage()) return;
  try {
    window.localStorage.setItem(STORAGE_QUALITY_KEY, preset);
  } catch {
    // ignore
  }
}

export function loadCameraMode(): CameraMode {
  if (!hasStorage()) return "3d";
  try {
    const val = window.localStorage.getItem(STORAGE_CAMERA_KEY);
    if (val === "2d" || val === "3d") return val;
  } catch {
    // ignore
  }
  if (typeof window !== "undefined" && window.innerWidth < 768) {
    return "2d";
  }
  return "3d";
}

export function saveCameraMode(mode: CameraMode): void {
  if (!hasStorage()) return;
  try {
    window.localStorage.setItem(STORAGE_CAMERA_KEY, mode);
  } catch {
    // ignore
  }
}

export function loadAutoFlipLocal(): boolean {
  if (!hasStorage()) return false;
  try {
    return window.localStorage.getItem(STORAGE_AUTOFLIP_KEY) === "true";
  } catch {
    return false;
  }
}

export function saveAutoFlipLocal(enabled: boolean): void {
  if (!hasStorage()) return;
  try {
    window.localStorage.setItem(STORAGE_AUTOFLIP_KEY, String(enabled));
  } catch {
    // ignore
  }
}

export function loadZenMode(): boolean {
  if (!hasStorage()) return false;
  try {
    return window.localStorage.getItem(STORAGE_ZEN_MODE_KEY) === "true";
  } catch {
    return false;
  }
}

export function saveZenMode(enabled: boolean): void {
  if (!hasStorage()) return;
  try {
    window.localStorage.setItem(STORAGE_ZEN_MODE_KEY, String(enabled));
  } catch {
    // ignore
  }
}

export function pickLocalKillId(
  attacker: PieceType,
  loadout: KillLoadout,
  options?: { isEnPassant?: boolean; isPromotion?: boolean; isCheckmate?: boolean }
): KillId {
  if (options?.isCheckmate) return "special_checkmate";
  if (options?.isEnPassant) return "special_en_passant";
  if (options?.isPromotion) return "special_promotion";
  const preferred = loadout[attacker];
  if (preferred && preferred !== "random" && isKillValidForPiece(preferred, attacker)) {
    return preferred;
  }
  const pool = KILLS_BY_PIECE[attacker];
  return pool[Math.floor(Math.random() * pool.length)];
}

export function formatClockMs(ms: number | null): string {
  if (ms === null) return "∞";
  const clamped = Math.max(0, ms);
  if (clamped < 10_000) {
    const secs = Math.floor(clamped / 1000);
    const tenths = Math.floor((clamped % 1000) / 100);
    return `0:0${secs}.${tenths}`;
  }
  const totalSeconds = Math.ceil(clamped / 1000);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export const PIECE_GLYPHS: Record<PieceColor, Record<PieceType, string>> = {
  w: { k: "♔", q: "♕", r: "♖", b: "♗", n: "♘", p: "♙" },
  b: { k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟" },
};

export const CAPTURE_SORT_ORDER: Record<PieceType, number> = {
  q: 0,
  r: 1,
  b: 2,
  n: 3,
  p: 4,
  k: 5,
};

export function sortCapturedPieces(pieces: PieceType[]): PieceType[] {
  return [...pieces].sort((a, b) => CAPTURE_SORT_ORDER[a] - CAPTURE_SORT_ORDER[b]);
}

export function formatReasonLabel(reason: GameResultReason | null): string {
  switch (reason) {
    case "checkmate":
      return "Checkmate";
    case "stalemate":
      return "Stalemate";
    case "draw_agreement":
      return "Mutual Agreement";
    case "threefold":
      return "Threefold Repetition";
    case "insufficient":
      return "Insufficient Material";
    case "fifty_move":
      return "50-Move Rule";
    case "resignation":
      return "Resignation";
    case "timeout":
      return "Time Expired";
    default:
      return "Game Over";
  }
}
