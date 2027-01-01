"use client";

import React, { useEffect } from "react";
import { Film, RotateCcw, Share2, Trophy, X } from "lucide-react";
import type { GameStatus, PieceColor, SessionScore } from "@/types/chess";
import { formatReasonLabel } from "./uiHelpers";

interface MatchResultModalProps {
  open: boolean;
  status: GameStatus;
  sessionScore: SessionScore;
  leftLabel: string;
  rightLabel: string;
  leftScore: number;
  rightScore: number;
  isOnline: boolean;
  isSpectator: boolean;
  rematchOfferedByMe: boolean;
  rematchOfferedByOpponent: boolean;
  highlightCount?: number;
  onWatchHighlights?: () => void;
  onShareCard?: () => void;
  onRematch: () => void;
  onClose: () => void;
}

export const MatchResultModal = React.memo(function MatchResultModal({
  open,
  status,
  sessionScore,
  leftLabel,
  rightLabel,
  leftScore,
  rightScore,
  isOnline,
  isSpectator,
  rematchOfferedByMe,
  rematchOfferedByOpponent,
  highlightCount = 0,
  onWatchHighlights,
  onShareCard,
  onRematch,
  onClose,
}: MatchResultModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, onClose]);

  if (!open || status.phase !== "ended") return null;

  const winnerTitle =
    status.winner === "draw"
      ? "Draw"
      : status.winner === ("w" as PieceColor)
      ? "White Wins"
      : "Black Wins";

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center px-4"
      style={{ backgroundColor: "rgba(0, 0, 0, 0.48)" }}
      onClick={onClose}
    >
      <div
        className="anim-modal-in surface-elevated w-full max-w-sm rounded-3xl p-6 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0"
              style={{
                backgroundColor:
                  "color-mix(in srgb, var(--main-color) 16%, transparent)",
                color: "var(--main-color)",
              }}
            >
              <Trophy className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-semibold tracking-tight">{winnerTitle}</h2>
              <p className="text-xs text-sub font-mono-num">
                {formatReasonLabel(status.reason)}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="pill-btn p-1.5 text-sub hover:text-[color:var(--text-color)]"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Live head-to-head session score */}
        <div className="surface-nested rounded-2xl p-4 space-y-2">
          <div className="text-[11px] uppercase tracking-wider text-sub font-mono-num text-center">
            Session Score
          </div>
          <div className="flex items-center justify-center gap-3 text-base font-mono-num font-semibold">
            <span className="truncate max-w-[110px] text-right">{leftLabel}</span>
            <span
              className="px-2.5 py-0.5 rounded-full text-sm"
              style={{
                backgroundColor:
                  "color-mix(in srgb, var(--main-color) 16%, transparent)",
                color: "var(--main-color)",
              }}
            >
              {leftScore} – {rightScore}
            </span>
            <span className="truncate max-w-[110px] text-left">{rightLabel}</span>
          </div>
          {sessionScore.draws > 0 && (
            <div className="text-[11px] text-sub font-mono-num text-center">
              {sessionScore.draws} {sessionScore.draws === 1 ? "draw" : "draws"} ·{" "}
              {sessionScore.gamesPlayed}{" "}
              {sessionScore.gamesPlayed === 1 ? "game" : "games"}
            </div>
          )}
        </div>

        {((highlightCount > 0 && onWatchHighlights) || onShareCard) && (
          <div className="flex items-center gap-2">
            {highlightCount > 0 && onWatchHighlights && (
              <button
                type="button"
                onClick={onWatchHighlights}
                className="pill-btn flex-1 inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium surface-nested text-[color:var(--text-color)] hover:border-[color:var(--main-color)]"
              >
                <Film className="w-3.5 h-3.5 text-main" />
                <span>Watch Highlights ({highlightCount})</span>
              </button>
            )}
            {onShareCard && (
              <button
                type="button"
                onClick={onShareCard}
                className={`pill-btn inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium surface-nested text-sub hover:text-[color:var(--text-color)] ${
                  highlightCount > 0 && onWatchHighlights ? "" : "flex-1"
                }`}
                title="Share match snapshot"
                aria-label="Share match snapshot"
              >
                <Share2 className="w-3.5 h-3.5 text-main" />
                <span>Share</span>
              </button>
            )}
          </div>
        )}

        <div className="flex items-center gap-2.5">
          {!isSpectator && (
            <button
              type="button"
              onClick={onRematch}
              disabled={isOnline && rematchOfferedByMe}
              className="pill-btn flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold bg-main hover:opacity-90 disabled:opacity-60"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>
                {isOnline && rematchOfferedByMe
                  ? "Waiting for opponent..."
                  : isOnline && rematchOfferedByOpponent
                  ? "Accept Rematch"
                  : "Rematch"}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="pill-btn px-4 py-2.5 text-xs font-medium surface-nested text-sub hover:text-[color:var(--text-color)]"
          >
            Inspect Board
          </button>
        </div>
      </div>
    </div>
  );
});
