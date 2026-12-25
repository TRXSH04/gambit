import * as THREE from "three";
import { beforeAll, describe, expect, it } from "vitest";
import {
  ALL_KILL_IDS,
  KILLS_BY_PIECE,
  KILL_CATALOG,
  SPECIAL_KILL_IDS,
  type KillAnimationContext,
  type KillId,
  type VfxPoolAPI,
} from "@/types/kill";
import type { PieceType } from "@/types/chess";
import {
  KILL_ANIMATIONS,
  isKillRegistered,
  preloadKillPacks,
} from "@/engine/kills/registry";
import { getPieceGeometry } from "@/engine/pieceGeometries";

const EXPECTED_KILL_IDS: KillId[] = [
  // Pawn (5)
  "pawn_dropkick",
  "pawn_bat",
  "pawn_glock",
  "pawn_grenade",
  "pawn_bonk",
  // Rook (4)
  "rook_missile",
  "rook_minigun",
  "rook_tank",
  "rook_anvil",
  // Knight (4)
  "knight_suplex",
  "knight_uppercut",
  "knight_shotgun",
  "knight_roundhouse",
  // Bishop (2)
  "bishop_360_noscope",
  "bishop_720_quickscope",
  // Queen (4)
  "queen_anime_slash",
  "queen_orbital_laser",
  "queen_airstrike",
  "queen_blackhole",
  // King (2)
  "king_golden_nuke",
  "king_banhammer",
  // Special (3)
  "special_checkmate",
  "special_promotion",
  "special_en_passant",
];

function hasInvalidNumber(v: THREE.Vector3): boolean {
  return !Number.isFinite(v.x) || !Number.isFinite(v.y) || !Number.isFinite(v.z);
}

function createMockVfx(): VfxPoolAPI {
  const noop = () => {};
  return {
    spawnSpark: noop,
    spawnFire: noop,
    spawnSmoke: noop,
    spawnShard: noop,
    spawnTracer: noop,
    spawnRing: noop,
    spawnCasing: noop,
    flashLight: noop,
    reset: noop,
  };
}

