"use client";

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import type { PieceColor, Square } from "@/types/chess";
import type { ThemeDefinition } from "@/types/theme";
import { deriveBoard3DPalette } from "@/themes/themeEngine";
import {
  FILES,
  RANKS,
  isLightSquareIndices,
  parseFenToPieces,
  type ParsedPiece,
} from "@/engine/boardCoords";
import { ChessPiece2D } from "./ChessPiece2D";

export interface Board2DProps {
  fen: string;
  orientation: PieceColor;
  theme: ThemeDefinition;
  interactive: boolean;
  selectedSquare: Square | null;
  legalTargets: Square[];
  lastMove: { from: Square; to: Square } | null;
  checkSquare: Square | null;
  onSquareClick: (square: Square) => void;
  onMoveDrop: (from: Square, to: Square) => void;
}

const DRAG_THRESHOLD_PX = 5;
const GLIDE_DURATION_MS = 135;
const GLIDE_EASING = "cubic-bezier(0.2, 0.9, 0.25, 1)";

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
  handledOnDown: boolean;
  sourceSlotEl: HTMLDivElement | null;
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
  onSquareClick,
  onMoveDrop,
}) => {
  const palette = useMemo(() => deriveBoard3DPalette(theme), [theme]);
  const pieces: ParsedPiece[] = useMemo(() => parseFenToPieces(fen), [fen]);
  const activeTurn = useMemo(() => parseFenTurn(fen), [fen]);

  const pieceBySquare = useMemo(() => {
    const map = new Map<Square, ParsedPiece>();
    for (let i = 0; i < pieces.length; i++) {
      map.set(pieces[i].square, pieces[i]);
    }
    return map;
  }, [pieces]);

  const legalTargetSet = useMemo(() => new Set<Square>(legalTargets), [legalTargets]);

  // DOM refs for zero-setState 60/120fps drag-and-drop & GPU glide transitions
  const boardRef = useRef<HTMLDivElement | null>(null);
  const dragGhostRef = useRef<HTMLDivElement | null>(null);
  const hoverRingRef = useRef<HTMLDivElement | null>(null);
  const pieceSlotMapRef = useRef<Map<Square, HTMLDivElement>>(new Map());
  const pieceGlideMapRef = useRef<Map<Square, HTMLDivElement>>(new Map());

  // Latest-prop refs so pointer handlers stay zero-churn and always see fresh legal targets
  const orientationRef = useRef(orientation);
  orientationRef.current = orientation;
  const interactiveRef = useRef(interactive);
  interactiveRef.current = interactive;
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

  const dragRef = useRef<ActiveDragState | null>(null);
  const lastDropMoveRef = useRef<{ from: Square; to: Square; time: number } | null>(null);
  const lastAnimatedMoveKeyRef = useRef<string | null>(
    lastMove ? `${lastMove.from}-${lastMove.to}-${fen}` : null
  );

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
    }
    if (state?.sourceSlotEl) {
      state.sourceSlotEl.style.opacity = "1";
    }
  }, []);

  // Cancel any active drag cleanly if board becomes non-interactive or position changes mid-drag
  useEffect(() => {
    if (dragRef.current) {
      cleanupDragVisuals(dragRef.current);
      dragRef.current = null;
    }
  }, [interactive, fen, orientation, cleanupDragVisuals]);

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

  // Pointer handlers — ZERO React setState during drag moves!
  const handlePointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (!interactiveRef.current) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (dragRef.current !== null) return;

    const boardEl = boardRef.current;
    if (!boardEl) return;

    const rect = boardEl.getBoundingClientRect();
    const sq = clientPointToSquare(e.clientX, e.clientY, rect, orientationRef.current);
    if (!sq) return;

    try {
      boardEl.setPointerCapture(e.pointerId);
    } catch {
      // Safe fallback if pointer capture is unavailable
    }

    const piece = pieceBySquareRef.current.get(sq);
    const isActiveTurnPiece = piece !== undefined && piece.color === activeTurnRef.current;
    const isAlreadySelected = selectedSquareRef.current === sq;

    let handledOnDown = false;
    if (isActiveTurnPiece) {
      // Immediately select own active-turn piece on press if not already selected
      if (!isAlreadySelected) {
        onSquareClickRef.current(sq);
        handledOnDown = true;
      }
    } else {
      // Clicking empty square or enemy piece (capture / deselect) fires immediately
      onSquareClickRef.current(sq);
      handledOnDown = true;
    }

    dragRef.current = {
      pointerId: e.pointerId,
      fromSq: sq,
      startX: e.clientX,
      startY: e.clientY,
      rect,
      canDrag: isActiveTurnPiece,
      isDragging: false,
      handledOnDown,
      sourceSlotEl: isActiveTurnPiece ? pieceSlotMapRef.current.get(sq) ?? null : null,
    };
  }, []);

  const handlePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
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
    const ghostEl = dragGhostRef.current;
    if (ghostEl) {
      const x = e.clientX - rect.left - squareSize * 0.5;
      const y = e.clientY - rect.top - squareSize * 0.5;
      ghostEl.style.transform = `translate3d(${x}px, ${y}px, 0) scale(1.16)`;
    }

    const hoverEl = hoverRingRef.current;
    if (hoverEl) {
      const hoverSq = clientPointToSquare(
        e.clientX,
        e.clientY,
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
        hoverEl.style.opacity = "1";
      } else {
        hoverEl.style.opacity = "0";
      }
    }
  }, []);

  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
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
        const dropSq = clientPointToSquare(
          e.clientX,
          e.clientY,
          state.rect,
          orientationRef.current
        );
        if (
          dropSq &&
          dropSq !== state.fromSq &&
          legalTargetSetRef.current.has(dropSq)
        ) {
          lastDropMoveRef.current = {
            from: state.fromSq,
            to: dropSq,
            time: performance.now(),
          };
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
    [cleanupDragVisuals]
  );

  const handlePointerCancel = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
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
  const selectedVis = selectedSquare ? squareToVisual(selectedSquare, orientation) : null;
  const checkVis = checkSquare ? squareToVisual(checkSquare, orientation) : null;

  return (
    <div
      ref={boardRef}
      role="application"
      aria-label="2D Chessboard"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onLostPointerCapture={handlePointerCancel}
      style={{
        touchAction: "none",
        WebkitUserSelect: "none",
        userSelect: "none",
        borderColor: palette.borderColor,
      }}
      className={`relative aspect-square w-full overflow-hidden rounded-[6px] border select-none shadow-lg ${
        interactive ? "cursor-pointer" : "cursor-default"
      }`}
    >
      {/* Layer 1: Memoized 64-square static checkerboard & corner coordinates */}
      <StaticBoardGrid
        orientation={orientation}
        lightSquare={palette.lightSquare}
        darkSquare={palette.darkSquare}
      />

      {/* Layer 2: Last-move, selected, and King-in-check square highlights */}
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

      {/* Layer 5: Dedicated zero-setState floating drag-ghost piece */}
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
