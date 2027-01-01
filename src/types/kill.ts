import type * as THREE from "three";
import type { PieceColor, PieceType, Square } from "./chess";

export type KillId =
  // Pawn (5)
  | "pawn_dropkick"
  | "pawn_bat"
  | "pawn_glock"
  | "pawn_grenade"
  | "pawn_bonk"
  // Rook (4)
  | "rook_missile"
  | "rook_minigun"
  | "rook_tank"
  | "rook_anvil"
  // Knight (4)
  | "knight_suplex"
  | "knight_uppercut"
  | "knight_shotgun"
  | "knight_roundhouse"
  // Bishop (2)
  | "bishop_360_noscope"
  | "bishop_720_quickscope"
  // Queen (4)
  | "queen_anime_slash"
  | "queen_orbital_laser"
  | "queen_airstrike"
  | "queen_blackhole"
  // King (2)
  | "king_golden_nuke"
  | "king_banhammer"
  // Special (3)
  | "special_checkmate"
  | "special_promotion"
  | "special_en_passant";

export type SpecialKillType = "checkmate" | "promotion" | "en_passant";

export interface KillMeta {
  id: KillId;
  name: string;
  piece: PieceType | "special";
  specialType?: SpecialKillType;
  feedVerb: string;
  durationSec: number;
  description: string;
}

