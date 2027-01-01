"use client";

import React, { useMemo, useState } from "react";
import { Camera, FastForward, Play, Shuffle } from "lucide-react";
import { PIECE_NAMES, type PieceType } from "@/types/chess";
import {
  ALL_KILL_IDS,
  KILL_CATALOG,
  KILLS_BY_PIECE,
  SPECIAL_KILL_IDS,
  type KillId,
} from "@/types/kill";
import { ChessPiece2D } from "./ChessPiece2D";

interface KillLabPanelProps {
  isPlaying: boolean;
  onTrigger: (attacker: PieceType, victim: PieceType, killId: KillId) => void;
  onSkip: () => void;
  onSnapshot?: () => void;
}

const PIECES: PieceType[] = ["p", "r", "n", "b", "q", "k"];

const GROUPS: Array<{ id: PieceType | "special"; label: string; ids: KillId[] }> = [
  { id: "p", label: "Pawn", ids: KILLS_BY_PIECE.p },
  { id: "r", label: "Rook", ids: KILLS_BY_PIECE.r },
  { id: "n", label: "Knight", ids: KILLS_BY_PIECE.n },
  { id: "b", label: "Bishop", ids: KILLS_BY_PIECE.b },
  { id: "q", label: "Queen", ids: KILLS_BY_PIECE.q },
  { id: "k", label: "King", ids: KILLS_BY_PIECE.k },
  { id: "special", label: "Special", ids: SPECIAL_KILL_IDS },
];

