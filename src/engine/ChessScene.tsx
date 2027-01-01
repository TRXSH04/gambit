"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
} from "react";
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import type { PieceColor, Square } from "@/types/chess";
import type { CutsceneMood, CutsceneRequest, HudCueEvent } from "@/types/kill";
import type { ThemeDefinition } from "@/types/theme";
import { deriveBoard3DPalette } from "@/themes/themeEngine";
import {
  FILES,
  RANKS,
  getEnPassantCapturedSquare,
  isLightSquareIndices,
  parseFenToPieces,
  squareToWorld,
  worldToSquare,
  type ParsedPiece,
} from "./boardCoords";
import {
  CameraRigController,
  type CameraMode,
  type OrbitControlsLike,
} from "./cameraRig";
import {
  CutsceneDirector,
  type CutsceneMoodTarget,
  type HiddenCutsceneSquares,
} from "./CutsceneDirector";
import { preloadKillPacks } from "./kills/registry";
import { getPieceGeometry, warmPieceGeometries } from "./pieceGeometries";
import {
  createBoardMicroGrainTexture,
  createStudioEnvironmentMap,
} from "./proceduralTextures";
import { VfxPoolManager } from "./vfxPool";

export type { CameraMode };
export type QualityPreset = "auto" | "high" | "eco";

export interface PremoveSpec {
  from: Square;
  to: Square;
}

export interface ChessSceneProps {
  fen: string;
  orientation: PieceColor;
  theme: ThemeDefinition;
  cameraMode: CameraMode;
  cameraResetNonce: number;
  quality: QualityPreset;
  interactive: boolean;
  selectedSquare: Square | null;
  legalTargets: Square[];
  lastMove: { from: Square; to: Square } | null;
  checkSquare: Square | null;
  premove?: PremoveSpec | null;
  canPremove?: boolean;
  myColor?: PieceColor | null;
  activeCutscene: CutsceneRequest | null;
  skipCutsceneNonce: number;
  userSlowMo?: boolean;
  paused?: boolean;
  onSquareClick: (square: Square) => void;
  onCancelPremove?: () => void;
  onCutsceneComplete: (cutsceneId: string) => void;
  onHudCue: (cue: HudCueEvent) => void;
  onPlaySfx: (cue: string, gain?: number) => void;
  onMoodChange?: (mood: CutsceneMood) => void;
  captureFnRef?: MutableRefObject<(() => string | null) | null>;
}

const ARROW_COLOR_DEFAULT = "#f59e0b";
const ARROW_COLOR_SHIFT = "#22c55e";
const ARROW_COLOR_CTRL = "#ef4444";
const ARROW_COLOR_ALT = "#38bdf8";
const ANNOTATION_COLORS = [
  ARROW_COLOR_DEFAULT,
  ARROW_COLOR_SHIFT,
  ARROW_COLOR_CTRL,
  ARROW_COLOR_ALT,
] as const;

interface DrawnArrow3D {
  from: Square;
  to: Square;
  color: string;
}

function getAnnotationColor3D(
  e: {
    shiftKey: boolean;
    ctrlKey: boolean;
    metaKey: boolean;
    altKey: boolean;
  },
  trigger: "right" | "modifier" = "right"
): string {
  if (trigger === "modifier") {
    if (e.ctrlKey || e.metaKey) return ARROW_COLOR_CTRL;
    if (e.altKey) return ARROW_COLOR_SHIFT;
    return ARROW_COLOR_DEFAULT;
  }
  if (e.ctrlKey || e.metaKey) return ARROW_COLOR_CTRL;
  if (e.shiftKey) return ARROW_COLOR_SHIFT;
  if (e.altKey) return ARROW_COLOR_ALT;
  return ARROW_COLOR_DEFAULT;
}

/**
 * Creates a crisp, single-polygon flat 3D arrow ShapeGeometry lying on XZ (y = 0).
 * Knight jumps render as Chess.com-style 90-degree L-shaped bent arrows (2-square leg first,
 * then 1-square turn into arrowhead); all other pairs render as straight arrows.
 * Caller owns disposal of the returned geometry!
 */
function createArrow3DGeometry(from: Square, to: Square): THREE.ShapeGeometry {
  const fromPos = squareToWorld(from);
  const toPos = squareToWorld(to);

  const ax = fromPos.x;
  const az = fromPos.z;
  const bx = toPos.x;
  const bz = toPos.z;

  const dFile = to.charCodeAt(0) - from.charCodeAt(0);
  const dRank = to.charCodeAt(1) - from.charCodeAt(1);
  const absFile = Math.abs(dFile);
  const absRank = Math.abs(dRank);

  const startOffset = 0.28;
  const tipOffset = 0.12;
  const headLength = 0.34;
  const halfShaft = 0.105;
  const halfHead = 0.245;

  const shape = new THREE.Shape();
  // Map world (x, z) -> 2D shape (x, -z) so rotateX(-PI/2) places vertices exactly at (x, 0, z)
  const moveToWorld = (x: number, z: number) => shape.moveTo(x, -z);
  const lineToWorld = (x: number, z: number) => shape.lineTo(x, -z);

  if ((absFile === 2 && absRank === 1) || (absFile === 1 && absRank === 2)) {
    // 2-square leg first (horizontal if |dFile| === 2, vertical if |dRank| === 2)
    const ex = absFile === 2 ? bx : ax;
    const ez = absFile === 2 ? az : bz;

    const u1x = Math.sign(ex - ax);
    const u1z = Math.sign(ez - az);
    const u2x = Math.sign(bx - ex);
    const u2z = Math.sign(bz - ez);

    const sx = ax + u1x * startOffset;
    const sz = az + u1z * startOffset;
    const tx = bx + u2x * tipOffset;
    const tz = bz + u2z * tipOffset;
    const hbx = tx - u2x * headLength;
    const hbz = tz - u2z * headLength;

    const ox = ex + u1x * halfShaft - u2x * halfShaft;
    const oz = ez + u1z * halfShaft - u2z * halfShaft;
    const ix = ex - u1x * halfShaft + u2x * halfShaft;
    const iz = ez - u1z * halfShaft + u2z * halfShaft;

    moveToWorld(sx - u2x * halfShaft, sz - u2z * halfShaft);
    lineToWorld(ox, oz);
    lineToWorld(hbx + u1x * halfShaft, hbz + u1z * halfShaft);
    lineToWorld(hbx + u1x * halfHead, hbz + u1z * halfHead);
    lineToWorld(tx, tz);
    lineToWorld(hbx - u1x * halfHead, hbz - u1z * halfHead);
    lineToWorld(hbx - u1x * halfShaft, hbz - u1z * halfShaft);
    lineToWorld(ix, iz);
    lineToWorld(sx + u2x * halfShaft, sz + u2z * halfShaft);
    shape.closePath();
  } else {
    const vx = bx - ax;
    const vz = bz - az;
    const dist = Math.hypot(vx, vz);
    if (dist > 0.001) {
      const ux = vx / dist;
      const uz = vz / dist;
      const px = -uz;
      const pz = ux;

      const sx = ax + ux * startOffset;
      const sz = az + uz * startOffset;
      const tx = bx + ux * tipOffset;
      const tz = bz + uz * tipOffset;
      const hbx = tx - ux * headLength;
      const hbz = tz - uz * headLength;

      moveToWorld(sx + px * halfShaft, sz + pz * halfShaft);
      lineToWorld(hbx + px * halfShaft, hbz + pz * halfShaft);
      lineToWorld(hbx + px * halfHead, hbz + pz * halfHead);
      lineToWorld(tx, tz);
      lineToWorld(hbx - px * halfHead, hbz - pz * halfHead);
      lineToWorld(hbx - px * halfShaft, hbz - pz * halfShaft);
      lineToWorld(sx - px * halfShaft, sz - pz * halfShaft);
      shape.closePath();
    }
  }

  const geom = new THREE.ShapeGeometry(shape);
  geom.rotateX(-Math.PI * 0.5);
  return geom;
}

function Arrow3DMesh({
  from,
  to,
  material,
}: {
  from: Square;
  to: Square;
  material: THREE.MeshBasicMaterial;
}) {
  const geom = useMemo(() => createArrow3DGeometry(from, to), [from, to]);

  useEffect(() => {
    return () => {
      geom.dispose();
    };
  }, [geom]);

  return <mesh position={[0, 0.015, 0]} geometry={geom} material={material} />;
}

declare global {
  interface Window {
    __gambitDebug?: () => {
      geometries: number;
      textures: number;
      calls: number;
      triangles: number;
    };
  }
}

interface SlideTrack {
  square: Square;
  from: THREE.Vector3;
  to: THREE.Vector3;
  hopHeight: number;
  elapsed: number;
  duration: number;
}

const MAX_LEGAL_INSTANCES = 32;
const ZERO_MATRIX = new THREE.Matrix4().makeScale(0, 0, 0);

function isPointNearSegment(
  p: THREE.Vector3,
  a: THREE.Vector3,
  b: THREE.Vector3,
  radiusSq: number,
  maxT: number,
  segOut: THREE.Vector3,
  toPOut: THREE.Vector3
): boolean {
  segOut.subVectors(b, a);
  const lenSq = segOut.lengthSq();
  if (lenSq < 1e-6) return false;
  toPOut.subVectors(p, a);
  const t = toPOut.dot(segOut) / lenSq;
  if (t < 0 || t > maxT) return false;
  toPOut.addScaledVector(segOut, -t);
  return toPOut.lengthSq() < radiusSq;
}

interface MoodPreset {
  bg: THREE.Color;
  fog: THREE.Color;
  fogNear: number;
  fogFar: number;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemiIntensity: number;
  keyColor: THREE.Color;
  keyIntensity: number;
  rimColor: THREE.Color;
  rimIntensity: number;
  envIntensity: number;
}