export const KILL_CATALOG: Record<KillId, KillMeta> = {
  // Pawn (5)
  pawn_dropkick: {
    id: "pawn_dropkick",
    name: "Dropkick",
    piece: "p",
    feedVerb: "DROPKICKED",
    durationSec: 3.8,
    description: "Leaps horizontally into a flying two-foot dropkick blasting the victim off the board.",
  },
  pawn_bat: {
    id: "pawn_bat",
    name: "Home Run",
    piece: "p",
    feedVerb: "HOMERUN'D",
    durationSec: 4.0,
    description: "Winds up a 3D baseball bat and launches the victim sky-high into a star twinkle.",
  },
  pawn_glock: {
    id: "pawn_glock",
    name: "Sideways Glock",
    piece: "p",
    feedVerb: "LIT UP",
    durationSec: 3.8,
    description: "Pulls a tiny pistol sideways and rapid-fires with tracers and flying brass casings.",
  },
  pawn_grenade: {
    id: "pawn_grenade",
    name: "Frag Grenade",
    piece: "p",
    feedVerb: "FRAG'D",
    durationSec: 4.3,
    description: "Lobs a bouncing frag grenade onto the target square and ducks behind cover before detonation.",
  },
  pawn_bonk: {
    id: "pawn_bonk",
    name: "Mega Bonk",
    piece: "p",
    feedVerb: "BONKED",
    durationSec: 3.7,
    description: "Drops an oversized comic mallet overhead, flattening the victim paper-thin.",
  },

  // Rook (4)
  rook_missile: {
    id: "rook_missile",
    name: "Homing Missile",
    piece: "r",
    feedVerb: "MISSILE-LOCKED",
    durationSec: 4.4,
    description: "Splits open a rocket turret, sweeps a laser lock, and fires a smoke-trailing homing missile.",
  },
  rook_minigun: {
    id: "rook_minigun",
    name: "Minigun",
    piece: "r",
    feedVerb: "SHREDDED",
    durationSec: 4.2,
    description: "Spins up a 6-barrel Gatling gun pouring tracers and raining brass shells.",
  },
  rook_tank: {
    id: "rook_tank",
    name: "Tank Cannon",
    piece: "r",
    feedVerb: "SHELL-SHOCKED",
    durationSec: 4.1,
    description: "Extends a heavy tank barrel, recoils hard, and fires an armor-piercing explosive shell.",
  },
  rook_anvil: {
    id: "rook_anvil",
    name: "Falling Anvil",
    piece: "r",
    feedVerb: "FLATTENED",
    durationSec: 3.9,
    description: "Drops a giant iron anvil from the sky onto a growing shadow, crushing the victim flat.",
  },

  // Knight (4)
  knight_suplex: {
    id: "knight_suplex",
    name: "Flaming Suplex",
    piece: "n",
    feedVerb: "SUPLEXED",
    durationSec: 4.4,
    description: "Drifts in flaming arcs, grabs the victim, and slams a spinning sky-high suplex.",
  },
  knight_uppercut: {
    id: "knight_uppercut",
    name: "Flaming Uppercut",
    piece: "n",
    feedVerb: "UPPERCUTTED",
    durationSec: 4.0,
    description: "Charges in flames and delivers a rising uppercut sending the victim into orbit.",
  },
  knight_shotgun: {
    id: "knight_shotgun",
    name: "Vault Shotgun",
    piece: "n",
    feedVerb: "BLASTED",
    durationSec: 4.1,
    description: "Vaults overhead in slow-mo, pumps a shotgun mid-air, and fires a wide buckshot blast.",
  },
  knight_roundhouse: {
    id: "knight_roundhouse",
    name: "Tornado Kick",
    piece: "n",
    feedVerb: "ROUNDHOUSED",
    durationSec: 3.9,
    description: "Spins into a blazing 360-degree tornado roundhouse kick punting the victim skyward.",
  },

  // Bishop (2)
  bishop_360_noscope: {
    id: "bishop_360_noscope",
    name: "360 Noscope",
    piece: "b",
    feedVerb: "360-NOSCOPED",
    durationSec: 4.3,
    description: "Leaps high, flashes a red laser sight, spins 360 degrees in slow-mo, and hits the X-marker.",
  },
  bishop_720_quickscope: {
    id: "bishop_720_quickscope",
    name: "720 Quickscope",
    piece: "b",
    feedVerb: "720-QUICKSCOPED",
    durationSec: 4.5,
    description: "High-jump 720-degree trickshot with a crisp scope-reticle flash and slow-mo shatter.",
  },

  // Queen (4)
  queen_anime_slash: {
    id: "queen_anime_slash",
    name: "Anime Slash",
    piece: "q",
    feedVerb: "SLICED",
    durationSec: 4.9,
    description: "Teleports behind with a red glint, freezes time across twenty neon slashes, then sheathes.",
  },
  queen_orbital_laser: {
    id: "queen_orbital_laser",
    name: "Orbital Laser",
    piece: "q",
    feedVerb: "OBLITERATED",
    durationSec: 4.6,
    description: "Locks concentric targeting rings and calls down a sky-to-ground orbital ion beam.",
  },
  queen_airstrike: {
    id: "queen_airstrike",
    name: "Jet Airstrike",
    piece: "q",
    feedVerb: "CARPET-BOMBED",
    durationSec: 4.7,
    description: "Tosses a smoke flare and summons supersonic jets dropping a chain of explosions.",
  },
  queen_blackhole: {
    id: "queen_blackhole",
    name: "Black Hole",
    piece: "q",
    feedVerb: "ERASED",
    durationSec: 5.0,
    description: "Snaps open a swirling accretion-disk singularity that spaghettifies and collapses the victim.",
  },

  // King (2)
  king_golden_nuke: {
    id: "king_golden_nuke",
    name: "Golden Nuke",
    piece: "k",
    feedVerb: "NUKED",
    durationSec: 5.2,
    description: "Enters the launch code in a golden briefcase and drops a warhead with a towering mushroom cloud.",
  },
  king_banhammer: {
    id: "king_banhammer",
    name: "Ban Hammer",
    piece: "k",
    feedVerb: "BANNED",
    durationSec: 4.3,
    description: "Summons a colossal golden royal hammer from above and slams it down with a golden seal.",
  },

  // Special (3)
  special_checkmate: {
    id: "special_checkmate",
    name: "Checkmate",
    piece: "special",
    specialType: "checkmate",
    feedVerb: "CHECKMATED",
    durationSec: 5.0,
    description: "Slow-mo orbit around the doomed King as a final strike pops its crown across the board.",
  },
  special_promotion: {
    id: "special_promotion",
    name: "Promotion",
    piece: "special",
    specialType: "promotion",
    feedVerb: "PROMOTED",
    durationSec: 3.9,
    description: "A vertical pillar of light lifts and spins the pawn into its newly promoted form.",
  },
  special_en_passant: {
    id: "special_en_passant",
    name: "En Passant",
    piece: "special",
    specialType: "en_passant",
    feedVerb: "EN-PASSANTED",
    durationSec: 3.9,
    description: "Stealth drive-by past the bypassed pawn with a casual strike before it detonates behind.",
  },
};

