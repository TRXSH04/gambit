"use client";

import React, { useEffect, useState } from "react";
import { Pause } from "lucide-react";
import type { PieceColor } from "@/types/chess";
import type { RoomClockState } from "@/types/room";
import { formatClockMs } from "./uiHelpers";

export interface LiveClockProps {
  clocks: RoomClockState | null;
  color: PieceColor;
  paused?: boolean;
  activeTurn: boolean;
  compact?: boolean;
}

function computeClockSnapshot(
  clocks: RoomClockState | null,
  color: PieceColor,
  paused: boolean,
  now: number
): { ms: number | null; isPaused: boolean } {
  if (!clocks || clocks.initialMs === null) {
    return { ms: null, isPaused: false };
  }
  const base = color === "w" ? clocks.w : clocks.b;
  if (base === null) {
    return { ms: null, isPaused: false };
  }

  const pauseDeadlineActive =
    clocks.clockPausedUntil !== null && now < clocks.clockPausedUntil;
  const isPaused = paused || pauseDeadlineActive;

  if (clocks.running && clocks.activeColor === color && !isPaused) {
    const effectiveStart =
      clocks.clockPausedUntil !== null
        ? Math.max(clocks.lastTickAt, clocks.clockPausedUntil)
        : clocks.lastTickAt;
    const elapsed = Math.max(0, now - effectiveStart);
    return {
      ms: Math.max(0, base - elapsed),
      isPaused: false,
    };
  }

  return {
    ms: base,
    isPaused: isPaused && clocks.running,
  };
}

export const LiveClock = React.memo(function LiveClock({
  clocks,
  color,
  paused = false,
  activeTurn,
  compact = false,
}: LiveClockProps) {
  const [now, setNow] = useState<number>(() => Date.now());

  // Sync wall-clock snapshot immediately when authoritative clock state or pause state changes
  useEffect(() => {
    setNow(Date.now());
  }, [clocks, paused]);

  const snapshot = computeClockSnapshot(clocks, color, paused, now);
  const shouldTick = Boolean(
    clocks &&
      clocks.initialMs !== null &&
      clocks.running &&
      clocks.activeColor === color &&
      !paused
  );
  const isSubTen = snapshot.ms !== null && snapshot.ms <= 10_000;

  useEffect(() => {
    if (!shouldTick) return;
    setNow(Date.now());
    const intervalMs = isSubTen ? 100 : 250;
    const id = window.setInterval(() => {
      setNow(Date.now());
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [shouldTick, isSubTen]);

  if (snapshot.ms === null) return null;

  const isLowTime = snapshot.ms <= 20_000;

  if (compact) {
    return (
      <div className="inline-flex items-center gap-1 shrink-0">
        {snapshot.isPaused && activeTurn && (
          <Pause
            className="w-3 h-3 text-sub shrink-0"
            aria-label="Clock paused"
          />
        )}
        <div
          className="px-2 py-0.5 rounded-lg font-mono-num text-xs font-semibold tracking-tight leading-5"
          style={{
            backgroundColor: activeTurn
              ? isLowTime
                ? "color-mix(in srgb, var(--error-color) 22%, transparent)"
                : "color-mix(in srgb, var(--main-color) 18%, transparent)"
              : "color-mix(in srgb, var(--sub-alt-color) 70%, transparent)",
            color:
              activeTurn && isLowTime
                ? "var(--error-color)"
                : activeTurn
                ? "var(--text-color)"
                : "var(--sub-color)",
          }}
        >
          {formatClockMs(snapshot.ms)}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-end gap-0.5 shrink-0">
      <div
        className="px-2.5 py-1 rounded-xl font-mono-num text-sm font-semibold tracking-tight"
        style={{
          backgroundColor: activeTurn
            ? isLowTime
              ? "color-mix(in srgb, var(--error-color) 20%, transparent)"
              : "color-mix(in srgb, var(--main-color) 16%, transparent)"
            : "color-mix(in srgb, var(--sub-alt-color) 65%, transparent)",
          color:
            activeTurn && isLowTime
              ? "var(--error-color)"
              : activeTurn
              ? "var(--text-color)"
              : "var(--sub-color)",
        }}
      >
        {formatClockMs(snapshot.ms)}
      </div>
      {snapshot.isPaused && activeTurn && (
        <span className="inline-flex items-center gap-0.5 text-[10px] font-mono-num text-sub">
          <Pause className="w-2.5 h-2.5" />
          paused
        </span>
      )}
    </div>
  );
});
