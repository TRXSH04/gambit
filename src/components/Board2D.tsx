"use client";

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { PieceColor, Square } from "@/types/chess";
import type { ThemeDefinition } from "@/types/theme";
import { deriveBoard3DPalette } from "@/themes/themeEngine";
import {
  FILES,
  RANKS,
  isLightSquareIndices,
  parseFenToPieces,
  type ParsedPiece,
} from "@/lib/boardHelpers";
import { ChessPiece2D } from "./ChessPiece2D";

export interface PremoveSpec {
  from: Square;
  to: Square;
}

export interface Board2DProps {
  fen: string;
  orientation: PieceColor;
  theme: ThemeDefinition;
  interactive: boolean;
  selectedSquare: Square | null;
  legalTargets: Square[];
  lastMove: { from: Square; to: Square } | null;
  checkSquare: Square | null;
  premove?: PremoveSpec | null;
  canPremove?: boolean;
  myColor?: PieceColor | null;
  onSquareClick: (square: Square) => void;
  onMoveDrop: (from: Square, to: Square) => void;
  onCancelPremove?: () => void;
}

const DRAG_THRESHOLD_PX = 5;
const GLIDE_DURATION_MS = 135;
const GLIDE_EASING = "cubic-bezier(0.2, 0.9, 0.25, 1)";

const ARROW_COLOR_DEFAULT = "#f59e0b";
const ARROW_COLOR_SHIFT = "#22c55e";
const ARROW_COLOR_CTRL = "#ef4444";
const ARROW_COLOR_ALT = "#38bdf8";

const ARROW_START_OFFSET = 28;
const ARROW_TIP_OFFSET = 12;
const ARROW_HEAD_LENGTH = 34;
const ARROW_HALF_SHAFT = 10.5;
const ARROW_HALF_HEAD = 24.5;

interface DrawnArrow {
  from: Square;
  to: Square;
  color: string;
}

