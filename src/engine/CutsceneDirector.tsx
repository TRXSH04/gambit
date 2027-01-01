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
import {
  areKillPacksLoaded,
  getKillAnimation,
  preloadKillPacks,
} from "./kills/registry";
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
  userSlowMo?: boolean;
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
  onMoodChange?: (mood: CutsceneMood) => void;
}

interface ActiveSession {
  id: string;
  anim: KillAnimationModule;
  ctx: KillAnimationContext;
  duration: number;
  elapsed: number;
  wallElapsed: number;
  maxWallSec: number;
  modifierBonusFired: boolean;
  modifierImpactStyle: "gold" | "crimson" | null;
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
  userSlowMo = false,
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
  onMoodChange,
}: CutsceneDirectorProps) {
  const { camera, invalidate } = useThree();
  const sceneGroupRef = useRef<THREE.Group>(null);
  const sessionRef = useRef<ActiveSession | null>(null);
  const pendingCutsceneIdRef = useRef<string | null>(null);
  const completedIdRef = useRef<string | null>(null);
  const lastSkipNonceRef = useRef<number>(skipCutsceneNonce);
  const lastReportedMoodRef = useRef<CutsceneMood>("neutral");

  // Latest callback refs so useFrame never triggers stale closures or extra effect runs
  const onCompleteRef = useRef(onCutsceneComplete);
  const onHudCueRef = useRef(onHudCue);
  const onPlaySfxRef = useRef(onPlaySfx);
  const onMoodChangeRef = useRef(onMoodChange);
  onCompleteRef.current = onCutsceneComplete;
  onHudCueRef.current = onHudCue;
  onPlaySfxRef.current = onPlaySfx;
  onMoodChangeRef.current = onMoodChange;

  useEffect(() => {
    cameraRig.setUserTimeScale(userSlowMo ? 0.3 : 1.0);
  }, [userSlowMo, cameraRig]);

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
    if (lastReportedMoodRef.current !== "neutral") {
      lastReportedMoodRef.current = "neutral";
      onMoodChangeRef.current?.("neutral");
    }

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
      pendingCutsceneIdRef.current = null;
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

    let cancelled = false;

    const startCutsceneSession = (cutscene: CutsceneRequest) => {
      if (
        cancelled ||
        sessionRef.current?.id === cutscene.id ||
        completedIdRef.current === cutscene.id
      ) {
        return;
      }

      const activeGroup = sceneGroupRef.current;
      if (!activeGroup) return;

      pendingCutsceneIdRef.current = null;
      vfxManager.reset();
      disposeObjectTree(activeGroup);
      moodTargetRef.current.mood = "neutral";
      moodTargetRef.current.intensity = 0;

      const attackerStart = squareToWorld(cutscene.fromSquare);
      const victimStart = squareToWorld(cutscene.toSquare);

      // Clone piece materials so animations can tint/fade/glow stand-in meshes freely
      // without mutating shared board materials. Shared Staunton geometries have userData.shared = true.
      const attackerMat = (
        cutscene.attackerColor === "w" ? whitePieceMat : blackPieceMat
      ).clone();
      attackerMat.userData.shared = false;

      const victimMat = (
        cutscene.victimColor === "w" ? whitePieceMat : blackPieceMat
      ).clone();
      victimMat.userData.shared = false;

      const attackerMesh = new THREE.Mesh(
        getPieceGeometry(cutscene.attacker),
        attackerMat
      );
      attackerMesh.name = "cutscene-attacker";
      attackerMesh.castShadow = true;
      attackerMesh.receiveShadow = true;
      attackerMesh.position.copy(attackerStart);
      attackerMesh.rotation.y = cutscene.attackerColor === "w" ? 0 : Math.PI;

      const victimMesh = new THREE.Mesh(
        getPieceGeometry(cutscene.victim),
        victimMat
      );
      victimMesh.name = "cutscene-victim";
      victimMesh.castShadow = true;
      victimMesh.receiveShadow = true;
      victimMesh.position.copy(victimStart);
      victimMesh.rotation.y = cutscene.victimColor === "w" ? 0 : Math.PI;

      // For non-capture promotions where attacker and target share a square, hide the stand-in victim
      if (
        cutscene.specialType === "promotion" &&
        cutscene.fromSquare === cutscene.toSquare
      ) {
        victimMesh.visible = false;
      }

      activeGroup.add(attackerMesh, victimMesh);

      const extraSquare =
        cutscene.specialType === "en_passant"
          ? getEnPassantCapturedSquare(cutscene.fromSquare, cutscene.toSquare)
          : null;

      hiddenSquaresRef.current = {
        from: cutscene.fromSquare,
        to: cutscene.toSquare,
        extra: extraSquare,
      };

      const meta = KILL_CATALOG[cutscene.killId];
      const duration = meta ? meta.durationSec : 4.6;
      const anim = getKillAnimation(cutscene.killId);

      const ctx: KillAnimationContext = {
        three: THREE,
        sceneGroup: activeGroup,
        attackerMesh,
        victimMesh,
        attackerStart,
        victimStart,
        attackerColor: cutscene.attackerColor,
        victimColor: cutscene.victimColor,
        attackerType: cutscene.attacker,
        victimType: cutscene.victim,
        promotedTo: cutscene.promotedTo,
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
            if (lastReportedMoodRef.current !== "neutral") {
              lastReportedMoodRef.current = "neutral";
              onMoodChangeRef.current?.("neutral");
            }
          } else {
            moodTargetRef.current.mood = mood;
            moodTargetRef.current.intensity = safeIntensity;
            if (lastReportedMoodRef.current !== mood) {
              lastReportedMoodRef.current = mood;
              onMoodChangeRef.current?.(mood);
            }
          }
        },
        duration,
        state: {},
      };

      cameraRig.beginCutscene(camera as THREE.PerspectiveCamera, controlsRef.current);
      invalidate();

      onHudCueRef.current({
        type: "feed_banner",
        text: cutscene.feedText,
        subtext: cutscene.modifierLabel,
        durationMs: Math.round(duration * 1000),
      });

      try {
        anim.setup?.(ctx);
      } catch (err) {
        console.error(`[CutsceneDirector] setup error for ${cutscene.killId}:`, err);
      }

      const modifierImpactStyle: "gold" | "crimson" | null = cutscene.modifier
        ? cutscene.modifier === "giant_slayer" ||
          cutscene.modifier === "royal_execution"
          ? "gold"
          : "crimson"
        : null;

      sessionRef.current = {
        id: cutscene.id,
        anim,
        ctx,
        duration,
        elapsed: 0,
        wallElapsed: 0,
        maxWallSec: Math.max(duration + 2.4, duration * 1.65),
        modifierBonusFired: false,
        modifierImpactStyle,
      };
    };

    if (areKillPacksLoaded()) {
      startCutsceneSession(activeCutscene);
    } else {
      pendingCutsceneIdRef.current = activeCutscene.id;
      void preloadKillPacks().then(() => {
        startCutsceneSession(activeCutscene);
      });
    }

    return () => {
      cancelled = true;
      if (pendingCutsceneIdRef.current === activeCutscene.id) {
        pendingCutsceneIdRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCutscene]);

  // Handle instant skip request
  useEffect(() => {
    if (skipCutsceneNonce === lastSkipNonceRef.current) return;
    lastSkipNonceRef.current = skipCutsceneNonce;
    if (sessionRef.current) {
      teardownSession(true);
    } else if (pendingCutsceneIdRef.current) {
      const pendingId = pendingCutsceneIdRef.current;
      pendingCutsceneIdRef.current = null;
      if (completedIdRef.current !== pendingId) {
        completedIdRef.current = pendingId;
        onCompleteRef.current(pendingId);
      }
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

      session.wallElapsed += dt * cameraRig.currentUserTimeScale;
      if (!hitStopped) {
        // Respect slow-mo timeScale while guaranteeing forward progress
        const minStep = dt * 0.16 * cameraRig.currentUserTimeScale;
        session.elapsed += Math.max(scaledDt, minStep);
      }

      const t = Math.min(1, session.elapsed / session.duration);
      if (
        session.modifierImpactStyle &&
        !session.modifierBonusFired &&
        t >= 0.44
      ) {
        session.modifierBonusFired = true;
        cameraRig.api.hitStop(0.04);
        onHudCueRef.current({
          type: "impact_frame",
          style: session.modifierImpactStyle,
          durationMs: 110,
        });
      }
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
