"use client";

import React, { useEffect } from "react";
import { X } from "lucide-react";
import type { PieceColor, PieceType } from "@/types/chess";
import { ChessPiece2D } from "./ChessPiece2D";

interface PromotionModalProps {
  open: boolean;
  color: PieceColor;
  onSelect: (piece: Extract<PieceType, "q" | "r" | "b" | "n">) => void;
  onCancel: () => void;
}

const CHOICES: Array<{
  type: Extract<PieceType, "q" | "r" | "b" | "n">;
  label: string;
  keyHint: string;
}> = [
  { type: "q", label: "Queen", keyHint: "Q" },
  { type: "r", label: "Rook", keyHint: "R" },
  { type: "b", label: "Bishop", keyHint: "B" },
  { type: "n", label: "Knight", keyHint: "N" },
];

export const PromotionModal = React.memo(function PromotionModal({
  open,
  color,
  onSelect,
  onCancel,
}: PromotionModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onCancel();
      } else if (e.key.toLowerCase() === "q") {
        onSelect("q");
      } else if (e.key.toLowerCase() === "r") {
        onSelect("r");
      } else if (e.key.toLowerCase() === "b") {
        onSelect("b");
      } else if (e.key.toLowerCase() === "n") {
        onSelect("n");
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, onSelect, onCancel]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center px-4"
      style={{ backgroundColor: "rgba(0, 0, 0, 0.52)" }}
      onClick={onCancel}
    >
      <div
        className="anim-modal-in surface-elevated w-full max-w-sm rounded-3xl p-5 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold tracking-tight">Promote Pawn</h2>
            <p className="text-xs text-sub">Select a piece to continue</p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="pill-btn p-1.5 text-sub hover:text-[color:var(--text-color)]"
            aria-label="Cancel promotion"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-4 gap-2">
          {CHOICES.map((c) => (
            <button
              key={c.type}
              type="button"
              onClick={() => onSelect(c.type)}
              className="surface-nested rounded-2xl py-3.5 px-2 flex flex-col items-center gap-1.5 transition-all hover:border-[color:var(--main-color)] active:scale-95"
            >
              <ChessPiece2D
                type={c.type}
                color={color}
                className="w-10 h-10"
              />
              <span className="text-xs font-medium">{c.label}</span>
              <span className="text-[10px] font-mono-num text-sub">{c.keyHint}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
});
