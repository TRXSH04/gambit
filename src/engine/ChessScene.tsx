"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, type MutableRefObject } from "react";
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import type { PieceColor, Square } from "@/types/chess";
import type { CutsceneRequest, HudCueEvent } from "@/types/kill";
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
import { CutsceneDirector, type HiddenCutsceneSquares } from "./CutsceneDirector";
import { getPieceGeometry, warmPieceGeometries } from "./pieceGeometries";
import { VfxPoolManager } from "./vfxPool";

export type { CameraMode };
export type QualityPreset = "auto" | "high" | "eco";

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
  activeCutscene: CutsceneRequest | null;
  skipCutsceneNonce: number;
  onSquareClick: (square: Square) => void;
  onCutsceneComplete: (cutsceneId: string) => void;
  onHudCue: (cue: HudCueEvent) => void;
  onPlaySfx: (cue: string, gain?: number) => void;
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
  activeCutscene,
  skipCutsceneNonce,
  onSquareClick,
  onCutsceneComplete,
  onHudCue,
  onPlaySfx,
  controlsRef,
  debugPillRef,
}: InnerSceneProps) {
  const { gl, scene, camera } = useThree();

  // Pre-warm cached Staunton geometries once
  useMemo(() => {
    warmPieceGeometries();
  }, []);

  // Singleton per-canvas VFX pool & Camera rig
  const vfxManager = useMemo(() => new VfxPoolManager(), []);
  const cameraRig = useMemo(() => new CameraRigController(), []);

  useEffect(() => {
    return () => {
      vfxManager.dispose();
    };
  }, [vfxManager]);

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

    const tileGeom = new THREE.BoxGeometry(0.994, 0.16, 0.994);
    const lightSquareMat = new THREE.MeshStandardMaterial({
      color: initial.lightSquare,
      roughness: 0.44,
      metalness: 0.06,
    });
    const darkSquareMat = new THREE.MeshStandardMaterial({
      color: initial.darkSquare,
      roughness: 0.48,
      metalness: 0.08,
    });

    const borderMat = new THREE.MeshStandardMaterial({
      color: initial.borderColor,
      roughness: 0.42,
      metalness: 0.18,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: initial.highlightSelected,
      roughness: 0.35,
      metalness: 0.35,
      transparent: true,
      opacity: 0.32,
    });

    const whitePieceMat = new THREE.MeshPhysicalMaterial({
      color: initial.whitePiece,
      roughness: initial.whitePieceRoughness,
      metalness: 0.08,
      clearcoat: 0.24,
      clearcoatRoughness: 0.28,
    });
    whitePieceMat.userData.shared = true;

    const blackPieceMat = new THREE.MeshPhysicalMaterial({
      color: initial.blackPiece,
      roughness: Math.min(initial.blackPieceRoughness, 0.24),
      metalness: 0.3,
      clearcoat: 0.5,
      clearcoatRoughness: 0.2,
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
      resources.quadGeom.dispose();
      resources.frameRingGeom.dispose();
      resources.legalDotGeom.dispose();
      resources.legalRingGeom.dispose();
      resources.checkRingGeom.dispose();
      resources.labelTexture?.dispose();
      resources.labelMat.dispose();
    };
  }, [resources]);

  // Light refs for in-place theme updates
  const hemiLightRef = useRef<THREE.HemisphereLight>(null);
  const keyLightRef = useRef<THREE.DirectionalLight>(null);
  const rimLightRef = useRef<THREE.DirectionalLight>(null);

  // Attach scene background & fog once
  useEffect(() => {
    scene.background = resources.bgColor;
    scene.fog = resources.fog;
  }, [scene, resources]);

  // IN-PLACE THEME MUTATION (zero Canvas remounts, zero geometry/material rebuilds!)
  useEffect(() => {
    const palette = deriveBoard3DPalette(theme);

    resources.bgColor.set(palette.background);
    resources.fog.color.set(palette.fogColor);

    resources.lightSquareMat.color.set(palette.lightSquare);
    resources.darkSquareMat.color.set(palette.darkSquare);
    resources.borderMat.color.set(palette.borderColor);
    resources.trimMat.color.set(palette.highlightSelected);

    resources.whitePieceMat.color.set(palette.whitePiece);
    resources.whitePieceMat.roughness = palette.whitePieceRoughness;
    resources.blackPieceMat.color.set(palette.blackPiece);
    resources.blackPieceMat.roughness = Math.min(palette.blackPieceRoughness, 0.24);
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

    if (hemiLightRef.current) {
      hemiLightRef.current.color.set(palette.ambientLight);
      hemiLightRef.current.groundColor.set(palette.borderColor);
      hemiLightRef.current.intensity = theme.isLight ? 0.94 : 0.82;
    }
    if (keyLightRef.current) {
      keyLightRef.current.color.set(palette.keyLight);
      keyLightRef.current.intensity = theme.isLight ? 1.55 : 1.75;
    }
    if (rimLightRef.current) {
      rimLightRef.current.color.set(palette.rimLight);
      rimLightRef.current.intensity = theme.isLight ? 0.58 : 1.15;
    }

    if (resources.labelCanvas && resources.labelTexture) {
      paintBoardLabels(resources.labelCanvas, theme.subColor);
      resources.labelTexture.needsUpdate = true;
    }
  }, [theme, resources]);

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

  // Configure camera mode & orientation smoothly
  const mountedCameraRef = useRef(false);
  useEffect(() => {
    const isInitial = !mountedCameraRef.current;
    mountedCameraRef.current = true;
    cameraRig.syncCurrentPose(camera as THREE.PerspectiveCamera, controlsRef.current);
    cameraRig.configureView(cameraMode, orientation, !isInitial);
    if (isInitial) {
      cameraRig.requestReset();
    }
  }, [cameraMode, orientation, cameraRig, camera, controlsRef]);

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
  const slideTracksRef = useRef<SlideTrack[]>([]);
  const lastAnimatedMoveKeyRef = useRef<string | null>(null);

  useLayoutEffect(() => {
    if (!lastMove || activeCutscene) {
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
  }, [lastMove, fen, pieces, activeCutscene]);

  // Highlight & check pulse refs
  const checkRingRef = useRef<THREE.Mesh>(null);
  const hoverMeshRef = useRef<THREE.Mesh>(null);
  const hoverPosScratch = useRef(new THREE.Vector3());

  // Reset pointer cursor on interactive toggle / unmount
  useEffect(() => {
    if (!interactive && typeof document !== "undefined") {
      document.body.style.cursor = "default";
    }
    return () => {
      if (typeof document !== "undefined") {
        document.body.style.cursor = "default";
      }
    };
  }, [interactive]);

  // Ref-driven animation loop for smooth sliding, cutscene hiding, and King-in-check pulse
  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);

    // 1. Visibility masking during active cutscenes (zero React re-renders)
    const hidden = hiddenSquaresRef.current;
    pieceMeshesRef.current.forEach((mesh, sq) => {
      const shouldHide =
        hidden !== null &&
        (sq === hidden.from || sq === hidden.to || sq === hidden.extra);
      if (mesh.visible === shouldHide) {
        mesh.visible = !shouldHide;
      }
    });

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
  });

  // Board hit-plane raycasting (click-to-move + crisp pointer hover)
  const handlePointerMove = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      if (!interactive || activeCutscene) {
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
    [interactive, activeCutscene]
  );

  const handlePointerOut = useCallback(() => {
    if (hoverMeshRef.current) hoverMeshRef.current.visible = false;
    if (typeof document !== "undefined") {
      document.body.style.cursor = "default";
    }
  }, []);

  const handlePointerClick = useCallback(
    (e: ThreeEvent<MouseEvent>) => {
      if (!interactive || activeCutscene) return;
      // Ignore orbit drag releases
      if (e.delta > 6) return;
      e.stopPropagation();
      const sq = worldToSquare(e.point.x, e.point.z);
      if (sq) {
        onSquareClick(sq);
      }
    },
    [interactive, activeCutscene, onSquareClick]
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
  const checkPos = useMemo(
    () => (checkSquare ? squareToWorld(checkSquare) : null),
    [checkSquare]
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
        shadow-camera-left={-5}
        shadow-camera-right={5}
        shadow-camera-top={5}
        shadow-camera-bottom={-5}
        shadow-camera-near={1}
        shadow-camera-far={28}
        shadow-bias={-0.0004}
        shadow-normalBias={0.025}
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

        {/* Invisible board raycast plane for crisp click-to-move */}
        <mesh
          position={[0, 0.004, 0]}
          rotation={[-Math.PI * 0.5, 0, 0]}
          onPointerMove={handlePointerMove}
          onPointerOut={handlePointerOut}
          onClick={handlePointerClick}
        >
          <planeGeometry args={[8, 8]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      </group>

      {/* Board square highlights (last move, selected, hover, check, instanced legal markers) */}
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
        vfxManager={vfxManager}
        cameraRig={cameraRig}
        controlsRef={controlsRef}
        whitePieceMat={resources.whitePieceMat}
        blackPieceMat={resources.blackPieceMat}
        hiddenSquaresRef={hiddenSquaresRef}
        onCutsceneComplete={onCutsceneComplete}
        onHudCue={onHudCue}
        onPlaySfx={onPlaySfx}
      />
    </>
  );
}

export function ChessScene(props: ChessSceneProps) {
  const controlsRef = useRef<OrbitControlsLike | null>(null);
  const debugPillRef = useRef<HTMLDivElement | null>(null);
  const dpr: [number, number] = props.quality === "eco" ? [1, 1.25] : [1, 1.75];

  return (
    <div className="relative h-full w-full overflow-hidden">
      <Canvas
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
          controlsRef={controlsRef}
          debugPillRef={debugPillRef}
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