function getAnnotationColor(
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

function clientPointToSquareClamped(
  clientX: number,
  clientY: number,
  rect: DOMRect,
  orientation: PieceColor
): Square | null {
  if (rect.width <= 0 || rect.height <= 0) return null;
  const relX = Math.max(0, Math.min(rect.width - 0.001, clientX - rect.left));
  const relY = Math.max(0, Math.min(rect.height - 0.001, clientY - rect.top));
  const col = Math.min(7, Math.max(0, Math.floor((relX / rect.width) * 8)));
  const row = Math.min(7, Math.max(0, Math.floor((relY / rect.height) * 8)));
  const fileIdx = orientation === "w" ? col : 7 - col;
  const rankIdx = orientation === "w" ? 7 - row : row;
  return `${FILES[fileIdx]}${RANKS[rankIdx]}` as Square;
}

/**
 * Builds a single closed, zero-overlap SVG path in the 800x800 board viewBox.
 * Knight jumps render as Chess.com-style 90-degree L-shaped bent arrows (2-square leg first,
 * then 1-square turn into the arrowhead); all other pairs render as crisp straight arrows.
 */
function buildSvgArrowPath(from: Square, to: Square, orientation: PieceColor): string {
  if (from === to) return "";

  const fromVis = squareToVisual(from, orientation);
  const toVis = squareToVisual(to, orientation);

  const ax = fromVis.col * 100 + 50;
  const ay = fromVis.row * 100 + 50;
  const bx = toVis.col * 100 + 50;
  const by = toVis.row * 100 + 50;

  const dCol = toVis.col - fromVis.col;
  const dRow = toVis.row - fromVis.row;
  const absCol = Math.abs(dCol);
  const absRow = Math.abs(dRow);

  if ((absCol === 2 && absRow === 1) || (absCol === 1 && absRow === 2)) {
    // 2-square leg first, then 1-square turn into arrowhead
    const ex = absCol === 2 ? bx : ax;
    const ey = absCol === 2 ? ay : by;

    const u1x = Math.sign(ex - ax);
    const u1y = Math.sign(ey - ay);
    const u2x = Math.sign(bx - ex);
    const u2y = Math.sign(by - ey);

    const sx = ax + u1x * ARROW_START_OFFSET;
    const sy = ay + u1y * ARROW_START_OFFSET;
    const tx = bx + u2x * ARROW_TIP_OFFSET;
    const ty = by + u2y * ARROW_TIP_OFFSET;
    const hbx = tx - u2x * ARROW_HEAD_LENGTH;
    const hby = ty - u2y * ARROW_HEAD_LENGTH;

    const ox = ex + u1x * ARROW_HALF_SHAFT - u2x * ARROW_HALF_SHAFT;
    const oy = ey + u1y * ARROW_HALF_SHAFT - u2y * ARROW_HALF_SHAFT;
    const ix = ex - u1x * ARROW_HALF_SHAFT + u2x * ARROW_HALF_SHAFT;
    const iy = ey - u1y * ARROW_HALF_SHAFT + u2y * ARROW_HALF_SHAFT;

    const p1x = sx - u2x * ARROW_HALF_SHAFT;
    const p1y = sy - u2y * ARROW_HALF_SHAFT;
    const p3x = hbx + u1x * ARROW_HALF_SHAFT;
    const p3y = hby + u1y * ARROW_HALF_SHAFT;
    const p4x = hbx + u1x * ARROW_HALF_HEAD;
    const p4y = hby + u1y * ARROW_HALF_HEAD;
    const p6x = hbx - u1x * ARROW_HALF_HEAD;
    const p6y = hby - u1y * ARROW_HALF_HEAD;
    const p7x = hbx - u1x * ARROW_HALF_SHAFT;
    const p7y = hby - u1y * ARROW_HALF_SHAFT;
    const p9x = sx + u2x * ARROW_HALF_SHAFT;
    const p9y = sy + u2y * ARROW_HALF_SHAFT;

    return `M${p1x} ${p1y} L${ox} ${oy} L${p3x} ${p3y} L${p4x} ${p4y} L${tx} ${ty} L${p6x} ${p6y} L${p7x} ${p7y} L${ix} ${iy} L${p9x} ${p9y} Z`;
  }

  const vx = bx - ax;
  const vy = by - ay;
  const dist = Math.hypot(vx, vy);
  if (dist < 1) return "";

  const ux = vx / dist;
  const uy = vy / dist;
  const px = -uy;
  const py = ux;

  const sx = ax + ux * ARROW_START_OFFSET;
  const sy = ay + uy * ARROW_START_OFFSET;
  const tx = bx + ux * ARROW_TIP_OFFSET;
  const ty = by + uy * ARROW_TIP_OFFSET;
  const hbx = tx - ux * ARROW_HEAD_LENGTH;
  const hby = ty - uy * ARROW_HEAD_LENGTH;

  const p1x = sx + px * ARROW_HALF_SHAFT;
  const p1y = sy + py * ARROW_HALF_SHAFT;
  const p2x = hbx + px * ARROW_HALF_SHAFT;
  const p2y = hby + py * ARROW_HALF_SHAFT;
  const p3x = hbx + px * ARROW_HALF_HEAD;
  const p3y = hby + py * ARROW_HALF_HEAD;
  const p5x = hbx - px * ARROW_HALF_HEAD;
  const p5y = hby - py * ARROW_HALF_HEAD;
  const p6x = hbx - px * ARROW_HALF_SHAFT;
  const p6y = hby - py * ARROW_HALF_SHAFT;
  const p7x = sx - px * ARROW_HALF_SHAFT;
  const p7y = sy - py * ARROW_HALF_SHAFT;

  return `M${p1x} ${p1y} L${p2x} ${p2y} L${p3x} ${p3y} L${tx} ${ty} L${p5x} ${p5y} L${p6x} ${p6y} L${p7x} ${p7y} Z`;
}

interface VisualCoord {
  col: number;
  row: number;
}

function squareToVisual(square: Square, orientation: PieceColor): VisualCoord {
  const fileIdx = square.charCodeAt(0) - 97;
  const rankIdx = square.charCodeAt(1) - 49;
  return orientation === "w"
    ? { col: fileIdx, row: 7 - rankIdx }
    : { col: 7 - fileIdx, row: rankIdx };
}

function clientPointToSquare(
  clientX: number,
  clientY: number,
  rect: DOMRect,
  orientation: PieceColor
): Square | null {
  if (rect.width <= 0 || rect.height <= 0) return null;
  const relX = clientX - rect.left;
  const relY = clientY - rect.top;
  if (relX < 0 || relY < 0 || relX >= rect.width || relY >= rect.height) {
    return null;
  }
  const col = Math.min(7, Math.max(0, Math.floor((relX / rect.width) * 8)));
  const row = Math.min(7, Math.max(0, Math.floor((relY / rect.height) * 8)));
  const fileIdx = orientation === "w" ? col : 7 - col;
  const rankIdx = orientation === "w" ? 7 - row : row;
  return `${FILES[fileIdx]}${RANKS[rankIdx]}` as Square;
}

function parseFenTurn(fen: string): PieceColor {
  const parts = fen.trim().split(/\s+/);
  return parts[1] === "b" ? "b" : "w";
}

interface StaticBoardGridProps {
  orientation: PieceColor;
  lightSquare: string;
  darkSquare: string;
}

/**
 * Memoized static 64-square board grid with Chess.com-style corner coordinates.
 * Never re-renders on piece selection, hover, drag, or move updates!
 */
const StaticBoardGrid = React.memo(function StaticBoardGrid({
  orientation,
  lightSquare,
  darkSquare,
}: StaticBoardGridProps) {
  const squares = useMemo(() => {
    const list: Array<{
      key: Square;
      isLight: boolean;
      rankLabel: string | null;
      fileLabel: string | null;
    }> = [];

    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const fileIdx = orientation === "w" ? col : 7 - col;
        const rankIdx = orientation === "w" ? 7 - row : row;
        const key = `${FILES[fileIdx]}${RANKS[rankIdx]}` as Square;
        const isLight = isLightSquareIndices(fileIdx, rankIdx);
        list.push({
          key,
          isLight,
          rankLabel: col === 0 ? RANKS[rankIdx] : null,
          fileLabel: row === 7 ? FILES[fileIdx] : null,
        });
      }
    }
    return list;
  }, [orientation]);

  return (
    <div className="pointer-events-none grid h-full w-full grid-cols-8 grid-rows-8">
      {squares.map((sq) => {
        const bg = sq.isLight ? lightSquare : darkSquare;
        const coordColor = sq.isLight ? darkSquare : lightSquare;
        return (
          <div
            key={sq.key}
            className="relative h-full w-full"
            style={{ backgroundColor: bg }}
          >
            {sq.rankLabel && (
              <span
                className="pointer-events-none absolute top-[4%] left-[5.5%] font-mono text-[clamp(9px,1.45vw,12px)] leading-none font-bold select-none"
                style={{ color: coordColor }}
              >
                {sq.rankLabel}
              </span>
            )}
            {sq.fileLabel && (
              <span
                className="pointer-events-none absolute right-[5.5%] bottom-[4%] font-mono text-[clamp(9px,1.45vw,12px)] leading-none font-bold select-none"
                style={{ color: coordColor }}
              >
                {sq.fileLabel}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
});

interface ActiveDragState {
  pointerId: number;
  fromSq: Square;
  startX: number;
  startY: number;
  rect: DOMRect;
  canDrag: boolean;
  isDragging: boolean;
  isTouch: boolean;
  handledOnDown: boolean;
  sourceSlotEl: HTMLDivElement | null;
}

interface ArmedArrowState {
  from: Square;
  color: string;
}

interface RightDragState {
  startSq: Square;
  lastSq: Square | null;
  color: string;
  trigger: "right" | "modifier";
  hadPremove: boolean;
  armedFrom: Square | null;
  armedColor: string | null;
}

export const Board2D: React.FC<Board2DProps> = ({
  fen,
  orientation,
  theme,
  interactive,
  selectedSquare,
  legalTargets,
  lastMove,
  checkSquare,
  premove = null,
  canPremove = false,
  myColor = null,
  onSquareClick,
  onMoveDrop,
  onCancelPremove,
}) => {
  const palette = useMemo(() => deriveBoard3DPalette(theme), [theme]);
  const pieces: ParsedPiece[] = useMemo(() => parseFenToPieces(fen), [fen]);
  const activeTurn = useMemo(() => parseFenTurn(fen), [fen]);

  // Right-click drawn arrows, armed click-to-start arrow & square highlights (cleared on left-click or new move)
  const [drawnArrows, setDrawnArrows] = useState<DrawnArrow[]>([]);
  const [highlightedSquares, setHighlightedSquares] = useState<Record<string, string>>({});
  const [armedArrow, setArmedArrow] = useState<ArmedArrowState | null>(null);

  const hasAnnotationsRef = useRef(false);
  hasAnnotationsRef.current =
    drawnArrows.length > 0 || Object.keys(highlightedSquares).length > 0;
  const armedArrowRef = useRef<ArmedArrowState | null>(null);
  armedArrowRef.current = armedArrow;
  const armedLastHoverRef = useRef<Square | null>(null);
  const premoveRef = useRef(premove);
  premoveRef.current = premove;

  const pieceBySquare = useMemo(() => {
    const map = new Map<Square, ParsedPiece>();
    for (let i = 0; i < pieces.length; i++) {
      map.set(pieces[i].square, pieces[i]);
    }
    return map;
  }, [pieces]);

  const legalTargetSet = useMemo(() => new Set<Square>(legalTargets), [legalTargets]);

  // DOM refs for zero-setState 60/120fps drag-and-drop, GPU glide transitions, & live preview arrow
  const boardRef = useRef<HTMLDivElement | null>(null);
  const dragGhostRef = useRef<HTMLDivElement | null>(null);
  const hoverRingRef = useRef<HTMLDivElement | null>(null);
  const previewArrowPathRef = useRef<SVGPathElement | null>(null);
  const pieceSlotMapRef = useRef<Map<Square, HTMLDivElement>>(new Map());
  const pieceGlideMapRef = useRef<Map<Square, HTMLDivElement>>(new Map());

  // Latest-prop refs so pointer handlers stay zero-churn and always see fresh legal targets
  const orientationRef = useRef(orientation);
  orientationRef.current = orientation;
  const interactiveRef = useRef(interactive);
  interactiveRef.current = interactive;
  const canPremoveRef = useRef(canPremove);
  canPremoveRef.current = canPremove;
  const myColorRef = useRef(myColor);
  myColorRef.current = myColor;
  const selectedSquareRef = useRef(selectedSquare);
  selectedSquareRef.current = selectedSquare;
  const legalTargetSetRef = useRef(legalTargetSet);
  legalTargetSetRef.current = legalTargetSet;
  const pieceBySquareRef = useRef(pieceBySquare);
  pieceBySquareRef.current = pieceBySquare;
  const activeTurnRef = useRef(activeTurn);
  activeTurnRef.current = activeTurn;
  const onSquareClickRef = useRef(onSquareClick);
  onSquareClickRef.current = onSquareClick;
  const onMoveDropRef = useRef(onMoveDrop);
  onMoveDropRef.current = onMoveDrop;
  const onCancelPremoveRef = useRef(onCancelPremove);
  onCancelPremoveRef.current = onCancelPremove;

  const dragRef = useRef<ActiveDragState | null>(null);
  const rightDragRef = useRef<RightDragState | null>(null);
  const arrowListenersCleanupRef = useRef<(() => void) | null>(null);
  const lastDropMoveRef = useRef<{ from: Square; to: Square; time: number } | null>(null);
  const lastAnimatedMoveKeyRef = useRef<string | null>(
    lastMove ? `${lastMove.from}-${lastMove.to}-${fen}` : null
  );

  const hidePreviewArrow = useCallback(() => {
    const pathEl = previewArrowPathRef.current;
    if (pathEl) {
      pathEl.style.display = "none";
      pathEl.setAttribute("d", "");
    }
  }, []);

  const renderPreviewArrow = useCallback(
    (from: Square, to: Square | null, color: string) => {
      const pathEl = previewArrowPathRef.current;
      if (!pathEl) return;
      if (to && to !== from) {
        const d = buildSvgArrowPath(from, to, orientationRef.current);
        pathEl.setAttribute("d", d);
        pathEl.setAttribute("fill", color);
        pathEl.style.opacity = "0.58";
        pathEl.style.display = "";
      } else {
        hidePreviewArrow();
      }
    },
    [hidePreviewArrow]
  );

  const cancelArmedArrow = useCallback(() => {
    if (!armedArrowRef.current && armedLastHoverRef.current === null) return;
    armedArrowRef.current = null;
    armedLastHoverRef.current = null;
    setArmedArrow(null);
    hidePreviewArrow();
  }, [hidePreviewArrow]);

  const toggleSquareHighlight = useCallback((sq: Square, color: string) => {
    setHighlightedSquares((prev) => {
      if (prev[sq] === color) {
        const next = { ...prev };
        delete next[sq];
        return next;
      }
      return { ...prev, [sq]: color };
    });
  }, []);

  const toggleArrow = useCallback((from: Square, to: Square, color: string) => {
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

  const detachArrowListeners = useCallback(() => {
    if (arrowListenersCleanupRef.current) {
      arrowListenersCleanupRef.current();
      arrowListenersCleanupRef.current = null;
    }
  }, []);

  const commitArrowDrag = useCallback(
    (endSq: Square | null) => {
      const rState = rightDragRef.current;
      if (!rState) return;
      rightDragRef.current = null;
      detachArrowListeners();
      hidePreviewArrow();

      const targetSq = endSq ?? rState.lastSq;
      if (!targetSq) return;

      if (targetSq !== rState.startSq) {
        // Dragged arrow (right-drag or modifier+left-drag)
        toggleArrow(rState.startSq, targetSq, rState.color);
      } else if (rState.trigger === "modifier") {
        // Modifier + left-click on same square toggles square highlight
        toggleSquareHighlight(rState.startSq, rState.color);
      } else if (rState.armedFrom !== null) {
        // Second right-click while an arrow was already armed
        if (rState.startSq === rState.armedFrom) {
          // Double right-click on same square toggles square highlight
          toggleSquareHighlight(
            rState.startSq,
            rState.armedColor ?? rState.color
          );
        } else {
          toggleArrow(
            rState.armedFrom,
            rState.startSq,
            rState.armedColor ?? rState.color
          );
        }
      } else if (rState.hadPremove) {
        // Right-click cancelled an existing premove; don't also arm a sticky arrow
        return;
      } else {
        // Single right-click arms ("starts") an arrow from this square
        const nextArmed: ArmedArrowState = {
          from: rState.startSq,
          color: rState.color,
        };
        armedArrowRef.current = nextArmed;
        armedLastHoverRef.current = rState.startSq;
        setArmedArrow(nextArmed);
      }
    },
    [detachArrowListeners, hidePreviewArrow, toggleArrow, toggleSquareHighlight]
  );

  const updatePreviewForPoint = useCallback(
    (clientX: number, clientY: number) => {
      const rState = rightDragRef.current;
      const boardEl = boardRef.current;
      if (!rState || !boardEl) return;

      const rect = boardEl.getBoundingClientRect();
      const curSq = clientPointToSquareClamped(
        clientX,
        clientY,
        rect,
        orientationRef.current
      );
      if (curSq === rState.lastSq) return;
      rState.lastSq = curSq;

      if (
        rState.armedFrom !== null &&
        curSq === rState.startSq &&
        rState.startSq !== rState.armedFrom
      ) {
        renderPreviewArrow(
          rState.armedFrom,
          rState.startSq,
          rState.armedColor ?? rState.color
        );
      } else {
        renderPreviewArrow(rState.startSq, curSq, rState.color);
      }
    },
    [renderPreviewArrow]
  );

  const updateArmedPreviewForPoint = useCallback(
    (clientX: number, clientY: number) => {
      const armed = armedArrowRef.current;
      const boardEl = boardRef.current;
      if (!armed || !boardEl) return;

      const rect = boardEl.getBoundingClientRect();
      const curSq = clientPointToSquare(
        clientX,
        clientY,
        rect,
        orientationRef.current
      );
      if (curSq === armedLastHoverRef.current) return;
      armedLastHoverRef.current = curSq;
      renderPreviewArrow(armed.from, curSq, armed.color);
    },
    [renderPreviewArrow]
  );

  const clearAnnotations = useCallback(() => {
    if (!hasAnnotationsRef.current) return;
    setDrawnArrows([]);
    setHighlightedSquares({});
  }, []);

  const cleanupDragVisuals = useCallback((state: ActiveDragState | null) => {
    const ghostEl = dragGhostRef.current;
    if (ghostEl) {
      ghostEl.style.opacity = "0";
      ghostEl.style.visibility = "hidden";
      ghostEl.style.transform = "translate3d(-9999px, -9999px, 0)";
      ghostEl.replaceChildren();
    }
    const hoverEl = hoverRingRef.current;
    if (hoverEl) {
      hoverEl.style.opacity = "0";
      hoverEl.style.boxShadow = `inset 0 0 0 4px ${palette.highlightSelected}, inset 0 0 0 5.5px rgba(255,255,255,0.45)`;
    }
    if (state?.sourceSlotEl) {
      state.sourceSlotEl.style.opacity = "1";
    }
  }, []);

  // Clear drawn arrows, armed state & highlights whenever position (FEN) changes
  useEffect(() => {
    setDrawnArrows([]);
    setHighlightedSquares({});
    rightDragRef.current = null;
    armedArrowRef.current = null;
    armedLastHoverRef.current = null;
    setArmedArrow(null);
    detachArrowListeners();
    hidePreviewArrow();
  }, [fen, detachArrowListeners, hidePreviewArrow]);

  // Ensure window arrow-drag listeners are removed on unmount
  useEffect(() => {
    return () => {
      rightDragRef.current = null;
      armedArrowRef.current = null;
      armedLastHoverRef.current = null;
      detachArrowListeners();
    };
  }, [detachArrowListeners]);

  // Cancel armed click-to-start arrow on Escape (capture phase so Command Palette does not open),
  // outside click, or window blur.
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
      const el = boardRef.current;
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
  }, [armedArrow, cancelArmedArrow]);

  // Cancel any active drag cleanly if board control or position changes mid-drag
  const canControlBoard = interactive || canPremove;
  useEffect(() => {
    if (dragRef.current) {
      cleanupDragVisuals(dragRef.current);
      dragRef.current = null;
    }
    if (rightDragRef.current) {
      rightDragRef.current = null;
      detachArrowListeners();
      hidePreviewArrow();
    }
    cancelArmedArrow();
  }, [canControlBoard, fen, orientation, cleanupDragVisuals, detachArrowListeners, hidePreviewArrow, cancelArmedArrow]);

  // Smooth GPU transform glide (~135ms) on non-drag moves (taps, opponent moves, bot replies)
  useLayoutEffect(() => {
    if (!lastMove) return;

    const moveKey = `${lastMove.from}-${lastMove.to}-${fen}`;
    if (moveKey === lastAnimatedMoveKeyRef.current) return;
    lastAnimatedMoveKeyRef.current = moveKey;

    // Skip glide if the user just dragged & dropped this exact move
    const recentDrop = lastDropMoveRef.current;
    if (
      recentDrop &&
      recentDrop.from === lastMove.from &&
      recentDrop.to === lastMove.to &&
      performance.now() - recentDrop.time < 750
    ) {
      lastDropMoveRef.current = null;
      return;
    }

    const movedPiece = pieceBySquare.get(lastMove.to);
    if (!movedPiece) return;

    const glidePairs: Array<{ from: Square; to: Square }> = [
      { from: lastMove.from, to: lastMove.to },
    ];

    // Also glide castling rook smoothly when King castles
    if (movedPiece.type === "k") {
      if (lastMove.from === "e1" && lastMove.to === "g1") {
        glidePairs.push({ from: "h1", to: "f1" });
      } else if (lastMove.from === "e1" && lastMove.to === "c1") {
        glidePairs.push({ from: "a1", to: "d1" });
      } else if (lastMove.from === "e8" && lastMove.to === "g8") {
        glidePairs.push({ from: "h8", to: "f8" });
      } else if (lastMove.from === "e8" && lastMove.to === "c8") {
        glidePairs.push({ from: "a8", to: "d8" });
      }
    }

    const cleanupTimers: number[] = [];

    for (const pair of glidePairs) {
      const glideEl = pieceGlideMapRef.current.get(pair.to);
      const slotEl = pieceSlotMapRef.current.get(pair.to);
      if (!glideEl) continue;

      const fromVis = squareToVisual(pair.from, orientation);
      const toVis = squareToVisual(pair.to, orientation);
      const dx = fromVis.col - toVis.col;
      const dy = fromVis.row - toVis.row;
      if (dx === 0 && dy === 0) continue;

      if (slotEl) slotEl.style.zIndex = "30";
      glideEl.style.transition = "none";
      glideEl.style.transform = `translate3d(${dx * 100}%, ${dy * 100}%, 0)`;

      // Force synchronous style commit before transitioning to destination
      void glideEl.offsetWidth;

      glideEl.style.transition = `transform ${GLIDE_DURATION_MS}ms ${GLIDE_EASING}`;
      glideEl.style.transform = "translate3d(0, 0, 0)";

      const timerId = window.setTimeout(() => {
        if (slotEl) slotEl.style.zIndex = "";
        glideEl.style.transition = "none";
      }, GLIDE_DURATION_MS + 30);
      cleanupTimers.push(timerId);
    }

    return () => {
      for (const id of cleanupTimers) {
        window.clearTimeout(id);
      }
    };
  }, [fen, lastMove, orientation, pieceBySquare]);

  // Pointer handlers — ZERO React setState during drag moves or live right-click arrow preview!
  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const boardEl = boardRef.current;
      if (!boardEl) return;

      // Right-click OR modifier + left-drag (touchpad friendly): arrows, square highlights, & premove cancel
      const hasModifier = e.shiftKey || e.altKey || e.ctrlKey || e.metaKey;
      const isArrowDrag = e.button === 2 || (e.button === 0 && hasModifier);
      if (isArrowDrag) {
        e.preventDefault();
        const hadPremove = premoveRef.current !== null;
        onCancelPremoveRef.current?.();

        const rect = boardEl.getBoundingClientRect();
        const startSq = clientPointToSquare(
          e.clientX,
          e.clientY,
          rect,
          orientationRef.current
        );
        if (!startSq) return;

        const trigger: "right" | "modifier" = e.button === 2 ? "right" : "modifier";
        const prevArmed = trigger === "right" ? armedArrowRef.current : null;
        if (armedArrowRef.current) {
          armedArrowRef.current = null;
          armedLastHoverRef.current = null;
          setArmedArrow(null);
        }

        detachArrowListeners();
        rightDragRef.current = {
          startSq,
          lastSq: startSq,
          color: getAnnotationColor(e, trigger),
          trigger,
          hadPremove,
          armedFrom: prevArmed?.from ?? null,
          armedColor: prevArmed?.color ?? null,
        };
        if (prevArmed && startSq !== prevArmed.from) {
          renderPreviewArrow(prevArmed.from, startSq, prevArmed.color);
        } else {
          hidePreviewArrow();
        }

        // Track on window WITHOUT setPointerCapture so Windows Precision Touchpads
        // (secondary click drop / 2-finger slide) keep updating smoothly everywhere.
        const onWinMove = (ev: PointerEvent) => {
          if (!rightDragRef.current) return;
          updatePreviewForPoint(ev.clientX, ev.clientY);
        };
        const onWinUp = (ev: PointerEvent | MouseEvent) => {
          const rState = rightDragRef.current;
          if (!rState) return;
          const expectedButton = rState.trigger === "right" ? 2 : 0;
          if (ev.button !== expectedButton && ev.type === "mouseup") return;
          const el = boardRef.current;
          const endSq = el
            ? clientPointToSquareClamped(
                ev.clientX,
                ev.clientY,
                el.getBoundingClientRect(),
                orientationRef.current
              )
            : rState.lastSq;
          commitArrowDrag(endSq);
        };
        const onWinBlur = () => {
          if (!rightDragRef.current) return;
          rightDragRef.current = null;
          detachArrowListeners();
          hidePreviewArrow();
        };

        window.addEventListener("pointermove", onWinMove);
        window.addEventListener("pointerup", onWinUp);
        window.addEventListener("mouseup", onWinUp);
        window.addEventListener("blur", onWinBlur);
        arrowListenersCleanupRef.current = () => {
          window.removeEventListener("pointermove", onWinMove);
          window.removeEventListener("pointerup", onWinUp);
          window.removeEventListener("mouseup", onWinUp);
          window.removeEventListener("blur", onWinBlur);
        };
        return;
      }

      if (e.pointerType === "mouse" && e.button !== 0) return;

      // If a click-to-start arrow is armed, left-click commits (or cancels on same square)
      // without clearing existing annotations or selecting/moving pieces.
      if (armedArrowRef.current) {
        e.preventDefault();
        const armed = armedArrowRef.current;
        const rect = boardEl.getBoundingClientRect();
        const sq = clientPointToSquare(
          e.clientX,
          e.clientY,
          rect,
          orientationRef.current
        );
        cancelArmedArrow();
        if (sq && sq !== armed.from) {
          toggleArrow(armed.from, sq, armed.color);
        }
        return;
      }

      // Left-click anywhere on the board clears all drawn arrows & square highlights
      clearAnnotations();

      const isInteractive = interactiveRef.current;
      const isPremoveAllowed = canPremoveRef.current;
      if (!isInteractive && !isPremoveAllowed) return;
      if (dragRef.current !== null) return;

      const rect = boardEl.getBoundingClientRect();
      const sq = clientPointToSquare(e.clientX, e.clientY, rect, orientationRef.current);
      if (!sq) return;

      try {
        boardEl.setPointerCapture(e.pointerId);
      } catch {
        // Safe fallback if pointer capture is unavailable
      }

      const piece = pieceBySquareRef.current.get(sq);
      const controllableColor = isInteractive
        ? activeTurnRef.current
        : myColorRef.current;
      const isControllablePiece =
        piece !== undefined &&
        controllableColor !== null &&
        piece.color === controllableColor;
      const isAlreadySelected = selectedSquareRef.current === sq;

      let handledOnDown = false;
      if (isControllablePiece) {
        // Immediately select own controllable piece on press if not already selected
        if (!isAlreadySelected) {
          onSquareClickRef.current(sq);
          handledOnDown = true;
        }
      } else {
        // Clicking empty square or enemy piece (capture / premove target / deselect) fires immediately
        onSquareClickRef.current(sq);
        handledOnDown = true;
      }

      dragRef.current = {
        pointerId: e.pointerId,
        fromSq: sq,
        startX: e.clientX,
        startY: e.clientY,
        rect,
        canDrag: isControllablePiece,
        isDragging: false,
        isTouch: e.pointerType === "touch",
        handledOnDown,
        sourceSlotEl: isControllablePiece ? pieceSlotMapRef.current.get(sq) ?? null : null,
      };
    },
    [
      cancelArmedArrow,
      clearAnnotations,
      commitArrowDrag,
      detachArrowListeners,
      hidePreviewArrow,
      renderPreviewArrow,
      toggleArrow,
      updatePreviewForPoint,
    ]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      // Live zero-setState preview arrow while holding right-click or modifier+drag
      // (deliberately NOT gated by pointerId so multi-finger touchpad slides stay smooth)
      if (rightDragRef.current) {
        updatePreviewForPoint(e.clientX, e.clientY);
        return;
      }

      // Live zero-setState preview arrow while a click-to-start arrow is armed
      if (armedArrowRef.current) {
        updateArmedPreviewForPoint(e.clientX, e.clientY);
        return;
      }

      const state = dragRef.current;
      if (!state || state.pointerId !== e.pointerId || !state.canDrag) return;

      if (!state.isDragging) {
        const dx = e.clientX - state.startX;
        const dy = e.clientY - state.startY;
        if (dx * dx + dy * dy <= DRAG_THRESHOLD_PX * DRAG_THRESHOLD_PX) {
          return;
        }

        // Crossed 5px threshold -> enter zero-setState drag mode
        state.isDragging = true;

        const ghostEl = dragGhostRef.current;
        const sourceSlotEl =
          state.sourceSlotEl ?? pieceSlotMapRef.current.get(state.fromSq) ?? null;
        state.sourceSlotEl = sourceSlotEl;

        if (ghostEl && sourceSlotEl) {
          const svgNode = sourceSlotEl.querySelector("svg");
          if (svgNode) {
            ghostEl.replaceChildren(svgNode.cloneNode(true));
          }
          sourceSlotEl.style.opacity = "0.22";
          ghostEl.style.visibility = "visible";
          ghostEl.style.opacity = "1";
        }
      }

      const { rect } = state;
      const squareSize = rect.width / 8;
      const touchLiftPx = state.isTouch ? squareSize * 0.5 : 0;
      const rawTargetY = e.clientY - touchLiftPx;
      const targetY =
        state.isTouch && rawTargetY < rect.top && e.clientY >= rect.top
          ? rect.top + 1
          : rawTargetY;

      const ghostEl = dragGhostRef.current;
      if (ghostEl) {
        const x = e.clientX - rect.left - squareSize * 0.5;
        const y = e.clientY - touchLiftPx - rect.top - squareSize * 0.5;
        const scale = state.isTouch ? 1.32 : 1.16;
        ghostEl.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${scale})`;
      }

      const hoverEl = hoverRingRef.current;
      if (hoverEl) {
        const hoverSq = clientPointToSquare(
          e.clientX,
          targetY,
          rect,
          orientationRef.current
        );
        if (
          hoverSq &&
          hoverSq !== state.fromSq &&
          legalTargetSetRef.current.has(hoverSq)
        ) {
          const vis = squareToVisual(hoverSq, orientationRef.current);
          hoverEl.style.transform = `translate3d(${vis.col * 100}%, ${vis.row * 100}%, 0)`;
          if (state.isTouch) {
            hoverEl.style.boxShadow = `inset 0 0 0 4px ${palette.highlightSelected}, 0 0 0 3px ${palette.highlightSelected}66, inset 0 0 0 6px rgba(255,255,255,0.65)`;
          }
          hoverEl.style.opacity = "1";
        } else {
          hoverEl.style.opacity = "0";
        }
      }
    },
    [palette.highlightSelected, updateArmedPreviewForPoint, updatePreviewForPoint]
  );

  const handlePointerLeave = useCallback(() => {
    if (armedArrowRef.current && !rightDragRef.current) {
      armedLastHoverRef.current = null;
      hidePreviewArrow();
    }
  }, [hidePreviewArrow]);

  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      // Finalize right-click or modifier+drag square highlight or arrow
      if (rightDragRef.current) {
        const boardEl = boardRef.current;
        const endSq = boardEl
          ? clientPointToSquareClamped(
              e.clientX,
              e.clientY,
              boardEl.getBoundingClientRect(),
              orientationRef.current
            )
          : rightDragRef.current.lastSq;
        commitArrowDrag(endSq);
        return;
      }

      const state = dragRef.current;
      if (!state || state.pointerId !== e.pointerId) return;
      dragRef.current = null;

      try {
        boardRef.current?.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if capture was already released
      }

      if (state.isDragging) {
        cleanupDragVisuals(state);
        const squareSize = state.rect.width / 8;
        const touchLiftPx = state.isTouch ? squareSize * 0.5 : 0;
        const rawTargetY = e.clientY - touchLiftPx;
        const targetY =
          state.isTouch && rawTargetY < state.rect.top && e.clientY >= state.rect.top
            ? state.rect.top + 1
            : rawTargetY;
        const dropSq = clientPointToSquare(
          e.clientX,
          targetY,
          state.rect,
          orientationRef.current
        );
        if (
          dropSq &&
          dropSq !== state.fromSq &&
          legalTargetSetRef.current.has(dropSq)
        ) {
          if (interactiveRef.current) {
            lastDropMoveRef.current = {
              from: state.fromSq,
              to: dropSq,
              time: performance.now(),
            };
          }
          onMoveDropRef.current(state.fromSq, dropSq);
        }
        return;
      }

      // Clean tap (<= 5px movement) on an already-selected piece toggles/deselects it
      if (!state.handledOnDown) {
        const upSq = clientPointToSquare(
          e.clientX,
          e.clientY,
          state.rect,
          orientationRef.current
        );
        if (upSq === state.fromSq) {
          onSquareClickRef.current(state.fromSq);
        }
      }
    },
    [cleanupDragVisuals, commitArrowDrag]
  );

  const handlePointerCancel = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      // Never cancel rightDragRef on lostpointercapture / pointercancel (touchpad drops capture)
      const state = dragRef.current;
      if (!state || state.pointerId !== e.pointerId) return;
      dragRef.current = null;
      cleanupDragVisuals(state);
    },
    [cleanupDragVisuals]
  );

  // Determine whether a legal target is a capture (including en passant!)
  const selectedPiece = selectedSquare ? pieceBySquare.get(selectedSquare) : undefined;

  const lastFromVis = lastMove ? squareToVisual(lastMove.from, orientation) : null;
  const lastToVis = lastMove ? squareToVisual(lastMove.to, orientation) : null;
  const premoveFromVis = premove ? squareToVisual(premove.from, orientation) : null;
  const premoveToVis = premove ? squareToVisual(premove.to, orientation) : null;
  const armedVis = armedArrow ? squareToVisual(armedArrow.from, orientation) : null;
  const selectedVis = selectedSquare ? squareToVisual(selectedSquare, orientation) : null;
  const checkVis = checkSquare ? squareToVisual(checkSquare, orientation) : null;

  const highlightedSquareEntries = useMemo(
    () =>
      Object.entries(highlightedSquares).map(([sq, color]) => ({
        square: sq as Square,
        color,
        vis: squareToVisual(sq as Square, orientation),
      })),
    [highlightedSquares, orientation]
  );

  const arrowPaths = useMemo(
    () =>
      drawnArrows.map((arrow) => ({
        key: `${arrow.from}-${arrow.to}`,
        color: arrow.color,
        d: buildSvgArrowPath(arrow.from, arrow.to, orientation),
      })),
    [drawnArrows, orientation]
  );

  return (
    <div
      ref={boardRef}
      role="application"
      aria-label="2D Chessboard"
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onLostPointerCapture={handlePointerCancel}
      onPointerLeave={handlePointerLeave}
      style={{
        touchAction: "none",
        WebkitUserSelect: "none",
        userSelect: "none",
        borderColor: palette.borderColor,
      }}
      className={`relative aspect-square w-full overflow-hidden rounded-[6px] border select-none shadow-lg ${
        armedArrow
          ? "cursor-crosshair"
          : canControlBoard
            ? "cursor-pointer"
            : "cursor-default"
      }`}
    >
      {/* Layer 1: Memoized 64-square static checkerboard & corner coordinates */}
      <StaticBoardGrid
        orientation={orientation}
        lightSquare={palette.lightSquare}
        darkSquare={palette.darkSquare}
      />

      {/* Layer 2: Last-move, premove, right-click square highlights, selected, and King-in-check */}
      <div className="pointer-events-none absolute inset-0 z-10">
        {lastFromVis && (
          <div
            className="absolute top-0 left-0 h-[12.5%] w-[12.5%]"
            style={{
              transform: `translate3d(${lastFromVis.col * 100}%, ${lastFromVis.row * 100}%, 0)`,
              backgroundColor: palette.highlightLastMove,
              opacity: 0.44,
            }}
          />
        )}
        {lastToVis && (
          <div
            className="absolute top-0 left-0 h-[12.5%] w-[12.5%]"
            style={{
              transform: `translate3d(${lastToVis.col * 100}%, ${lastToVis.row * 100}%, 0)`,
              backgroundColor: palette.highlightLastMove,
              opacity: 0.52,
            }}
          />
        )}
        {premoveFromVis && (
          <div
            className="absolute top-0 left-0 h-[12.5%] w-[12.5%]"
            style={{
              transform: `translate3d(${premoveFromVis.col * 100}%, ${premoveFromVis.row * 100}%, 0)`,
              backgroundColor: "rgba(224, 72, 72, 0.44)",
            }}
          />
        )}
        {premoveToVis && (
          <div
            className="absolute top-0 left-0 h-[12.5%] w-[12.5%]"
            style={{
              transform: `translate3d(${premoveToVis.col * 100}%, ${premoveToVis.row * 100}%, 0)`,
              backgroundColor: "rgba(224, 72, 72, 0.44)",
            }}
          />
        )}
        {highlightedSquareEntries.map((entry) => (
          <div
            key={entry.square}
            className="absolute top-0 left-0 h-[12.5%] w-[12.5%]"
            style={{
              transform: `translate3d(${entry.vis.col * 100}%, ${entry.vis.row * 100}%, 0)`,
              backgroundColor: entry.color,
              opacity: 0.62,
            }}
          />
        ))}
        {armedVis && armedArrow && (
          <div
            className="absolute top-0 left-0 h-[12.5%] w-[12.5%]"
            style={{
              transform: `translate3d(${armedVis.col * 100}%, ${armedVis.row * 100}%, 0)`,
              backgroundColor: `${armedArrow.color}38`,
              boxShadow: `inset 0 0 0 3px ${armedArrow.color}`,
            }}
          />
        )}
        {selectedVis && (
          <div
            className="absolute top-0 left-0 h-[12.5%] w-[12.5%]"
            style={{
              transform: `translate3d(${selectedVis.col * 100}%, ${selectedVis.row * 100}%, 0)`,
              backgroundColor: palette.highlightSelected,
              opacity: 0.46,
              boxShadow: `inset 0 0 0 2px ${palette.highlightSelected}`,
            }}
          />
        )}
        {checkVis && (
          <div
            className="absolute top-0 left-0 h-[12.5%] w-[12.5%]"
            style={{
              transform: `translate3d(${checkVis.col * 100}%, ${checkVis.row * 100}%, 0)`,
              background: `radial-gradient(circle at 50% 50%, ${palette.highlightCheck}f2 0%, ${palette.highlightCheck}b3 44%, ${palette.highlightCheck}00 78%)`,
            }}
          />
        )}
      </div>

      {/* Layer 3: Active pieces with GPU glide transitions */}
      <div className="pointer-events-none absolute inset-0 z-20">
        {pieces.map((piece) => {
          const vis = squareToVisual(piece.square, orientation);
          return (
            <div
              key={piece.square}
              ref={(el) => {
                if (el) {
                  pieceSlotMapRef.current.set(piece.square, el);
                } else {
                  pieceSlotMapRef.current.delete(piece.square);
                }
              }}
              className="absolute top-0 left-0 h-[12.5%] w-[12.5%]"
              style={{
                transform: `translate3d(${vis.col * 100}%, ${vis.row * 100}%, 0)`,
                willChange: "transform",
              }}
            >
              <div
                ref={(el) => {
                  if (el) {
                    pieceGlideMapRef.current.set(piece.square, el);
                  } else {
                    pieceGlideMapRef.current.delete(piece.square);
                  }
                }}
                className="h-full w-full p-[5%]"
                style={{ willChange: "transform" }}
              >
                <ChessPiece2D type={piece.type} color={piece.color} />
              </div>
            </div>
          );
        })}
      </div>

      {/* Layer 4: Legal move dots, capture rings, and ref-driven drag hover ring */}
      <div className="pointer-events-none absolute inset-0 z-30">
        {legalTargets.map((targetSq) => {
          const vis = squareToVisual(targetSq, orientation);
          const isEnPassantTarget =
            selectedPiece?.type === "p" &&
            selectedSquare !== null &&
            targetSq[0] !== selectedSquare[0] &&
            !pieceBySquare.has(targetSq);
          const isCapture = pieceBySquare.has(targetSq) || isEnPassantTarget;

          return (
            <div
              key={targetSq}
              className="absolute top-0 left-0 flex h-[12.5%] w-[12.5%] items-center justify-center"
              style={{
                transform: `translate3d(${vis.col * 100}%, ${vis.row * 100}%, 0)`,
              }}
            >
              {isCapture ? (
                <div
                  className="h-[88%] w-[88%] rounded-full"
                  style={{
                    border: `clamp(3.5px, 0.75vw, 6px) solid ${palette.highlightLegal}`,
                    opacity: 0.72,
                  }}
                />
              ) : (
                <div
                  className="h-[31%] w-[31%] rounded-full"
                  style={{
                    backgroundColor: palette.highlightLegal,
                    opacity: 0.56,
                  }}
                />
              )}
            </div>
          );
        })}

        {/* Dedicated zero-setState drag hover outline ring */}
        <div
          ref={hoverRingRef}
          className="absolute top-0 left-0 h-[12.5%] w-[12.5%]"
          style={{
            opacity: 0,
            willChange: "transform, opacity",
            boxShadow: `inset 0 0 0 4px ${palette.highlightSelected}, inset 0 0 0 5.5px rgba(255,255,255,0.45)`,
          }}
        />
      </div>

      {/* Layer 5: Crisp Chess.com SVG arrow overlay (committed + live zero-setState preview) */}
      <svg
        viewBox="0 0 800 800"
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[35] h-full w-full"
        style={{ opacity: 0.82 }}
      >
        {arrowPaths.map((arrow) => (
          <path key={arrow.key} d={arrow.d} fill={arrow.color} />
        ))}
        <path ref={previewArrowPathRef} style={{ display: "none" }} />
      </svg>

      {/* Layer 6: Dedicated zero-setState floating drag-ghost piece */}
      <div
        ref={dragGhostRef}
        className="pointer-events-none absolute top-0 left-0 z-40 h-[12.5%] w-[12.5%] p-[5%]"
        style={{
          opacity: 0,
          visibility: "hidden",
          willChange: "transform",
          transform: "translate3d(-9999px, -9999px, 0)",
        }}
      />
    </div>
  );
};

export default Board2D;