/**
 * Vivid pre-allocated cutscene lighting & backdrop takeover palettes for all 8 CutsceneMood values.
 * Zero per-frame allocations: lerped directly into live scene lights/background inside useFrame.
 */
const MOOD_PALETTES: Record<CutsceneMood, MoodPreset> = {
  neutral: {
    bg: new THREE.Color("#131416"),
    fog: new THREE.Color("#131416"),
    fogNear: 20,
    fogFar: 48,
    hemiSky: new THREE.Color("#b4bac8"),
    hemiGround: new THREE.Color("#1e2127"),
    hemiIntensity: 0.82,
    keyColor: new THREE.Color("#f6f8ff"),
    keyIntensity: 1.75,
    rimColor: new THREE.Color("#d4d7de"),
    rimIntensity: 1.15,
    envIntensity: 0.65,
  },
  tactical: {
    bg: new THREE.Color("#07101d"),
    fog: new THREE.Color("#0b182b"),
    fogNear: 13,
    fogFar: 35,
    hemiSky: new THREE.Color("#3b6496"),
    hemiGround: new THREE.Color("#060c16"),
    hemiIntensity: 0.34,
    keyColor: new THREE.Color("#cfe6ff"),
    keyIntensity: 1.18,
    rimColor: new THREE.Color("#38bdf8"),
    rimIntensity: 3.2,
    envIntensity: 0.38,
  },
  inferno: {
    bg: new THREE.Color("#180604"),
    fog: new THREE.Color("#290a04"),
    fogNear: 12,
    fogFar: 32,
    hemiSky: new THREE.Color("#8a2b12"),
    hemiGround: new THREE.Color("#140402"),
    hemiIntensity: 0.32,
    keyColor: new THREE.Color("#ffd0a3"),
    keyIntensity: 1.24,
    rimColor: new THREE.Color("#ff4714"),
    rimIntensity: 3.9,
    envIntensity: 0.36,
  },
  anime: {
    bg: new THREE.Color("#050411"),
    fog: new THREE.Color("#0b061d"),
    fogNear: 11,
    fogFar: 30,
    hemiSky: new THREE.Color("#261a4f"),
    hemiGround: new THREE.Color("#04030b"),
    hemiIntensity: 0.22,
    keyColor: new THREE.Color("#dad8ff"),
    keyIntensity: 0.88,
    rimColor: new THREE.Color("#ff1744"),
    rimIntensity: 4.3,
    envIntensity: 0.26,
  },
  void: {
    bg: new THREE.Color("#04010a"),
    fog: new THREE.Color("#0d041c"),
    fogNear: 10,
    fogFar: 28,
    hemiSky: new THREE.Color("#3d1c70"),
    hemiGround: new THREE.Color("#030108"),
    hemiIntensity: 0.2,
    keyColor: new THREE.Color("#dec8ff"),
    keyIntensity: 0.84,
    rimColor: new THREE.Color("#a855f7"),
    rimIntensity: 4.2,
    envIntensity: 0.25,
  },
  nuclear: {
    bg: new THREE.Color("#261003"),
    fog: new THREE.Color("#4d1f05"),
    fogNear: 12,
    fogFar: 34,
    hemiSky: new THREE.Color("#ff9f2e"),
    hemiGround: new THREE.Color("#2b0f02"),
    hemiIntensity: 0.56,
    keyColor: new THREE.Color("#fff1c2"),
    keyIntensity: 1.88,
    rimColor: new THREE.Color("#ff8800"),
    rimIntensity: 4.6,
    envIntensity: 0.48,
  },
  royal: {
    bg: new THREE.Color("#0b0906"),
    fog: new THREE.Color("#1a1409"),
    fogNear: 13,
    fogFar: 35,
    hemiSky: new THREE.Color("#735a28"),
    hemiGround: new THREE.Color("#0a0805"),
    hemiIntensity: 0.34,
    keyColor: new THREE.Color("#fff4d2"),
    keyIntensity: 1.4,
    rimColor: new THREE.Color("#fbbf24"),
    rimIntensity: 3.9,
    envIntensity: 0.52,
  },
  comic: {
    bg: new THREE.Color("#0d1221"),
    fog: new THREE.Color("#151d36"),
    fogNear: 14,
    fogFar: 38,
    hemiSky: new THREE.Color("#6276b3"),
    hemiGround: new THREE.Color("#0a0d17"),
    hemiIntensity: 0.42,
    keyColor: new THREE.Color("#fffdf2"),
    keyIntensity: 2.15,
    rimColor: new THREE.Color("#facc15"),
    rimIntensity: 3.4,
    envIntensity: 0.46,
  },
};

interface ThemeLightingBaseline {
  bg: THREE.Color;
  fog: THREE.Color;
  fogNear: number;
  fogFar: number;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemiIntensity: number;
  keyColor: THREE.Color;
  keyIntensity: number;
  rimColor: THREE.Color;
  rimIntensity: number;
  envIntensity: number;
}

/**
 * Draws crisp monochrome file (a-h) and rank (1-8) labels onto a single shared CanvasTexture
 * along the dark beveled board rim (1 draw call total!).
 */
function paintBoardLabels(canvas: HTMLCanvasElement, textColor: string): void {
  const size = canvas.width;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = textColor;
  ctx.globalAlpha = 0.56;
  ctx.font = '600 22px "JetBrains Mono", ui-monospace, monospace';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  // Plane spans 8.88 units in world space; board squares span 8.0 units centered inside it.
  const worldSpan = 8.88;
  const toPx = (worldCoord: number) => ((worldCoord + worldSpan * 0.5) / worldSpan) * size;

  for (let i = 0; i < 8; i++) {
    const fileX = (i - 3.5) * 1.0;
    const rankZ = (3.5 - i) * 1.0;
    const fileChar = FILES[i];
    const rankChar = RANKS[i];

    // South edge (White side) & North edge (Black side)
    ctx.fillText(fileChar, toPx(fileX), toPx(4.22));
    ctx.save();
    ctx.translate(toPx(fileX), toPx(-4.22));
    ctx.rotate(Math.PI);
    ctx.fillText(fileChar, 0, 0);
    ctx.restore();

    // West edge (White side) & East edge (Black side)
    ctx.fillText(rankChar, toPx(-4.22), toPx(rankZ));
    ctx.save();
    ctx.translate(toPx(4.22), toPx(rankZ));
    ctx.rotate(Math.PI);
    ctx.fillText(rankChar, 0, 0);
    ctx.restore();
  }
}

interface InnerSceneProps extends ChessSceneProps {
  controlsRef: MutableRefObject<OrbitControlsLike | null>;
  debugPillRef: MutableRefObject<HTMLDivElement | null>;
  containerRef: MutableRefObject<HTMLDivElement | null>;
  onCanvasMissedRef: MutableRefObject<(() => void) | null>;
}