export const KillLabPanel = React.memo(function KillLabPanel({
  isPlaying,
  onTrigger,
  onSkip,
  onSnapshot,
}: KillLabPanelProps) {
  const [attacker, setAttacker] = useState<PieceType>("b");
  const [victim, setVictim] = useState<PieceType>("p");
  const [selectedKill, setSelectedKill] = useState<KillId>("bishop_360_noscope");

  const activeMeta = useMemo(() => KILL_CATALOG[selectedKill], [selectedKill]);

  const handleSelectKill = (killId: KillId) => {
    setSelectedKill(killId);
    const meta = KILL_CATALOG[killId];
    if (meta.piece !== "special") {
      setAttacker(meta.piece);
    } else if (meta.specialType === "promotion" || meta.specialType === "en_passant") {
      setAttacker("p");
      if (meta.specialType === "en_passant") setVictim("p");
    } else if (meta.specialType === "checkmate") {
      setVictim("k");
    }
  };

  const handleRandom = () => {
    const id = ALL_KILL_IDS[Math.floor(Math.random() * ALL_KILL_IDS.length)];
    const meta = KILL_CATALOG[id];
    const nextAttacker =
      meta.piece !== "special"
        ? meta.piece
        : meta.specialType === "checkmate"
        ? attacker
        : "p";
    const nextVictim =
      meta.specialType === "checkmate"
        ? "k"
        : meta.specialType === "en_passant"
        ? "p"
        : victim;
    setSelectedKill(id);
    setAttacker(nextAttacker);
    setVictim(nextVictim);
    onTrigger(nextAttacker, nextVictim, id);
  };

  return (
    <div className="surface-card rounded-3xl p-3.5 sm:p-5 flex flex-col gap-3 sm:gap-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold tracking-tight">Sequence Lab</h2>
          <p className="text-xs text-sub">Preview capture animations on board</p>
        </div>
        <span className="text-[11px] font-mono-num text-sub px-2.5 py-0.5 rounded-full surface-nested">
          {ALL_KILL_IDS.length} total
        </span>
      </div>

      {/* Selected metadata + Trigger Controls (always visible above the fold on mobile) */}
      <div className="surface-nested rounded-2xl p-3 space-y-2.5">
        <div className="space-y-0.5">
          <div className="flex items-center justify-between text-xs font-mono-num">
            <span className="font-semibold">{activeMeta.name}</span>
            <span className="text-sub">{activeMeta.durationSec.toFixed(1)}s</span>
          </div>
          <p className="text-[11px] text-sub leading-relaxed">
            {activeMeta.description}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onTrigger(attacker, victim, selectedKill)}
            className="pill-btn flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold bg-main hover:opacity-90"
          >
            <Play className="w-3.5 h-3.5" />
            <span>Trigger</span>
          </button>

          <button
            type="button"
            onClick={handleRandom}
            className="pill-btn p-2.5 surface-nested text-sub hover:text-main"
            title="Trigger random sequence"
            aria-label="Trigger random sequence"
          >
            <Shuffle className="w-4 h-4" />
          </button>

          {onSnapshot && (
            <button
              type="button"
              onClick={onSnapshot}
              className="pill-btn p-2.5 surface-nested text-sub hover:text-main"
              title="Share snapshot"
              aria-label="Share snapshot"
            >
              <Camera className="w-4 h-4" />
            </button>
          )}

          {isPlaying && (
            <button
              type="button"
              onClick={onSkip}
              className="pill-btn p-2.5 surface-nested text-sub hover:text-[color:var(--text-color)]"
              title="Skip current sequence"
              aria-label="Skip current sequence"
            >
              <FastForward className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Attacker & Victim Pickers */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="surface-nested rounded-2xl p-2.5 space-y-1.5">
          <div className="text-[10px] font-mono-num uppercase tracking-wider text-sub">
            Attacker
          </div>
          <div className="grid grid-cols-6 gap-1">
            {PIECES.map((p) => {
              const active = attacker === p;
              return (
                <button
                  key={p}
                  type="button"
                  onClick={() => setAttacker(p)}
                  className="h-8 rounded-lg flex items-center justify-center transition-colors"
                  style={{
                    backgroundColor: active
                      ? "color-mix(in srgb, var(--main-color) 28%, transparent)"
                      : "transparent",
                    border: active
                      ? "1px solid var(--main-color)"
                      : "1px solid transparent",
                  }}
                  title={PIECE_NAMES[p]}
                  aria-label={`Attacker ${PIECE_NAMES[p]}`}
                >
                  <ChessPiece2D type={p} color="w" className="w-5 h-5" />
                </button>
              );
            })}
          </div>
        </div>

        <div className="surface-nested rounded-2xl p-2.5 space-y-1.5">
          <div className="text-[10px] font-mono-num uppercase tracking-wider text-sub">
            Target
          </div>
          <div className="grid grid-cols-6 gap-1">
            {PIECES.map((p) => {
              const active = victim === p;
              return (
                <button
                  key={p}
                  type="button"
                  onClick={() => setVictim(p)}
                  className="h-8 rounded-lg flex items-center justify-center transition-colors"
                  style={{
                    backgroundColor: active
                      ? "color-mix(in srgb, var(--main-color) 28%, transparent)"
                      : "transparent",
                    border: active
                      ? "1px solid var(--main-color)"
                      : "1px solid transparent",
                  }}
                  title={PIECE_NAMES[p]}
                  aria-label={`Target ${PIECE_NAMES[p]}`}
                >
                  <ChessPiece2D type={p} color="b" className="w-5 h-5" />
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Grouped 24-Animation Selector */}
      <div className="surface-nested rounded-2xl p-2.5 max-h-52 lg:max-h-64 overflow-y-auto space-y-3">
        {GROUPS.map((group) => (
          <div key={group.id} className="space-y-1">
            <div className="px-1.5 text-[10px] font-mono-num uppercase tracking-wider text-sub">
              {group.label} ({group.ids.length})
            </div>
            <div className="grid grid-cols-2 gap-1">
              {group.ids.map((id) => {
                const meta = KILL_CATALOG[id];
                const active = selectedKill === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => handleSelectKill(id)}
                    className="px-2.5 py-1.5 rounded-xl text-left text-xs font-mono-num transition-colors truncate"
                    style={{
                      backgroundColor: active
                        ? "var(--main-color)"
                        : "color-mix(in srgb, var(--sub-alt-color) 65%, transparent)",
                      color: active ? "var(--bg-color)" : "var(--text-color)",
                    }}
                    title={meta.description}
                  >
                    {meta.name}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
});