export const ALL_KILL_IDS = Object.keys(KILL_CATALOG) as KillId[];

export const KILLS_BY_PIECE: Record<PieceType, KillId[]> = {
  p: ["pawn_dropkick", "pawn_bat", "pawn_glock", "pawn_grenade", "pawn_bonk"],
  r: ["rook_missile", "rook_minigun", "rook_tank", "rook_anvil"],
  n: ["knight_suplex", "knight_uppercut", "knight_shotgun", "knight_roundhouse"],
  b: ["bishop_360_noscope", "bishop_720_quickscope"],
  q: ["queen_anime_slash", "queen_orbital_laser", "queen_airstrike", "queen_blackhole"],
  k: ["king_golden_nuke", "king_banhammer"],
};

export const SPECIAL_KILL_IDS: KillId[] = [
  "special_checkmate",
  "special_promotion",
  "special_en_passant",
];

export type KillLoadout = Record<PieceType, KillId | "random">;

export const DEFAULT_KILL_LOADOUT: KillLoadout = {
  p: "random",
  n: "random",
  b: "random",
  r: "random",
  q: "random",
  k: "random",
};

export type KillLoadoutPresetId =
  | "all_random"
  | "heavy_artillery"
  | "anime_void"
  | "slapstick";

export interface KillLoadoutPreset {
  id: KillLoadoutPresetId;
  label: string;
  loadout: KillLoadout;
}

export const KILL_LOADOUT_PRESETS: ReadonlyArray<KillLoadoutPreset> = [
  {
    id: "all_random",
    label: "All Random",
    loadout: { ...DEFAULT_KILL_LOADOUT },
  },
  {
    id: "heavy_artillery",
    label: "Heavy Artillery",
    loadout: {
      p: "pawn_grenade",
      r: "rook_tank",
      n: "knight_shotgun",
      b: "bishop_360_noscope",
      q: "queen_airstrike",
      k: "king_golden_nuke",
    },
  },
  {
    id: "anime_void",
    label: "Anime & Void",
    loadout: {
      p: "pawn_dropkick",
      r: "rook_missile",
      n: "knight_uppercut",
      b: "bishop_720_quickscope",
      q: "queen_anime_slash",
      k: "king_banhammer",
    },
  },
  {
    id: "slapstick",
    label: "Slapstick",
    loadout: {
      p: "pawn_bonk",
      r: "rook_anvil",
      n: "knight_suplex",
      b: "bishop_360_noscope",
      q: "queen_blackhole",
      k: "king_banhammer",
    },
  },
];

export type KillModifier =
  | "giant_slayer"
  | "royal_execution"
  | "killing_spree"
  | "rampage"
  | "checkmate_finale";

export interface CutsceneRequest {
  id: string;
  killId: KillId;
  attacker: PieceType;
  victim: PieceType;
  fromSquare: Square;
  toSquare: Square;
  attackerColor: PieceColor;
  victimColor: PieceColor;
  promotedTo?: PieceType;
  specialType?: SpecialKillType;
  feedText: string;
  modifier?: KillModifier;
  modifierLabel?: string;
  modifierColor?: string;
}

export function isKillId(value: unknown): value is KillId {
  return typeof value === "string" && value in KILL_CATALOG;
}

export function isKillValidForPiece(killId: KillId, piece: PieceType): boolean {
  return KILL_CATALOG[killId].piece === piece;
}

export function formatKillFeedText(
  attacker: PieceType,
  victim: PieceType,
  killId: KillId
): string {
  const names: Record<PieceType, string> = {
    p: "PAWN",
    n: "KNIGHT",
    b: "BISHOP",
    r: "ROOK",
    q: "QUEEN",
    k: "KING",
  };
  const meta = KILL_CATALOG[killId];
  if (meta.specialType === "promotion") {
    return `${names[attacker]} ${meta.feedVerb}`;
  }
  return `${names[attacker]} ${meta.feedVerb} ${names[victim]}`;
}

export type AudioIntensityMode = "unhinged" | "balanced";