function ChessSceneInner({
  fen,
  orientation,
  theme,
  cameraMode,
  cameraResetNonce,
  interactive,
  selectedSquare,
  legalTargets,
  lastMove,
  checkSquare,
  premove = null,
  canPremove = false,
  activeCutscene,
  skipCutsceneNonce,
  userSlowMo = false,
  paused = false,
  onSquareClick,
  onCancelPremove,
  onCutsceneComplete,
  onHudCue,
  onPlaySfx,
  onMoodChange,
  captureFnRef,
  controlsRef,
  debugPillRef,
  containerRef,
  onCanvasMissedRef,
}: InnerSceneProps) {
  const { gl, scene, camera, size, invalidate } = useThree();

  // Pre-warm cached Staunton geometries once
  useMemo(() => {
    warmPieceGeometries();
  }, []);

  // Idle shader, geometry, & lazy kill-pack pre-warm on initial mount
  useEffect(() => {
    let cancelled = false;
    let idleId: number | null = null;
    let timeoutId: number | null = null;

    const prewarm = () => {
      if (cancelled) return;
      warmPieceGeometries();
      void preloadKillPacks();
      try {
        gl.compile(scene, camera);
        invalidate();
      } catch {
        // Ignore if WebGL context is already lost during unmount
      }
    };

    const win =
      typeof window !== "undefined"
        ? (window as Window & {
            requestIdleCallback?: (
              cb: () => void,
              opts?: { timeout: number }
            ) => number;
            cancelIdleCallback?: (id: number) => void;
          })
        : null;

    if (win?.requestIdleCallback) {
      idleId = win.requestIdleCallback(prewarm, { timeout: 250 });
    } else if (typeof window !== "undefined") {
      timeoutId = window.setTimeout(prewarm, 120);
    }

    return () => {
      cancelled = true;
      if (idleId !== null && win?.cancelIdleCallback) {
        win.cancelIdleCallback(idleId);
      }
      if (timeoutId !== null) {
        window.clearTimeout(timeoutId);
      }
    };
  }, [gl, scene, camera, invalidate]);

  // Demand-mode invalidation: keep paused 3D canvas synced at 0% idle GPU & instant frame-0 wake
  const prevPausedRef = useRef(paused);
  useEffect(() => {
    const wasPaused = prevPausedRef.current;
    prevPausedRef.current = paused;
    if (paused || wasPaused) {
      invalidate();
    }
  }, [paused, fen, theme, orientation, cameraMode, premove, activeCutscene, invalidate]);

  // Singleton per-canvas VFX pool & Camera rig
  const vfxManager = useMemo(() => new VfxPoolManager(), []);
  const cameraRig = useMemo(() => new CameraRigController(), []);

  useEffect(() => {
    return () => {
      vfxManager.dispose();
    };
  }, [vfxManager]);

  // Expose synchronous WebGL frame capture without preserveDrawingBuffer overhead
  useEffect(() => {
    if (!captureFnRef) return;
    captureFnRef.current = () => {
      try {
        gl.render(scene, camera);
        return gl.domElement.toDataURL("image/png");
      } catch {
        return null;
      }
    };
    return () => {
      if (captureFnRef) captureFnRef.current = null;
    };
  }, [gl, scene, camera, captureFnRef]);

  // Expose read-only WebGL performance/memory debug inspector + optional ?debug=1 telemetry pill
  useEffect(() => {
    window.__gambitDebug = () => ({
      geometries: gl.info.memory.geometries,
      textures: gl.info.memory.textures,
      calls: gl.info.render.calls,
      triangles: gl.info.render.triangles,
    });

    let intervalId: number | null = null;
    const pillEl = debugPillRef.current;
    if (
      pillEl &&
      typeof window !== "undefined" &&
      window.location.search.includes("debug=1")
    ) {
      const updatePill = () => {
        pillEl.textContent = `geo:${gl.info.memory.geometries} tex:${gl.info.memory.textures} calls:${gl.info.render.calls}`;
      };
      pillEl.style.display = "block";
      updatePill();
      intervalId = window.setInterval(updatePill, 500);
    }

    return () => {
      delete window.__gambitDebug;
      if (intervalId !== null) {
        window.clearInterval(intervalId);
      }
      if (pillEl) {
        pillEl.style.display = "none";
      }
    };
  }, [gl, debugPillRef]);

  // Shared board, piece, and highlight geometries & materials (mutated in-place on theme changes!)
  const resources = useMemo(() => {
    const initial = deriveBoard3DPalette(theme);
    const microGrain = createBoardMicroGrainTexture();

    const tileGeom = new THREE.BoxGeometry(0.994, 0.16, 0.994);
    const lightSquareMat = new THREE.MeshStandardMaterial({
      color: initial.lightSquare,
      roughness: 0.44,
      metalness: 0.08,
      roughnessMap: microGrain.texture,
      bumpMap: microGrain.texture,
      bumpScale: 0.007,
    });
    const darkSquareMat = new THREE.MeshStandardMaterial({
      color: initial.darkSquare,
      roughness: 0.46,
      metalness: 0.12,
      roughnessMap: microGrain.texture,
      bumpMap: microGrain.texture,
      bumpScale: 0.008,
    });

    const borderMat = new THREE.MeshStandardMaterial({
      color: initial.borderColor,
      roughness: 0.38,
      metalness: 0.22,
      roughnessMap: microGrain.texture,
      bumpMap: microGrain.texture,
      bumpScale: 0.011,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: initial.highlightSelected,
      roughness: 0.3,
      metalness: 0.45,
      transparent: true,
      opacity: 0.36,
    });

    const whitePieceMat = new THREE.MeshPhysicalMaterial({
      color: initial.whitePiece,
      roughness: initial.whitePieceRoughness,
      metalness: 0.06,
      clearcoat: 0.38,
      clearcoatRoughness: 0.22,
      envMapIntensity: 1.05,
    });
    whitePieceMat.userData.shared = true;

    const blackPieceMat = new THREE.MeshPhysicalMaterial({
      color: initial.blackPiece,
      roughness: Math.min(initial.blackPieceRoughness, 0.22),
      metalness: 0.26,
      clearcoat: 0.68,
      clearcoatRoughness: 0.14,
      envMapIntensity: 1.25,
      emissive: new THREE.Color(initial.rimLight),
      emissiveIntensity: theme.isLight ? 0.015 : 0.038,
    });
    blackPieceMat.userData.shared = true;

    const selectedFillMat = new THREE.MeshBasicMaterial({
      color: initial.highlightSelected,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    const selectedBorderMat = new THREE.MeshBasicMaterial({
      color: initial.highlightSelected,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
    });
    const lastMoveMat = new THREE.MeshBasicMaterial({
      color: initial.highlightLastMove,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    const legalDotMat = new THREE.MeshBasicMaterial({
      color: initial.highlightLegal,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
    });
    const legalRingMat = new THREE.MeshBasicMaterial({
      color: initial.highlightLegal,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const checkGlowMat = new THREE.MeshBasicMaterial({
      color: initial.highlightCheck,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    const checkRingMat = new THREE.MeshBasicMaterial({
      color: initial.highlightCheck,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    });
    const hoverMat = new THREE.MeshBasicMaterial({
      color: initial.highlightSelected,
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
    });
    const premoveMat = new THREE.MeshBasicMaterial({
      color: "#e04848",
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });

    // Shared annotation materials (reused across all right-click arrows & square highlights -> zero material leaks!)
    const arrowMats: Record<string, THREE.MeshBasicMaterial> = {};
    const arrowPreviewMats: Record<string, THREE.MeshBasicMaterial> = {};
    const highlightSquareMats: Record<string, THREE.MeshBasicMaterial> = {};
    for (const color of ANNOTATION_COLORS) {
      arrowMats[color] = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.8,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      arrowPreviewMats[color] = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      highlightSquareMats[color] = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.54,
        depthWrite: false,
      });
    }

    // Shared highlight geometries
    const quadGeom = new THREE.PlaneGeometry(0.98, 0.98);
    quadGeom.rotateX(-Math.PI * 0.5);

    const frameRingGeom = new THREE.RingGeometry(0.42, 0.485, 4);
    frameRingGeom.rotateZ(Math.PI * 0.25);
    frameRingGeom.rotateX(-Math.PI * 0.5);
    frameRingGeom.scale(Math.SQRT2 * 0.99, 1, Math.SQRT2 * 0.99);

    const legalDotGeom = new THREE.CircleGeometry(0.145, 20);
    legalDotGeom.rotateX(-Math.PI * 0.5);

    const legalRingGeom = new THREE.RingGeometry(0.34, 0.43, 28);
    legalRingGeom.rotateX(-Math.PI * 0.5);

    const checkRingGeom = new THREE.RingGeometry(0.36, 0.47, 32);
    checkRingGeom.rotateX(-Math.PI * 0.5);

    // Coordinate label atlas (single canvas texture, mutated in-place on theme changes)
    const labelCanvas =
      typeof document !== "undefined" ? document.createElement("canvas") : null;
    let labelTexture: THREE.CanvasTexture | null = null;
    if (labelCanvas) {
      labelCanvas.width = 1024;
      labelCanvas.height = 1024;
      paintBoardLabels(labelCanvas, theme.subColor);
      labelTexture = new THREE.CanvasTexture(labelCanvas);
      labelTexture.anisotropy = 4;
      labelTexture.needsUpdate = true;
    }

    const labelMat = new THREE.MeshBasicMaterial({
      map: labelTexture,
      transparent: true,
      depthWrite: false,
    });

    const bgColor = new THREE.Color(initial.background);
    const fog = new THREE.Fog(initial.fogColor, 20, 48);

    return {
      microGrain,
      tileGeom,
      lightSquareMat,
      darkSquareMat,
      borderMat,
      trimMat,
      whitePieceMat,
      blackPieceMat,
      selectedFillMat,
      selectedBorderMat,
      lastMoveMat,
      legalDotMat,
      legalRingMat,
      checkGlowMat,
      checkRingMat,
      hoverMat,
      premoveMat,
      arrowMats,
      arrowPreviewMats,
      highlightSquareMats,
      quadGeom,
      frameRingGeom,
      legalDotGeom,
      legalRingGeom,
      checkRingGeom,
      labelCanvas,
      labelTexture,
      labelMat,
      bgColor,
      fog,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Dispose scene-level static geometries/materials on Canvas unmount
  useEffect(() => {
    return () => {
      resources.tileGeom.dispose();
      resources.lightSquareMat.dispose();
      resources.darkSquareMat.dispose();
      resources.borderMat.dispose();
      resources.trimMat.dispose();
      resources.whitePieceMat.dispose();
      resources.blackPieceMat.dispose();
      resources.selectedFillMat.dispose();
      resources.selectedBorderMat.dispose();
      resources.lastMoveMat.dispose();
      resources.legalDotMat.dispose();
      resources.legalRingMat.dispose();
      resources.checkGlowMat.dispose();
      resources.checkRingMat.dispose();
      resources.hoverMat.dispose();
      resources.premoveMat.dispose();
      for (const color of ANNOTATION_COLORS) {
        resources.arrowMats[color].dispose();
        resources.arrowPreviewMats[color].dispose();
        resources.highlightSquareMats[color].dispose();
      }
      resources.quadGeom.dispose();
      resources.frameRingGeom.dispose();
      resources.legalDotGeom.dispose();
      resources.legalRingGeom.dispose();
      resources.checkRingGeom.dispose();
      resources.labelTexture?.dispose();
      resources.labelMat.dispose();
      resources.microGrain.dispose();
    };
  }, [resources]);

  // Light refs for in-place theme updates & ref-driven cutscene mood takeovers
  const hemiLightRef = useRef<THREE.HemisphereLight>(null);
  const keyLightRef = useRef<THREE.DirectionalLight>(null);
  const rimLightRef = useRef<THREE.DirectionalLight>(null);

  // Active theme baseline lighting (updated in-place on theme changes; zero allocations in useFrame)
  const themeLightingRef = useRef<ThemeLightingBaseline | null>(null);
  if (themeLightingRef.current === null) {
    const initial = deriveBoard3DPalette(theme);
    themeLightingRef.current = {
      bg: new THREE.Color(initial.background),
      fog: new THREE.Color(initial.fogColor),
      fogNear: 20,
      fogFar: 48,
      hemiSky: new THREE.Color(initial.ambientLight),
      hemiGround: new THREE.Color(initial.borderColor),
      hemiIntensity: theme.isLight ? 0.92 : 0.8,
      keyColor: new THREE.Color(initial.keyLight),
      keyIntensity: theme.isLight ? 1.55 : 1.75,
      rimColor: new THREE.Color(initial.rimLight),
      rimIntensity: theme.isLight ? 0.58 : 1.15,
      envIntensity: theme.isLight ? 0.55 : 0.65,
    };
  }

  // Ref-driven cutscene mood state & pre-allocated scratch colors (ZERO React re-renders!)
  const moodTargetRef = useRef<CutsceneMoodTarget>({
    mood: "neutral",
    intensity: 0,
  });
  const moodAnimRef = useRef({
    blend: 0,
    settled: true,
    tBg: new THREE.Color(),
    tFog: new THREE.Color(),
    tHemiSky: new THREE.Color(),
    tHemiGround: new THREE.Color(),
    tKey: new THREE.Color(),
    tRim: new THREE.Color(),
  });

  // Singleton per-renderer procedural Studio Softbox PMREM Environment Map (cleanly disposed on unmount)
  useEffect(() => {
    const studioEnv = createStudioEnvironmentMap(gl);
    scene.environment = studioEnv.envMap;
    scene.environmentIntensity = themeLightingRef.current?.envIntensity ?? 0.65;
    return () => {
      if (scene.environment === studioEnv.envMap) {
        scene.environment = null;
      }
      studioEnv.dispose();
    };
  }, [gl, scene]);

  // Attach scene background & fog once
  useEffect(() => {
    scene.background = resources.bgColor;
    scene.fog = resources.fog;
  }, [scene, resources]);

  // IN-PLACE THEME MUTATION (zero Canvas remounts, zero geometry/material rebuilds!)
  useEffect(() => {
    const palette = deriveBoard3DPalette(theme);
    const base = themeLightingRef.current!;

    base.bg.set(palette.background);
    base.fog.set(palette.fogColor);
    base.fogNear = 20;
    base.fogFar = 48;
    base.hemiSky.set(palette.ambientLight);
    base.hemiGround.set(palette.borderColor);
    base.hemiIntensity = theme.isLight ? 0.92 : 0.8;
    base.keyColor.set(palette.keyLight);
    base.keyIntensity = theme.isLight ? 1.55 : 1.75;
    base.rimColor.set(palette.rimLight);
    base.rimIntensity = theme.isLight ? 0.58 : 1.15;
    base.envIntensity = theme.isLight ? 0.55 : 0.65;

    resources.lightSquareMat.color.set(palette.lightSquare);
    resources.darkSquareMat.color.set(palette.darkSquare);
    resources.borderMat.color.set(palette.borderColor);
    resources.trimMat.color.set(palette.highlightSelected);

    resources.whitePieceMat.color.set(palette.whitePiece);
    resources.whitePieceMat.roughness = palette.whitePieceRoughness;
    resources.blackPieceMat.color.set(palette.blackPiece);
    resources.blackPieceMat.roughness = Math.min(palette.blackPieceRoughness, 0.22);
    resources.blackPieceMat.emissive.set(palette.rimLight);
    resources.blackPieceMat.emissiveIntensity = theme.isLight ? 0.015 : 0.038;

    resources.selectedFillMat.color.set(palette.highlightSelected);
    resources.selectedBorderMat.color.set(palette.highlightSelected);
    resources.lastMoveMat.color.set(palette.highlightLastMove);
    resources.legalDotMat.color.set(palette.highlightLegal);
    resources.legalRingMat.color.set(palette.highlightLegal);
    resources.checkGlowMat.color.set(palette.highlightCheck);
    resources.checkRingMat.color.set(palette.highlightCheck);
    resources.hoverMat.color.set(palette.highlightSelected);

    // Apply immediately to live lights/backdrop when not inside a cutscene mood takeover
    if (moodTargetRef.current.intensity <= 0 && moodAnimRef.current.settled) {
      resources.bgColor.copy(base.bg);
      resources.fog.color.copy(base.fog);
      resources.fog.near = base.fogNear;
      resources.fog.far = base.fogFar;
      scene.environmentIntensity = base.envIntensity;

      if (hemiLightRef.current) {
        hemiLightRef.current.color.copy(base.hemiSky);
        hemiLightRef.current.groundColor.copy(base.hemiGround);
        hemiLightRef.current.intensity = base.hemiIntensity;
      }
      if (keyLightRef.current) {
        keyLightRef.current.color.copy(base.keyColor);
        keyLightRef.current.intensity = base.keyIntensity;
      }
      if (rimLightRef.current) {
        rimLightRef.current.color.copy(base.rimColor);
        rimLightRef.current.intensity = base.rimIntensity;
      }
    }

    if (resources.labelCanvas && resources.labelTexture) {
      paintBoardLabels(resources.labelCanvas, theme.subColor);
      resources.labelTexture.needsUpdate = true;
    }
  }, [theme, resources, scene]);

  // 2-draw-call InstancedMesh chessboard (32 light + 32 dark)
  const lightBoardRef = useRef<THREE.InstancedMesh>(null);
  const darkBoardRef = useRef<THREE.InstancedMesh>(null);

  useEffect(() => {
    const lightMesh = lightBoardRef.current;
    const darkMesh = darkBoardRef.current;
    if (!lightMesh || !darkMesh) return;

    const mat = new THREE.Matrix4();
    let lightIdx = 0;
    let darkIdx = 0;

    for (let rankIdx = 0; rankIdx < 8; rankIdx++) {
      for (let fileIdx = 0; fileIdx < 8; fileIdx++) {
        const x = (fileIdx - 3.5) * 1.0;
        const z = (3.5 - rankIdx) * 1.0;
        mat.makeTranslation(x, -0.08, z);

        if (isLightSquareIndices(fileIdx, rankIdx)) {
          lightMesh.setMatrixAt(lightIdx++, mat);
        } else {
          darkMesh.setMatrixAt(darkIdx++, mat);
        }
      }
    }

    lightMesh.instanceMatrix.needsUpdate = true;
    darkMesh.instanceMatrix.needsUpdate = true;
  }, []);

  // Configure camera mode, aspect ratio, & orientation smoothly
  const mountedCameraRef = useRef(false);
  useEffect(() => {
    const isInitial = !mountedCameraRef.current;
    mountedCameraRef.current = true;
    cameraRig.setAspect(size.width / Math.max(1, size.height));
    cameraRig.syncCurrentPose(camera as THREE.PerspectiveCamera, controlsRef.current);
    cameraRig.configureView(cameraMode, orientation, !isInitial);
    if (isInitial) {
      cameraRig.applyRestPoseNow(camera as THREE.PerspectiveCamera, controlsRef.current);
    }
  }, [cameraMode, orientation, cameraRig, camera, controlsRef, size.width, size.height]);

  useEffect(() => {
    cameraRig.setAspect(size.width / Math.max(1, size.height));
  }, [size.width, size.height, cameraRig]);

  const lastResetNonceRef = useRef(cameraResetNonce);
  useEffect(() => {
    if (cameraResetNonce === lastResetNonceRef.current) return;
    lastResetNonceRef.current = cameraResetNonce;
    cameraRig.syncCurrentPose(camera as THREE.PerspectiveCamera, controlsRef.current);
    cameraRig.requestReset();
  }, [cameraResetNonce, cameraRig, camera, controlsRef]);

  // Parse FEN to pieces
  const pieces: ParsedPiece[] = useMemo(() => parseFenToPieces(fen), [fen]);
  const occupiedSet = useMemo(() => {
    const set = new Set<Square>();
    for (const p of pieces) set.add(p.square);
    return set;
  }, [pieces]);

  // Legal target instanced meshes (1 draw call for dots + 1 draw call for capture rings)
  const legalDotsRef = useRef<THREE.InstancedMesh>(null);
  const legalRingsRef = useRef<THREE.InstancedMesh>(null);

  useEffect(() => {
    const dots = legalDotsRef.current;
    const rings = legalRingsRef.current;
    if (!dots || !rings) return;

    const mat = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    let dotIdx = 0;
    let ringIdx = 0;

    for (let i = 0; i < legalTargets.length; i++) {
      const sq = legalTargets[i];
      squareToWorld(sq, pos);
      mat.makeTranslation(pos.x, 0.006, pos.z);
      if (occupiedSet.has(sq)) {
        if (ringIdx < MAX_LEGAL_INSTANCES) {
          rings.setMatrixAt(ringIdx++, mat);
        }
      } else if (dotIdx < MAX_LEGAL_INSTANCES) {
        dots.setMatrixAt(dotIdx++, mat);
      }
    }

    for (let i = dotIdx; i < MAX_LEGAL_INSTANCES; i++) {
      dots.setMatrixAt(i, ZERO_MATRIX);
    }
    for (let i = ringIdx; i < MAX_LEGAL_INSTANCES; i++) {
      rings.setMatrixAt(i, ZERO_MATRIX);
    }

    dots.instanceMatrix.needsUpdate = true;
    rings.instanceMatrix.needsUpdate = true;
  }, [legalTargets, occupiedSet]);

  // Piece mesh registry & smooth ref-driven non-capture sliding
  const pieceMeshesRef = useRef<Map<Square, THREE.Mesh>>(new Map());
  const hiddenSquaresRef = useRef<HiddenCutsceneSquares | null>(null);
  const occlusionScratchRef = useRef({
    lookTarget: new THREE.Vector3(),
    attackerPos: new THREE.Vector3(),
    victimPos: new THREE.Vector3(),
    pieceCenter: new THREE.Vector3(),
    seg: new THREE.Vector3(),
    toPiece: new THREE.Vector3(),
  });
  const cutsceneWasActiveRef = useRef(false);
  const bystanderScaleRef = useRef<Map<Square, number>>(new Map());
  const slideTracksRef = useRef<SlideTrack[]>([]);
  const lastAnimatedMoveKeyRef = useRef<string | null>(null);

  useLayoutEffect(() => {
    if (!lastMove || activeCutscene || paused) {
      slideTracksRef.current = [];
      if (lastMove) {
        lastAnimatedMoveKeyRef.current = `${lastMove.from}-${lastMove.to}-${fen}`;
      }
      return;
    }

    const moveKey = `${lastMove.from}-${lastMove.to}-${fen}`;
    if (moveKey === lastAnimatedMoveKeyRef.current) return;
    lastAnimatedMoveKeyRef.current = moveKey;

    const movedPiece = pieces.find((p) => p.square === lastMove.to);
    if (!movedPiece) return;

    const tracks: SlideTrack[] = [
      {
        square: lastMove.to,
        from: squareToWorld(lastMove.from),
        to: squareToWorld(lastMove.to),
        hopHeight: movedPiece.type === "n" ? 0.42 : 0.07,
        elapsed: 0,
        duration: 0.21,
      },
    ];

    // Also slide castling rook smoothly if king jumped 2 files
    if (movedPiece.type === "k") {
      if (lastMove.from === "e1" && lastMove.to === "g1") {
        tracks.push({
          square: "f1",
          from: squareToWorld("h1"),
          to: squareToWorld("f1"),
          hopHeight: 0.06,
          elapsed: 0,
          duration: 0.23,
        });
      } else if (lastMove.from === "e1" && lastMove.to === "c1") {
        tracks.push({
          square: "d1",
          from: squareToWorld("a1"),
          to: squareToWorld("d1"),
          hopHeight: 0.06,
          elapsed: 0,
          duration: 0.23,
        });
      } else if (lastMove.from === "e8" && lastMove.to === "g8") {
        tracks.push({
          square: "f8",
          from: squareToWorld("h8"),
          to: squareToWorld("f8"),
          hopHeight: 0.06,
          elapsed: 0,
          duration: 0.23,
        });
      } else if (lastMove.from === "e8" && lastMove.to === "c8") {
        tracks.push({
          square: "d8",
          from: squareToWorld("a8"),
          to: squareToWorld("d8"),
          hopHeight: 0.06,
          elapsed: 0,
          duration: 0.23,
        });
      }
    }

    // Place pieces at origin immediately before first paint so zero 1-frame snap occurs
    for (const tr of tracks) {
      const mesh = pieceMeshesRef.current.get(tr.square);
      if (mesh) {
        mesh.position.copy(tr.from);
      }
    }
    slideTracksRef.current = tracks;
  }, [lastMove, fen, pieces, activeCutscene, paused]);

  // Highlight, check pulse, & 3D right-click annotation state/refs
  const checkRingRef = useRef<THREE.Mesh>(null);
  const hoverMeshRef = useRef<THREE.Mesh>(null);
  const hoverPosScratch = useRef(new THREE.Vector3());

  const [drawnArrows, setDrawnArrows] = useState<DrawnArrow3D[]>([]);
  const [highlightedSquares, setHighlightedSquares] = useState<Record<string, string>>({});
  const [armedArrow, setArmedArrow] = useState<{ from: Square; color: string } | null>(null);
  const hasAnnotationsRef = useRef(false);
  hasAnnotationsRef.current =
    drawnArrows.length > 0 || Object.keys(highlightedSquares).length > 0;
  const armedArrowRef = useRef<{ from: Square; color: string } | null>(null);
  armedArrowRef.current = armedArrow;
  const armedLastHoverRef = useRef<Square | null>(null);
  const premoveRef = useRef(premove);
  premoveRef.current = premove;
  const suppressNextLeftClickRef = useRef(false);

  const previewArrowMeshRef = useRef<THREE.Mesh>(null);
  const previewArrowGeomRef = useRef<THREE.BufferGeometry | null>(null);
  const rightDragRef = useRef<{
    startSq: Square;
    lastSq: Square | null;
    color: string;
    trigger: "right" | "modifier";
    hadPremove: boolean;
    armedFrom: Square | null;
    armedColor: string | null;
  } | null>(null);
  const arrowListenersCleanupRef = useRef<(() => void) | null>(null);

  const onCancelPremoveRef = useRef(onCancelPremove);
  onCancelPremoveRef.current = onCancelPremove;

  const detachArrowListeners = useCallback(() => {
    if (arrowListenersCleanupRef.current) {
      arrowListenersCleanupRef.current();
      arrowListenersCleanupRef.current = null;
    }
  }, []);

  const restoreControls = useCallback(() => {
    if (controlsRef.current) {
      controlsRef.current.enabled = true;
    }
  }, [controlsRef]);

  const clearPreviewArrow = useCallback(() => {
    const mesh = previewArrowMeshRef.current;
    if (mesh) {
      mesh.visible = false;
      mesh.geometry = resources.quadGeom;
    }
    if (previewArrowGeomRef.current) {
      previewArrowGeomRef.current.dispose();
      previewArrowGeomRef.current = null;
    }
  }, [resources]);

  const updatePreviewArrow = useCallback(
    (from: Square, to: Square | null, color: string) => {
      const mesh = previewArrowMeshRef.current;
      if (mesh) {
        mesh.geometry = resources.quadGeom;
      }
      if (previewArrowGeomRef.current) {
        previewArrowGeomRef.current.dispose();
        previewArrowGeomRef.current = null;
      }
      if (!mesh) return;

      if (to && to !== from) {
        const geom = createArrow3DGeometry(from, to);
        previewArrowGeomRef.current = geom;
        mesh.geometry = geom;
        mesh.material =
          resources.arrowPreviewMats[color] ??
          resources.arrowPreviewMats[ARROW_COLOR_DEFAULT];
        mesh.visible = true;
      } else {
        mesh.visible = false;
      }
      invalidate();
    },
    [resources, invalidate]
  );

  const clearAnnotations = useCallback(() => {
    if (!hasAnnotationsRef.current) return;
    setDrawnArrows([]);
    setHighlightedSquares({});
    invalidate();
  }, [invalidate]);

  const cancelArmedArrow = useCallback(() => {
    if (!armedArrowRef.current && armedLastHoverRef.current === null) return;
    armedArrowRef.current = null;
    armedLastHoverRef.current = null;
    setArmedArrow(null);
    clearPreviewArrow();
    if (typeof document !== "undefined") {
      document.body.style.cursor = "default";
    }
    invalidate();
  }, [clearPreviewArrow, invalidate]);

  const toggleSquareHighlight3D = useCallback((sq: Square, color: string) => {
    setHighlightedSquares((prev) => {
      if (prev[sq] === color) {
        const next = { ...prev };
        delete next[sq];
        return next;
      }
      return { ...prev, [sq]: color };
    });
  }, []);

  const toggleArrow3D = useCallback((from: Square, to: Square, color: string) => {
    setDrawnArrows((prev) => {
      const idx = prev.findIndex((a) => a.from === from && a.to === to);
      if (idx >= 0) {
        if (prev[idx].color === color) {
          return [...prev.slice(0, idx), ...prev.slice(idx + 1)];
        }
        const next = [...prev];
        next[idx] = { from, to, color };
        return next;
      }
      return [...prev, { from, to, color }];
    });
  }, []);

  const commitAnnotationDrag = useCallback(
    (endSq: Square | null) => {
      const rState = rightDragRef.current;
      if (!rState) return;
      rightDragRef.current = null;
      detachArrowListeners();
      clearPreviewArrow();
      restoreControls();

      const targetSq = endSq ?? rState.lastSq;
      if (!targetSq) return;

      if (targetSq !== rState.startSq) {
        toggleArrow3D(rState.startSq, targetSq, rState.color);
      } else if (rState.trigger === "modifier") {
        toggleSquareHighlight3D(rState.startSq, rState.color);
      } else if (rState.armedFrom !== null) {
        if (rState.startSq === rState.armedFrom) {
          toggleSquareHighlight3D(
            rState.startSq,
            rState.armedColor ?? rState.color
          );
        } else {
          toggleArrow3D(
            rState.armedFrom,
            rState.startSq,
            rState.armedColor ?? rState.color
          );
        }
      } else if (rState.hadPremove) {
        // Right-click cancelled an existing premove; don't also arm a sticky arrow
        return;
      } else {
        const nextArmed = { from: rState.startSq, color: rState.color };
        armedArrowRef.current = nextArmed;
        armedLastHoverRef.current = rState.startSq;
        setArmedArrow(nextArmed);
      }
      invalidate();
    },
    [
      clearPreviewArrow,
      detachArrowListeners,
      invalidate,
      restoreControls,
      toggleArrow3D,
      toggleSquareHighlight3D,
    ]
  );

  // Register canvas missed-click handler so clicking empty canvas cancels armed arrow
  useEffect(() => {
    onCanvasMissedRef.current = () => {
      if (armedArrowRef.current) {
        cancelArmedArrow();
      }
    };
    return () => {
      onCanvasMissedRef.current = null;
    };
  }, [onCanvasMissedRef, cancelArmedArrow]);

  // Cancel armed click-to-start arrow on Escape (capture phase so Command Palette does not open),
  // pointerdown outside container, or window blur.
  useEffect(() => {
    if (!armedArrow) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        cancelArmedArrow();
      }
    };
    const onWinPointerDown = (ev: PointerEvent) => {
      const el = containerRef.current;
      if (el && !el.contains(ev.target as Node)) {
        cancelArmedArrow();
      }
    };
    const onWinBlur = () => {
      cancelArmedArrow();
    };

    window.addEventListener("keydown", onKeyDown, { capture: true });
    window.addEventListener("pointerdown", onWinPointerDown);
    window.addEventListener("blur", onWinBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown, { capture: true });
      window.removeEventListener("pointerdown", onWinPointerDown);
      window.removeEventListener("blur", onWinBlur);
    };
  }, [armedArrow, containerRef, cancelArmedArrow]);

  // Clear 3D arrows, armed state & square highlights on move (FEN change) or cutscene start
  useEffect(() => {
    setDrawnArrows([]);
    setHighlightedSquares({});
    if (rightDragRef.current) {
      rightDragRef.current = null;
      detachArrowListeners();
      restoreControls();
    }
    armedArrowRef.current = null;
    armedLastHoverRef.current = null;
    suppressNextLeftClickRef.current = false;
    setArmedArrow(null);
    clearPreviewArrow();
  }, [fen, activeCutscene, clearPreviewArrow, detachArrowListeners, restoreControls]);

  // Clean up preview arrow & listeners on unmount
  useEffect(() => {
    return () => {
      if (rightDragRef.current) {
        rightDragRef.current = null;
        restoreControls();
      }
      armedArrowRef.current = null;
      armedLastHoverRef.current = null;
      detachArrowListeners();
      clearPreviewArrow();
    };
  }, [clearPreviewArrow, detachArrowListeners, restoreControls]);

  // Reset pointer cursor on interactive/premove toggle or unmount
  const canControlBoard = interactive || canPremove;
  useEffect(() => {
    if (!canControlBoard && typeof document !== "undefined") {
      document.body.style.cursor = "default";
    }
    return () => {
      if (typeof document !== "undefined") {
        document.body.style.cursor = "default";
      }
    };
  }, [canControlBoard]);

  // Ref-driven animation loop for smooth sliding, cutscene hiding, and King-in-check pulse
  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);

    // 1. Visibility masking & bystander occlusion clearing during active cutscenes (zero React re-renders)
    const hidden = hiddenSquaresRef.current;
    if (hidden !== null) {
      const scratch = occlusionScratchRef.current;
      squareToWorld(hidden.from, scratch.attackerPos);
      squareToWorld(hidden.to, scratch.victimPos);
      cameraRig.getLiveLookAt(scratch.lookTarget);
      const firstFrame = !cutsceneWasActiveRef.current;
      const dampIn = 1 - Math.exp(-26 * dt);
      const dampOut = 1 - Math.exp(-12 * dt);
      const scaleMap = bystanderScaleRef.current;

      pieceMeshesRef.current.forEach((mesh, sq) => {
        if (sq === hidden.from || sq === hidden.to || sq === hidden.extra) {
          if (mesh.visible) mesh.visible = false;
          if (mesh.scale.x !== 1 || mesh.scale.y !== 1 || mesh.scale.z !== 1) {
            mesh.scale.set(1, 1, 1);
          }
          return;
        }

        scratch.pieceCenter.set(mesh.position.x, 0.55, mesh.position.z);
        const occludes =
          scratch.pieceCenter.distanceToSquared(camera.position) < 3.4 * 3.4 ||
          isPointNearSegment(
            scratch.pieceCenter,
            camera.position,
            scratch.lookTarget,
            1.55 * 1.55,
            0.96,
            scratch.seg,
            scratch.toPiece
          ) ||
          isPointNearSegment(
            scratch.pieceCenter,
            camera.position,
            scratch.attackerPos,
            1.25 * 1.25,
            0.94,
            scratch.seg,
            scratch.toPiece
          ) ||
          isPointNearSegment(
            scratch.pieceCenter,
            camera.position,
            scratch.victimPos,
            1.25 * 1.25,
            0.94,
            scratch.seg,
            scratch.toPiece
          );

        const targetScale = occludes ? 0 : 1;
        const prevScale = scaleMap.get(sq) ?? 1;
        const curScale = firstFrame
          ? targetScale
          : prevScale + (targetScale - prevScale) * (occludes ? dampIn : dampOut);
        scaleMap.set(sq, curScale);

        if (curScale <= 0.04) {
          if (mesh.visible) mesh.visible = false;
          mesh.scale.setScalar(0.04);
        } else {
          if (!mesh.visible) mesh.visible = true;
          mesh.scale.setScalar(curScale);
        }
      });

      cutsceneWasActiveRef.current = true;
    } else if (cutsceneWasActiveRef.current || bystanderScaleRef.current.size > 0) {
      pieceMeshesRef.current.forEach((mesh) => {
        if (!mesh.visible) mesh.visible = true;
        mesh.scale.set(1, 1, 1);
      });
      bystanderScaleRef.current.clear();
      cutsceneWasActiveRef.current = false;
    } else {
      pieceMeshesRef.current.forEach((mesh) => {
        if (!mesh.visible) mesh.visible = true;
      });
    }

    // 2. Smooth non-capture move slides
    const tracks = slideTracksRef.current;
    if (tracks.length > 0) {
      let anyRemaining = false;
      for (let i = 0; i < tracks.length; i++) {
        const tr = tracks[i];
        const mesh = pieceMeshesRef.current.get(tr.square);
        if (!mesh) continue;
        tr.elapsed += dt;
        const u = Math.min(1, tr.elapsed / tr.duration);
        const eased = 1 - Math.pow(1 - u, 3);
        mesh.position.lerpVectors(tr.from, tr.to, eased);
        mesh.position.y = Math.sin(u * Math.PI) * tr.hopHeight;
        if (u < 1) {
          anyRemaining = true;
        } else {
          mesh.position.copy(tr.to);
        }
      }
      if (!anyRemaining) {
        slideTracksRef.current = [];
      }
    }

    // 3. Subtle pulsing King-in-check ring
    if (checkRingRef.current && checkSquare) {
      const pulse = 0.5 + 0.5 * Math.sin(state.clock.elapsedTime * 5.2);
      const scale = 0.96 + pulse * 0.1;
      checkRingRef.current.scale.set(scale, 1, scale);
      resources.checkRingMat.opacity = 0.62 + pulse * 0.32;
    }

    // 4. Dramatic ref-driven cutscene lighting & backdrop takeover (ZERO React re-renders / ZERO GC!)
    const moodTarget = moodTargetRef.current;
    const moodAnim = moodAnimRef.current;
    const wantBlend =
      moodTarget.mood === "neutral"
        ? 0
        : Math.min(1, Math.max(0, moodTarget.intensity));

    if (wantBlend > 0.0005 || !moodAnim.settled) {
      const base = themeLightingRef.current!;
      const preset = MOOD_PALETTES[moodTarget.mood] ?? MOOD_PALETTES.neutral;
      const overdrive =
        moodTarget.mood === "neutral" ? 1 : Math.max(1, moodTarget.intensity);

      moodAnim.settled = false;
      const rate = wantBlend > 0 ? 8.2 : 5.0;
      const damp = 1 - Math.exp(-rate * dt);
      moodAnim.blend += (wantBlend - moodAnim.blend) * damp;

      // Compute desired target colors & scalars by mixing theme baseline -> mood preset
      moodAnim.tBg.copy(base.bg).lerp(preset.bg, wantBlend);
      moodAnim.tFog.copy(base.fog).lerp(preset.fog, wantBlend);
      moodAnim.tHemiSky.copy(base.hemiSky).lerp(preset.hemiSky, wantBlend);
      moodAnim.tHemiGround.copy(base.hemiGround).lerp(preset.hemiGround, wantBlend);
      moodAnim.tKey.copy(base.keyColor).lerp(preset.keyColor, wantBlend);
      moodAnim.tRim.copy(base.rimColor).lerp(preset.rimColor, wantBlend);

      const targetFogNear = base.fogNear + (preset.fogNear - base.fogNear) * wantBlend;
      const targetFogFar = base.fogFar + (preset.fogFar - base.fogFar) * wantBlend;
      const targetHemiInt =
        base.hemiIntensity + (preset.hemiIntensity - base.hemiIntensity) * wantBlend;
      const targetKeyInt =
        base.keyIntensity + (preset.keyIntensity - base.keyIntensity) * wantBlend;
      const targetRimInt =
        (base.rimIntensity + (preset.rimIntensity - base.rimIntensity) * wantBlend) *
        overdrive;
      const targetEnvInt =
        base.envIntensity + (preset.envIntensity - base.envIntensity) * wantBlend;

      resources.bgColor.lerp(moodAnim.tBg, damp);
      resources.fog.color.lerp(moodAnim.tFog, damp);
      resources.fog.near += (targetFogNear - resources.fog.near) * damp;
      resources.fog.far += (targetFogFar - resources.fog.far) * damp;
      scene.environmentIntensity +=
        (targetEnvInt - scene.environmentIntensity) * damp;

      const hemi = hemiLightRef.current;
      if (hemi) {
        hemi.color.lerp(moodAnim.tHemiSky, damp);
        hemi.groundColor.lerp(moodAnim.tHemiGround, damp);
        hemi.intensity += (targetHemiInt - hemi.intensity) * damp;
      }

      const key = keyLightRef.current;
      if (key) {
        key.color.lerp(moodAnim.tKey, damp);
        key.intensity += (targetKeyInt - key.intensity) * damp;
      }

      const rim = rimLightRef.current;
      if (rim) {
        rim.color.lerp(moodAnim.tRim, damp);
        rim.intensity += (targetRimInt - rim.intensity) * damp;
      }

      // Snap cleanly back to exact Monkeytype theme palette once settled at neutral
      if (
        wantBlend === 0 &&
        moodAnim.blend < 0.002 &&
        Math.abs(resources.bgColor.r - base.bg.r) < 0.003 &&
        Math.abs(resources.bgColor.g - base.bg.g) < 0.003 &&
        Math.abs(resources.bgColor.b - base.bg.b) < 0.003 &&
        (!rim || Math.abs(rim.intensity - base.rimIntensity) < 0.008)
      ) {
        moodAnim.blend = 0;
        moodAnim.settled = true;
        resources.bgColor.copy(base.bg);
        resources.fog.color.copy(base.fog);
        resources.fog.near = base.fogNear;
        resources.fog.far = base.fogFar;
        scene.environmentIntensity = base.envIntensity;
        if (hemi) {
          hemi.color.copy(base.hemiSky);
          hemi.groundColor.copy(base.hemiGround);
          hemi.intensity = base.hemiIntensity;
        }
        if (key) {
          key.color.copy(base.keyColor);
          key.intensity = base.keyIntensity;
        }
        if (rim) {
          rim.color.copy(base.rimColor);
          rim.intensity = base.rimIntensity;
        }
      }
    }
  });

  // Board hit-plane raycasting (click-to-move, premove input, & Chess.com right-click / modifier+drag arrows)
  const handlePointerDown = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      if (activeCutscene) return;

      const ne = e.nativeEvent;
      const hasModifier = ne.shiftKey || ne.altKey || ne.ctrlKey || ne.metaKey;
      const isArrowDrag = ne.button === 2 || (ne.button === 0 && hasModifier);
      if (isArrowDrag) {
        e.stopPropagation();
        ne.preventDefault?.();
        const hadPremove = premoveRef.current !== null;
        onCancelPremoveRef.current?.();
        const sq = worldToSquare(e.point.x, e.point.z);
        if (!sq) return;

        const trigger: "right" | "modifier" = ne.button === 2 ? "right" : "modifier";
        const prevArmed = trigger === "right" ? armedArrowRef.current : null;
        if (armedArrowRef.current) {
          armedArrowRef.current = null;
          armedLastHoverRef.current = null;
          setArmedArrow(null);
        }

        detachArrowListeners();
        rightDragRef.current = {
          startSq: sq,
          lastSq: sq,
          color: getAnnotationColor3D(ne, trigger),
          trigger,
          hadPremove,
          armedFrom: prevArmed?.from ?? null,
          armedColor: prevArmed?.color ?? null,
        };
        if (prevArmed && sq !== prevArmed.from) {
          updatePreviewArrow(prevArmed.from, sq, prevArmed.color);
        } else {
          clearPreviewArrow();
        }

        // Pause OrbitControls while drawing an arrow so touchpad drag never spins the board
        cameraRig.cancelTransition();
        if (controlsRef.current) {
          controlsRef.current.enabled = false;
        }

        const onWinUp = (ev: PointerEvent | MouseEvent) => {
          const rState = rightDragRef.current;
          if (!rState) return;
          const expectedButton = rState.trigger === "right" ? 2 : 0;
          if (ev.button !== expectedButton && ev.type === "mouseup") return;
          commitAnnotationDrag(rState.lastSq);
        };
        const onWinBlur = () => {
          if (!rightDragRef.current) return;
          rightDragRef.current = null;
          detachArrowListeners();
          clearPreviewArrow();
          restoreControls();
        };

        window.addEventListener("pointerup", onWinUp);
        window.addEventListener("mouseup", onWinUp);
        window.addEventListener("blur", onWinBlur);
        arrowListenersCleanupRef.current = () => {
          window.removeEventListener("pointerup", onWinUp);
          window.removeEventListener("mouseup", onWinUp);
          window.removeEventListener("blur", onWinBlur);
        };
        return;
      }

      if (ne.button === 0) {
        if (armedArrowRef.current) {
          e.stopPropagation();
          ne.preventDefault?.();
          suppressNextLeftClickRef.current = true;
          const armed = armedArrowRef.current;
          const sq = worldToSquare(e.point.x, e.point.z);
          cancelArmedArrow();
          if (sq && sq !== armed.from) {
            toggleArrow3D(armed.from, sq, armed.color);
          }
          invalidate();
          return;
        }
        suppressNextLeftClickRef.current = false;
        clearAnnotations();
      }
    },
    [
      activeCutscene,
      cameraRig,
      cancelArmedArrow,
      clearAnnotations,
      clearPreviewArrow,
      commitAnnotationDrag,
      controlsRef,
      detachArrowListeners,
      invalidate,
      restoreControls,
      toggleArrow3D,
      updatePreviewArrow,
    ]
  );

  const handlePointerMove = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      if (activeCutscene) {
        if (hoverMeshRef.current) hoverMeshRef.current.visible = false;
        return;
      }

      const rState = rightDragRef.current;
      if (rState) {
        e.stopPropagation();
        const sq = worldToSquare(e.point.x, e.point.z);
        if (sq !== rState.lastSq) {
          rState.lastSq = sq;
          if (
            rState.armedFrom !== null &&
            sq === rState.startSq &&
            rState.startSq !== rState.armedFrom
          ) {
            updatePreviewArrow(
              rState.armedFrom,
              rState.startSq,
              rState.armedColor ?? rState.color
            );
          } else {
            updatePreviewArrow(rState.startSq, sq, rState.color);
          }
        }
        return;
      }

      if (armedArrowRef.current) {
        e.stopPropagation();
        const armed = armedArrowRef.current;
        const sq = worldToSquare(e.point.x, e.point.z);
        if (sq !== armedLastHoverRef.current) {
          armedLastHoverRef.current = sq;
          updatePreviewArrow(armed.from, sq, armed.color);
        }
        if (typeof document !== "undefined") {
          document.body.style.cursor = "crosshair";
        }
        return;
      }

      if (!canControlBoard) {
        if (hoverMeshRef.current) hoverMeshRef.current.visible = false;
        return;
      }
      e.stopPropagation();
      const sq = worldToSquare(e.point.x, e.point.z);
      if (sq && hoverMeshRef.current) {
        squareToWorld(sq, hoverPosScratch.current);
        hoverMeshRef.current.position.set(
          hoverPosScratch.current.x,
          0.005,
          hoverPosScratch.current.z
        );
        hoverMeshRef.current.visible = true;
        if (typeof document !== "undefined") {
          document.body.style.cursor = "pointer";
        }
      } else if (hoverMeshRef.current) {
        hoverMeshRef.current.visible = false;
        if (typeof document !== "undefined") {
          document.body.style.cursor = "default";
        }
      }
    },
    [canControlBoard, activeCutscene, updatePreviewArrow]
  );

  const handlePointerUp = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      const rState = rightDragRef.current;
      if (!rState) return;
      e.stopPropagation();
      const endSq = worldToSquare(e.point.x, e.point.z);
      commitAnnotationDrag(endSq);
    },
    [commitAnnotationDrag]
  );

  const handlePointerOut = useCallback(() => {
    if (hoverMeshRef.current) hoverMeshRef.current.visible = false;
    if (armedArrowRef.current && !rightDragRef.current) {
      armedLastHoverRef.current = null;
      clearPreviewArrow();
      invalidate();
    }
    if (typeof document !== "undefined") {
      document.body.style.cursor = "default";
    }
  }, [clearPreviewArrow, invalidate]);

  const handlePointerClick = useCallback(
    (e: ThreeEvent<MouseEvent>) => {
      if (e.nativeEvent.button !== 0) return;
      if (suppressNextLeftClickRef.current) {
        suppressNextLeftClickRef.current = false;
        return;
      }
      if (
        e.nativeEvent.shiftKey ||
        e.nativeEvent.altKey ||
        e.nativeEvent.ctrlKey ||
        e.nativeEvent.metaKey
      ) {
        return;
      }
      if (!canControlBoard || activeCutscene) return;
      // Ignore orbit drag releases
      if (e.delta > 6) return;
      e.stopPropagation();
      clearAnnotations();
      const sq = worldToSquare(e.point.x, e.point.z);
      if (sq) {
        onSquareClick(sq);
      }
    },
    [canControlBoard, activeCutscene, clearAnnotations, onSquareClick]
  );

  // Precomputed highlight positions
  const selectedPos = useMemo(
    () => (selectedSquare ? squareToWorld(selectedSquare) : null),
    [selectedSquare]
  );
  const lastFromPos = useMemo(
    () => (lastMove ? squareToWorld(lastMove.from) : null),
    [lastMove]
  );
  const lastToPos = useMemo(
    () => (lastMove ? squareToWorld(lastMove.to) : null),
    [lastMove]
  );
  const premoveFromPos = useMemo(
    () => (premove ? squareToWorld(premove.from) : null),
    [premove]
  );
  const premoveToPos = useMemo(
    () => (premove ? squareToWorld(premove.to) : null),
    [premove]
  );
  const armedPos = useMemo(
    () => (armedArrow ? squareToWorld(armedArrow.from) : null),
    [armedArrow]
  );
  const checkPos = useMemo(
    () => (checkSquare ? squareToWorld(checkSquare) : null),
    [checkSquare]
  );
  const highlightedSquareEntries = useMemo(
    () =>
      Object.entries(highlightedSquares).map(([sq, color]) => ({
        square: sq as Square,
        color,
        pos: squareToWorld(sq as Square),
      })),
    [highlightedSquares]
  );

  const registerPieceMesh = useCallback(
    (sq: Square) => (mesh: THREE.Mesh | null) => {
      if (mesh) {
        pieceMeshesRef.current.set(sq, mesh);
      } else {
        pieceMeshesRef.current.delete(sq);
      }
    },
    []
  );

  return (
    <>
      {/* Lean 3-point studio lighting: ONLY 1 shadow-casting directional key light! */}
      <hemisphereLight ref={hemiLightRef} intensity={0.75} />
      <directionalLight
        ref={keyLightRef}
        position={[5.5, 11.5, 6.2]}
        intensity={1.65}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-radius={3.0}
        shadow-camera-left={-5.2}
        shadow-camera-right={5.2}
        shadow-camera-top={5.2}
        shadow-camera-bottom={-5.2}
        shadow-camera-near={1}
        shadow-camera-far={28}
        shadow-bias={-0.0003}
        shadow-normalBias={0.02}
      />
      <directionalLight
        ref={rimLightRef}
        position={[-5.8, 8.2, -8.5]}
        intensity={1.1}
        castShadow={false}
      />

      {/* Constrained OrbitControls (auto-disabled during cutscenes & flat rotation locked in 2D) */}
      <OrbitControls
        ref={(ctrl) => {
          controlsRef.current = ctrl as unknown as OrbitControlsLike | null;
        }}
        makeDefault
        enableDamping
        dampingFactor={0.08}
        enablePan={false}
        enableRotate={cameraMode === "3d" && !activeCutscene}
        minDistance={6.2}
        maxDistance={22}
        minPolarAngle={cameraMode === "2d" ? 0.001 : 0.2}
        maxPolarAngle={cameraMode === "2d" ? 0.02 : Math.PI * 0.44}
        onStart={() => cameraRig.cancelTransition()}
      />

      {/* 2-draw-call InstancedMesh chessboard (32 light + 32 dark) */}
      <group name="gambit-chessboard">
        <instancedMesh
          ref={lightBoardRef}
          args={[resources.tileGeom, resources.lightSquareMat, 32]}
          receiveShadow
          castShadow={false}
        />
        <instancedMesh
          ref={darkBoardRef}
          args={[resources.tileGeom, resources.darkSquareMat, 32]}
          receiveShadow
          castShadow={false}
        />

        {/* Hairline dark seam sub-plate + beveled architectural frame & plinth */}
        <mesh position={[0, -0.095, 0]} material={resources.borderMat} receiveShadow>
          <boxGeometry args={[8.04, 0.14, 8.04]} />
        </mesh>
        <mesh position={[0, -0.145, 0]} material={resources.borderMat} receiveShadow>
          <boxGeometry args={[8.88, 0.24, 8.88]} />
        </mesh>
        <mesh position={[0, -0.32, 0]} material={resources.borderMat}>
          <boxGeometry args={[8.42, 0.12, 8.42]} />
        </mesh>

        {/* Subtle perimeter accent inlay */}
        <mesh position={[0, -0.021, 0]} material={resources.trimMat}>
          <boxGeometry args={[8.12, 0.006, 8.12]} />
        </mesh>

        {/* Single-draw-call subtle rank/file coordinate overlay on the frame */}
        <mesh
          position={[0, -0.022, 0]}
          rotation={[-Math.PI * 0.5, 0, 0]}
          material={resources.labelMat}
        >
          <planeGeometry args={[8.88, 8.88]} />
        </mesh>

        {/* Invisible board raycast plane for crisp click-to-move, premove, & right-click arrows */}
        <mesh
          position={[0, 0.004, 0]}
          rotation={[-Math.PI * 0.5, 0, 0]}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerOut={handlePointerOut}
          onClick={handlePointerClick}
        >
          <planeGeometry args={[8, 8]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      </group>

      {/* Board square highlights (last move, premove, right-click highlights/arrows, selected, hover, check) */}
      <group name="gambit-highlights">
        {lastFromPos && (
          <mesh
            position={[lastFromPos.x, 0.003, lastFromPos.z]}
            geometry={resources.quadGeom}
            material={resources.lastMoveMat}
          />
        )}
        {lastToPos && (
          <mesh
            position={[lastToPos.x, 0.003, lastToPos.z]}
            geometry={resources.quadGeom}
            material={resources.lastMoveMat}
          />
        )}

        {premoveFromPos && (
          <mesh
            position={[premoveFromPos.x, 0.004, premoveFromPos.z]}
            geometry={resources.quadGeom}
            material={resources.premoveMat}
          />
        )}
        {premoveToPos && (
          <mesh
            position={[premoveToPos.x, 0.004, premoveToPos.z]}
            geometry={resources.quadGeom}
            material={resources.premoveMat}
          />
        )}

        {highlightedSquareEntries.map((entry) => (
          <mesh
            key={entry.square}
            position={[entry.pos.x, 0.0045, entry.pos.z]}
            geometry={resources.quadGeom}
            material={
              resources.highlightSquareMats[entry.color] ??
              resources.highlightSquareMats[ARROW_COLOR_DEFAULT]
            }
          />
        ))}

        {armedPos && armedArrow && (
          <>
            <mesh
              position={[armedPos.x, 0.0048, armedPos.z]}
              geometry={resources.quadGeom}
              material={
                resources.arrowPreviewMats[armedArrow.color] ??
                resources.arrowPreviewMats[ARROW_COLOR_DEFAULT]
              }
            />
            <mesh
              position={[armedPos.x, 0.0065, armedPos.z]}
              geometry={resources.frameRingGeom}
              material={
                resources.arrowMats[armedArrow.color] ??
                resources.arrowMats[ARROW_COLOR_DEFAULT]
              }
            />
          </>
        )}

        {drawnArrows.map((arrow) => (
          <Arrow3DMesh
            key={`${arrow.from}-${arrow.to}`}
            from={arrow.from}
            to={arrow.to}
            material={
              resources.arrowMats[arrow.color] ??
              resources.arrowMats[ARROW_COLOR_DEFAULT]
            }
          />
        ))}

        <mesh
          ref={previewArrowMeshRef}
          visible={false}
          position={[0, 0.016, 0]}
          geometry={resources.quadGeom}
          material={resources.arrowPreviewMats[ARROW_COLOR_DEFAULT]}
        />

        {selectedPos && (
          <>
            <mesh
              position={[selectedPos.x, 0.005, selectedPos.z]}
              geometry={resources.quadGeom}
              material={resources.selectedFillMat}
            />
            <mesh
              position={[selectedPos.x, 0.006, selectedPos.z]}
              geometry={resources.frameRingGeom}
              material={resources.selectedBorderMat}
            />
          </>
        )}

        {checkPos && (
          <>
            <mesh
              position={[checkPos.x, 0.005, checkPos.z]}
              geometry={resources.quadGeom}
              material={resources.checkGlowMat}
            />
            <mesh
              ref={checkRingRef}
              position={[checkPos.x, 0.007, checkPos.z]}
              geometry={resources.checkRingGeom}
              material={resources.checkRingMat}
            />
          </>
        )}

        <mesh
          ref={hoverMeshRef}
          visible={false}
          geometry={resources.frameRingGeom}
          material={resources.hoverMat}
        />

        <instancedMesh
          ref={legalDotsRef}
          args={[resources.legalDotGeom, resources.legalDotMat, MAX_LEGAL_INSTANCES]}
          frustumCulled={false}
        />
        <instancedMesh
          ref={legalRingsRef}
          args={[resources.legalRingGeom, resources.legalRingMat, MAX_LEGAL_INSTANCES]}
          frustumCulled={false}
        />
      </group>

      {/* Active Chess Pieces sharing the 6 singleton procedural Staunton geometries */}
      <group name="gambit-pieces">
        {pieces.map((piece) => {
          const pos = squareToWorld(piece.square);
          const isHiddenByCutscene =
            activeCutscene !== null &&
            (piece.square === activeCutscene.fromSquare ||
              piece.square === activeCutscene.toSquare ||
              (activeCutscene.specialType === "en_passant" &&
                piece.square ===
                  getEnPassantCapturedSquare(
                    activeCutscene.fromSquare,
                    activeCutscene.toSquare
                  )));
          return (
            <mesh
              key={piece.square}
              ref={registerPieceMesh(piece.square)}
              geometry={getPieceGeometry(piece.type)}
              material={
                piece.color === "w" ? resources.whitePieceMat : resources.blackPieceMat
              }
              position={[pos.x, 0, pos.z]}
              rotation={[0, piece.color === "w" ? 0 : Math.PI, 0]}
              visible={!isHiddenByCutscene}
              castShadow
              receiveShadow
            />
          );
        })}
      </group>

      {/* Pre-allocated zero-GC InstancedMesh VFX Pool */}
      <primitive object={vfxManager.root} />

      {/* 100% ref-driven Cutscene Director */}
      <CutsceneDirector
        activeCutscene={activeCutscene}
        skipCutsceneNonce={skipCutsceneNonce}
        userSlowMo={userSlowMo}
        vfxManager={vfxManager}
        cameraRig={cameraRig}
        controlsRef={controlsRef}
        whitePieceMat={resources.whitePieceMat}
        blackPieceMat={resources.blackPieceMat}
        hiddenSquaresRef={hiddenSquaresRef}
        moodTargetRef={moodTargetRef}
        onCutsceneComplete={onCutsceneComplete}
        onHudCue={onHudCue}
        onPlaySfx={onPlaySfx}
        onMoodChange={onMoodChange}
      />
    </>
  );
}