describe("kills registry and Staunton geometries", () => {
  beforeAll(async () => {
    await preloadKillPacks();
  });

  it("registers all 24 exact KillIds in both KILL_CATALOG and KILL_ANIMATIONS", () => {
    expect(ALL_KILL_IDS).toHaveLength(24);
    expect(new Set(ALL_KILL_IDS)).toEqual(new Set(EXPECTED_KILL_IDS));
    expect(KILLS_BY_PIECE.p).toHaveLength(5);
    expect(KILLS_BY_PIECE.r).toHaveLength(4);
    expect(KILLS_BY_PIECE.n).toHaveLength(4);
    expect(KILLS_BY_PIECE.b).toHaveLength(2);
    expect(KILLS_BY_PIECE.q).toHaveLength(4);
    expect(KILLS_BY_PIECE.k).toHaveLength(2);
    expect(SPECIAL_KILL_IDS).toHaveLength(3);

    for (const id of EXPECTED_KILL_IDS) {
      expect(KILL_CATALOG[id], `KILL_CATALOG missing ${id}`).toBeDefined();
      expect(isKillRegistered(id), `KILL_ANIMATIONS missing real registration for ${id}`).toBe(true);
      expect(typeof KILL_ANIMATIONS[id].update).toBe("function");
    }
  });

  it("runs every one of the 24 animations through setup, 30 update frames, and cleanup cleanly", () => {
    for (const id of EXPECTED_KILL_IDS) {
      const meta = KILL_CATALOG[id];
      const anim = KILL_ANIMATIONS[id];
      const sceneGroup = new THREE.Group();
      const attackerMesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.4, 0.8, 0.4),
        new THREE.MeshBasicMaterial()
      );
      const victimMesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.4, 0.8, 0.4),
        new THREE.MeshBasicMaterial()
      );

      let lastCamPos = new THREE.Vector3();
      let lastLookAt = new THREE.Vector3();
      let lastFov = 42;
      let lastTimeScale = 1;

      const attackerType: PieceType = meta.piece === "special" ? "p" : meta.piece;
      const victimType: PieceType = meta.specialType === "checkmate" ? "k" : "p";

      const ctx: KillAnimationContext = {
        three: THREE,
        sceneGroup,
        attackerMesh,
        victimMesh,
        attackerStart: new THREE.Vector3(-1, 0, 1),
        victimStart: new THREE.Vector3(1, 0, -1),
        attackerColor: "w",
        victimColor: "b",
        attackerType,
        victimType,
        promotedTo: meta.specialType === "promotion" ? "q" : undefined,
        vfx: createMockVfx(),
        camera: {
          setCutscenePose(pos, lookAt, fov) {
            lastCamPos = pos.clone();
            lastLookAt = lookAt.clone();
            if (fov !== undefined) lastFov = fov;
          },
          addShake(intensity) {
            expect(Number.isFinite(intensity), `${id} shake NaN`).toBe(true);
          },
          setTimeScale(scale) {
            lastTimeScale = scale;
          },
          hitStop(sec) {
            expect(Number.isFinite(sec), `${id} hitStop NaN`).toBe(true);
          },
        },
        emitHud: () => {},
        playSfx: () => {},
        duration: meta.durationSec,
        state: {},
      };

      expect(() => anim.setup?.(ctx), `${id} setup threw`).not.toThrow();

      const frames = 30;
      const dt = meta.durationSec / frames;
      for (let i = 0; i <= frames; i++) {
        const t = i / frames;
        const elapsed = t * meta.durationSec;
        expect(() => anim.update(ctx, t, dt, elapsed), `${id} update threw at t=${t}`).not.toThrow();

        expect(hasInvalidNumber(attackerMesh.position), `${id} attacker pos NaN`).toBe(false);
        expect(hasInvalidNumber(attackerMesh.scale), `${id} attacker scale NaN`).toBe(false);
        expect(hasInvalidNumber(victimMesh.position), `${id} victim pos NaN`).toBe(false);
        expect(hasInvalidNumber(victimMesh.scale), `${id} victim scale NaN`).toBe(false);
        expect(hasInvalidNumber(lastCamPos), `${id} camPos NaN`).toBe(false);
        expect(hasInvalidNumber(lastLookAt), `${id} lookAt NaN`).toBe(false);
        expect(Number.isFinite(lastFov), `${id} fov NaN`).toBe(true);
        expect(Number.isFinite(lastTimeScale), `${id} timeScale NaN`).toBe(true);
      }

      // Ensure zero spawned THREE.Light objects and zero userData.shared=true on temp props
      sceneGroup.traverse((obj) => {
        expect(obj instanceof THREE.Light, `${id} spawned THREE.Light in sceneGroup`).toBe(false);
        if (obj instanceof THREE.Mesh) {
          expect(obj.geometry.userData?.shared, `${id} marked temp geometry shared`).not.toBe(true);
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const mat of mats) {
            expect(mat.userData?.shared, `${id} marked temp material shared`).not.toBe(true);
          }
        }
      });

      expect(() => anim.cleanup?.(ctx), `${id} cleanup threw`).not.toThrow();

      // Dispose mock meshes
      attackerMesh.geometry.dispose();
      (attackerMesh.material as THREE.Material).dispose();
      victimMesh.geometry.dispose();
      (victimMesh.material as THREE.Material).dispose();
    }
  });

  it("generates valid non-empty cached Staunton geometries with shared=true and base y≈0", () => {
    const pieces: PieceType[] = ["p", "n", "b", "r", "q", "k"];
    for (const type of pieces) {
      const g1 = getPieceGeometry(type);
      const g2 = getPieceGeometry(type);
      expect(g1).toBe(g2); // Singleton cached
      expect(g1.userData.shared).toBe(true);

      const pos = g1.getAttribute("position");
      expect(pos).toBeDefined();
      expect(pos.count).toBeGreaterThan(100);

      g1.computeBoundingBox();
      expect(g1.boundingBox).not.toBeNull();
      expect(Math.abs(g1.boundingBox!.min.y)).toBeLessThan(0.01);
      expect(g1.boundingBox!.max.y).toBeGreaterThan(0.6);
      expect(g1.boundingBox!.max.y).toBeLessThan(1.7);
    }
  });
});