export type CutsceneMood =
  | "neutral"
  | "tactical"
  | "inferno"
  | "anime"
  | "void"
  | "nuclear"
  | "royal"
  | "comic";

export type HudCueEvent =
  | { type: "hitmarker"; durationMs: number; crit?: boolean }
  | { type: "scope_flash"; durationMs: number }
  | { type: "screen_flash"; color: string; opacity: number; durationMs: number }
  | { type: "vignette"; color: string; intensity: number; durationMs: number }
  | { type: "speed_lines"; active: boolean; color?: string }
  | { type: "feed_banner"; text: string; subtext?: string; durationMs?: number }
  | { type: "impact_frame"; style?: "bw" | "invert" | "crimson" | "gold"; durationMs?: number }
  | { type: "chromatic_glitch"; intensity?: number; durationMs?: number }
  | { type: "screen_shake"; intensity?: number; durationMs?: number }
  | { type: "impact_callout"; text: string; subtext?: string; color?: string; durationMs?: number };

export interface VfxPoolAPI {
  spawnSpark: (
    pos: THREE.Vector3,
    vel: THREE.Vector3,
    color: string,
    size?: number,
    life?: number
  ) => void;
  spawnFire: (
    pos: THREE.Vector3,
    vel: THREE.Vector3,
    size?: number,
    life?: number,
    color?: string
  ) => void;
  spawnSmoke: (
    pos: THREE.Vector3,
    vel: THREE.Vector3,
    size?: number,
    life?: number,
    color?: string
  ) => void;
  spawnShard: (
    pos: THREE.Vector3,
    vel: THREE.Vector3,
    color: string,
    size?: number,
    life?: number
  ) => void;
  spawnTracer: (
    from: THREE.Vector3,
    to: THREE.Vector3,
    color: string,
    thickness?: number,
    life?: number
  ) => void;
  spawnRing: (
    pos: THREE.Vector3,
    color: string,
    startRadius?: number,
    endRadius?: number,
    life?: number,
    normal?: THREE.Vector3
  ) => void;
  spawnCasing: (
    pos: THREE.Vector3,
    vel: THREE.Vector3,
    life?: number
  ) => void;
  flashLight: (
    pos: THREE.Vector3,
    color: string,
    intensity: number,
    distance?: number,
    life?: number
  ) => void;
  reset: () => void;
}

export interface CameraOverrideState {
  active: boolean;
  position: THREE.Vector3;
  lookAt: THREE.Vector3;
  fov: number;
  shakeIntensity: number;
  timeScale: number;
}

export interface CameraRigAPI {
  setCutscenePose: (
    pos: THREE.Vector3,
    lookAt: THREE.Vector3,
    fov?: number
  ) => void;
  addShake: (intensity: number) => void;
  setTimeScale: (scale: number) => void;
  hitStop: (durationSec: number) => void;
  /** Optional Dutch-tilt camera roll in radians during cutscenes. */
  setRoll?: (radians: number) => void;
  /** Optional instant decaying FOV slam punch in degrees. */
  punchFov?: (deltaDegrees: number) => void;
}

export interface KillAnimationContext {
  three: typeof THREE;
  sceneGroup: THREE.Group;
  attackerMesh: THREE.Object3D;
  victimMesh: THREE.Object3D;
  attackerStart: THREE.Vector3;
  victimStart: THREE.Vector3;
  attackerColor: PieceColor;
  victimColor: PieceColor;
  attackerType: PieceType;
  victimType: PieceType;
  promotedTo?: PieceType;
  vfx: VfxPoolAPI;
  camera: CameraRigAPI;
  emitHud: (cue: HudCueEvent) => void;
  playSfx: (cue: string, gain?: number) => void;
  /** Optional dramatic cutscene lighting/backdrop takeover. */
  setMood?: (mood: CutsceneMood, intensity?: number) => void;
  duration: number;
  state: Record<string, unknown>;
}

export interface KillAnimationModule {
  setup?: (ctx: KillAnimationContext) => void;
  update: (
    ctx: KillAnimationContext,
    t: number,
    dt: number,
    elapsed: number
  ) => void;
  cleanup?: (ctx: KillAnimationContext) => void;
}