function detectMobileDevice(): boolean {
  if (typeof window === "undefined") return false;
  return Boolean(
    window.matchMedia?.("(pointer: coarse)").matches || window.innerWidth < 768
  );
}

export function ChessScene(props: ChessSceneProps) {
  const controlsRef = useRef<OrbitControlsLike | null>(null);
  const debugPillRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const onCanvasMissedRef = useRef<(() => void) | null>(null);
  const [isMobile, setIsMobile] = useState<boolean>(detectMobileDevice);

  useEffect(() => {
    const update = () => setIsMobile(detectMobileDevice());
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  const paused = props.paused ?? false;
  const dpr: [number, number] = isMobile
    ? props.quality === "eco"
      ? [1, 1.2]
      : [1, 1.5]
    : props.quality === "eco"
      ? [1, 1.25]
      : [1, 1.75];

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full overflow-hidden"
      onContextMenu={(e) => e.preventDefault()}
    >
      <Canvas
        frameloop={paused ? "demand" : "always"}
        onPointerMissed={() => onCanvasMissedRef.current?.()}
        shadows
        dpr={dpr}
        gl={{
          powerPreference: "high-performance",
          antialias: props.quality !== "eco",
          alpha: false,
        }}
        camera={{
          fov: 42,
          near: 0.1,
          far: 120,
          position: props.orientation === "w" ? [0, 9.6, 10.6] : [0, 9.6, -10.6],
        }}
      >
        <ChessSceneInner
          {...props}
          paused={paused}
          controlsRef={controlsRef}
          debugPillRef={debugPillRef}
          containerRef={containerRef}
          onCanvasMissedRef={onCanvasMissedRef}
        />
      </Canvas>
      <div
        ref={debugPillRef}
        style={{ display: "none" }}
        className="pointer-events-none absolute top-3 left-3 z-20 rounded-full border border-white/15 bg-black/70 px-2.5 py-1 font-mono text-[11px] tabular-nums text-white/90"
      />
    </div>
  );
}

export default ChessScene;
