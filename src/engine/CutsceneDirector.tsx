"use client";

import { useEffect, useRef, type MutableRefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import type { Square } from "@/types/chess";
import {
  KILL_CATALOG,
  type CutsceneMood,
  type CutsceneRequest,
  type HudCueEvent,
  type KillAnimationContext,
  type KillAnimationModule,
} from "@/types/kill";
import { getEnPassantCapturedSquare, squareToWorld } from "./boardCoords";
import type { CameraRigController, OrbitControlsLike } from "./cameraRig";
import { getKillAnimation } from "./kills/registry";
import { getPieceGeometry } from "./pieceGeometries";
import type { VfxPoolManager } from "./vfxPool";

export interface HiddenCutsceneSquares {
  from: Square;
  to: Square;
  extra: Square | null;
}

export interface CutsceneMoodTarget {
  mood: CutsceneMood;
  intensity: number;
}

export interface CutsceneDirectorProps {
  activeCutscene: CutsceneRequest | null;
  skipCutsceneNonce: number;
  vfxManager: VfxPoolManager;
  cameraRig: CameraRigController;
  controlsRef: MutableRefObject<OrbitControlsLike | null>;
  whitePieceMat: THREE.MeshStandardMaterial;
  blackPieceMat: THREE.MeshStandardMaterial;
  hiddenSquaresRef: MutableRefObject<HiddenCutsceneSquares | null>;
  moodTargetRef: MutableRefObject<CutsceneMoodTarget>;
  onCutsceneComplete: (cutsceneId: string) => void;
  onHudCue: (cue: HudCueEvent) => void;
  onPlaySfx: (cue: string, gain?: number) => void;
}

interface ActiveSession {
  id: string;
  anim: KillAnimationModule;
  ctx: KillAnimationContext;
  duration: number;
  elapsed: number;
  wallElapsed: number;
  maxWallSec: number;
}

/**
 * Strictly disposes every temporary geometry, material, and texture inside a cutscene group,
 * while NEVER disposing geometries/materials/textures flagged with userData.shared = true.
 */
function disposeObjectTree(root: THREE.Object3D): void {
  const disposedGeoms = new Set<THREE.BufferGeometry>();
  const disposedMats = new Set<THREE.Material>();
  const disposedTexs = new Set<THREE.Texture>();

  root.traverse((obj) => {
    const maybeMesh = obj as THREE.Mesh;
    if (maybeMesh.geometry) {
      const geom = maybeMesh.geometry;
      if (!geom.userData?.shared && !disposedGeoms.has(geom)) {
        disposedGeoms.add(geom);
        geom.dispose();
      }
    }

    if (maybeMesh.material) {
      const mats = Array.isArray(maybeMesh.material)
        ? maybeMesh.material
        : [maybeMesh.material];
      for (const mat of mats) {
        if (!mat || mat.userData?.shared || disposedMats.has(mat)) continue;
        disposedMats.add(mat);

        const rec = mat as unknown as Record<string, unknown>;
        for (const key in rec) {
          const val = rec[key];
          if (val && typeof val === "object" && (val as THREE.Texture).isTexture) {
            const tex = val as THREE.Texture;
            if (!tex.userData?.shared && !disposedTexs.has(tex)) {
              disposedTexs.add(tex);
              tex.dispose();
            }
          }
        }
        mat.dispose();
      }
    }
  });

  while (root.children.length > 0) {
    root.remove(root.children[0]);
  }
}

export function CutsceneDirector({
  activeCutscene,
  skipCutsceneNonce,
  vfxManager,
  cameraRig,
  controlsRef,
  whitePieceMat,
  blackPieceMat,
  hiddenSquaresRef,
  moodTargetRef,
  onCutsceneComplete,
  onHudCue,
  onPlaySfx,
}: CutsceneDirectorProps) {
  const { camera } = useThree();
  const sceneGroupRef = useRef<THREE.Group>(null);
  const sessionRef = useRef<ActiveSession | null>(null);
  const completedIdRef = useRef<string | null>(null);
  const lastSkipNonceRef = useRef<number>(skipCutsceneNonce);

  // Latest callback refs so useFrame never triggers stale closures or extra effect runs
  const onCompleteRef = useRef(onCutsceneComplete);
  const onHudCueRef = useRef(onHudCue);
  const onPlaySfxRef = useRef(onPlaySfx);
  onCompleteRef.current = onCutsceneComplete;
  onHudCueRef.current = onHudCue;
  onPlaySfxRef.current = onPlaySfx;

  const teardownSession = (notifyComplete: boolean) => {
    const session = sessionRef.current;
    sessionRef.current = null;

    if (session) {
      try {
        session.anim.cleanup?.(session.ctx);
      } catch (err) {
        console.error("[CutsceneDirector] cleanup error:", err);
      }
    }

    if (sceneGroupRef.current) {
      disposeObjectTree(sceneGroupRef.current);
    }

    vfxManager.reset();
    hiddenSquaresRef.current = null;
    moodTargetRef.current.mood = "neutral";
    moodTargetRef.current.intensity = 0;

    if (cameraRig.isCutsceneActive) {
      cameraRig.endCutscene(controlsRef.current);
    }

    onHudCueRef.current({ type: "speed_lines", active: false });

    if (notifyComplete && session && completedIdRef.current !== session.id) {
      completedIdRef.current = session.id;
      onCompleteRef.current(session.id);
    }
  };

  // Start or clear cutscene when activeCutscene changes
  useEffect(() => {
    const group = sceneGroupRef.current;
    if (!group) return;

    if (!activeCutscene) {
      if (sessionRef.current) {
        teardownSession(false);
      }
      return;
    }

    // Already completed or currently running this exact cutscene id
    if (
      sessionRef.current?.id === activeCutscene.id ||
      completedIdRef.current === activeCutscene.id
    ) {
      return;
    }

    // Clean up any previous cutscene cleanly before starting the next
    if (sessionRef.current) {
      teardownSession(false);
    }

    vfxManager.reset();
    disposeObjectTree(group);
    moodTargetRef.current.mood = "neutral";
    moodTargetRef.current.intensity = 0;

    const attackerStart = squareToWorld(activeCutscene.fromSquare);
    const victimStart = squareToWorld(activeCutscene.toSquare);

    // Clone piece materials so animations can tint/fade/glow stand-in meshes freely
    // without mutating shared board materials. Shared Staunton geometries have userData.shared = true.
    const attackerMat = (
      activeCutscene.attackerColor === "w" ? whitePieceMat : blackPieceMat
    ).clone();
    attackerMat.userData.shared = false;

    const victimMat = (
      activeCutscene.victimColor === "w" ? whitePieceMat : blackPieceMat
    ).clone();
    victimMat.userData.shared = false;

    const attackerMesh = new THREE.Mesh(
      getPieceGeometry(activeCutscene.attacker),
      attackerMat
    );
    attackerMesh.name = "cutscene-attacker";
    attackerMesh.castShadow = true;
    attackerMesh.receiveShadow = true;
    attackerMesh.position.copy(attackerStart);
    attackerMesh.rotation.y = activeCutscene.attackerColor === "w" ? 0 : Math.PI;

    const victimMesh = new THREE.Mesh(
      getPieceGeometry(activeCutscene.victim),
      victimMat
    );
    victimMesh.name = "cutscene-victim";
    victimMesh.castShadow = true;
    victimMesh.receiveShadow = true;
    victimMesh.position.copy(victimStart);
    victimMesh.rotation.y = activeCutscene.victimColor === "w" ? 0 : Math.PI;

    // For non-capture promotions where attacker and target share a square, hide the stand-in victim
    if (
      activeCutscene.specialType === "promotion" &&
      activeCutscene.fromSquare === activeCutscene.toSquare
    ) {
      victimMesh.visible = false;
    }

    group.add(attackerMesh, victimMesh);

    const extraSquare =
      activeCutscene.specialType === "en_passant"
        ? getEnPassantCapturedSquare(activeCutscene.fromSquare, activeCutscene.toSquare)
        : null;

    hiddenSquaresRef.current = {
      from: activeCutscene.fromSquare,
      to: activeCutscene.toSquare,
      extra: extraSquare,
    };

    const meta = KILL_CATALOG[activeCutscene.killId];
    const duration = meta ? meta.durationSec : 4.6;
    const anim = getKillAnimation(activeCutscene.killId);

    const ctx: KillAnimationContext = {
      three: THREE,
      sceneGroup: group,
      attackerMesh,
      victimMesh,
      attackerStart,
      victimStart,
      attackerColor: activeCutscene.attackerColor,
      victimColor: activeCutscene.victimColor,
      attackerType: activeCutscene.attacker,
      victimType: activeCutscene.victim,
      promotedTo: activeCutscene.promotedTo,
      vfx: vfxManager.api,
      camera: cameraRig.api,
      emitHud: (cue: HudCueEvent) => onHudCueRef.current(cue),
      playSfx: (cue: string, gain?: number) => onPlaySfxRef.current(cue, gain),
      setMood: (mood: CutsceneMood, intensity = 1) => {
        const safeIntensity = Number.isFinite(intensity)
          ? THREE.MathUtils.clamp(intensity, 0, 1.5)
          : 1;
        if (mood === "neutral" || safeIntensity <= 0) {
          moodTargetRef.current.mood = "neutral";
          moodTargetRef.current.intensity = 0;
        } else {
          moodTargetRef.current.mood = mood;
          moodTargetRef.current.intensity = safeIntensity;
        }
      },
      duration,
      state: {},
    };

    cameraRig.beginCutscene(camera as THREE.PerspectiveCamera, controlsRef.current);

    onHudCueRef.current({
      type: "feed_banner",
      text: activeCutscene.feedText,
      durationMs: Math.round(duration * 1000),
    });

    try {
      anim.setup?.(ctx);
    } catch (err) {
      console.error(`[CutsceneDirector] setup error for ${activeCutscene.killId}:`, err);
    }

    sessionRef.current = {
      id: activeCutscene.id,
      anim,
      ctx,
      duration,
      elapsed: 0,
      wallElapsed: 0,
      maxWallSec: Math.max(duration + 2.4, duration * 1.65),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCutscene]);

  // Handle instant skip request
  useEffect(() => {
    if (skipCutsceneNonce === lastSkipNonceRef.current) return;
    lastSkipNonceRef.current = skipCutsceneNonce;
    if (sessionRef.current) {
      teardownSession(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [skipCutsceneNonce]);

  // Strict cleanup on unmount
  useEffect(() => {
    return () => {
      teardownSession(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 100% ref-driven per-frame orchestrator (ZERO React setState inside useFrame!)
  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const session = sessionRef.current;

    if (session) {
      const { scaledDt, hitStopped } = cameraRig.stepTiming(dt);
      vfxManager.update(scaledDt);

      session.wallElapsed += dt;
      if (!hitStopped) {
        // Respect slow-mo timeScale while guaranteeing forward progress
        const minStep = dt * 0.16;
        session.elapsed += Math.max(scaledDt, minStep);
      }

      const t = Math.min(1, session.elapsed / session.duration);
      try {
        session.anim.update(session.ctx, t, scaledDt, session.elapsed);
      } catch (err) {
        console.error("[CutsceneDirector] update error:", err);
        teardownSession(true);
        return;
      }

      cameraRig.update(camera as THREE.PerspectiveCamera, controlsRef.current, dt);

      if (t >= 1 || session.wallElapsed >= session.maxWallSec) {
        teardownSession(true);
      }
    } else {
      vfxManager.update(dt);
      cameraRig.update(camera as THREE.PerspectiveCamera, controlsRef.current, dt);
    }
  });

  return <group ref={sceneGroupRef} name="gambit-cutscene-group" />;
}
