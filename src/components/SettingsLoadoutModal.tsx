"use client";

import React, { useEffect } from "react";
import {
  Camera,
  FlipVertical2,
  RotateCcw,
  Sliders,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { PIECE_NAMES, type PieceType } from "@/types/chess";
import {
  DEFAULT_KILL_LOADOUT,
  KILL_CATALOG,
  KILL_LOADOUT_PRESETS,
  KILLS_BY_PIECE,
  type AudioIntensityMode,
  type KillId,
  type KillLoadout,
} from "@/types/kill";
import type { CameraMode, QualityPreset } from "./uiHelpers";

interface SettingsLoadoutModalProps {
  open: boolean;
  quality: QualityPreset;
  onChangeQuality: (q: QualityPreset) => void;
  volume: number;
  muted: boolean;
  onChangeVolume: (v: number) => void;
  onToggleMute: () => void;
  audioIntensity: AudioIntensityMode;
  onChangeAudioIntensity: (mode: AudioIntensityMode) => void;
  cameraMode: CameraMode;
  onToggleCameraMode: () => void;
  autoFlipLocal: boolean;
  onToggleAutoFlipLocal: () => void;
  onFlipBoard: () => void;
  loadout: KillLoadout;
  onChangeLoadout: (next: KillLoadout) => void;
  zenMode: boolean;
  onToggleZenMode: () => void;
  onClose: () => void;
}

const QUALITY_OPTIONS: Array<{ id: QualityPreset; label: string }> = [
  { id: "auto", label: "Auto" },
  { id: "high", label: "High" },
  { id: "eco", label: "Eco" },
];

const INTENSITY_OPTIONS: Array<{ id: AudioIntensityMode; label: string }> = [
  { id: "unhinged", label: "Unhinged" },
  { id: "balanced", label: "Balanced" },
];

const LOADOUT_PIECES: PieceType[] = ["p", "r", "n", "b", "q", "k"];

export const SettingsLoadoutModal = React.memo(function SettingsLoadoutModal({
  open,
  quality,
  onChangeQuality,
  volume,
  muted,
  onChangeVolume,
  onToggleMute,
  audioIntensity,
  onChangeAudioIntensity,
  cameraMode,
  onToggleCameraMode,
  autoFlipLocal,
  onToggleAutoFlipLocal,
  onFlipBoard,
  loadout,
  onChangeLoadout,
  zenMode,
  onToggleZenMode,
  onClose,
}: SettingsLoadoutModalProps) {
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

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center px-4"
      style={{ backgroundColor: "rgba(0, 0, 0, 0.52)" }}
      onClick={onClose}
    >
      <div
        className="anim-modal-in surface-elevated w-full max-w-lg rounded-3xl overflow-hidden flex flex-col max-h-[84vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b">
          <div className="flex items-center gap-2.5">
            <Sliders className="w-4 h-4 text-main" />
            <h2 className="text-sm font-semibold tracking-tight">Preferences</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="pill-btn p-1.5 text-sub hover:text-[color:var(--text-color)]"
            aria-label="Close preferences"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="overflow-y-auto p-5 space-y-5">
          {/* Graphics & Display */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-mono-num uppercase tracking-wider text-sub">
              Display & Camera
            </h3>
            <div className="surface-nested rounded-2xl p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-medium">Render Quality</div>
                  <div className="text-[11px] text-sub">
                    Adjust DPR & antialiasing for your GPU
                  </div>
                </div>
                <div className="flex items-center gap-1 p-1 rounded-full surface-card">
                  {QUALITY_OPTIONS.map((opt) => {
                    const active = quality === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onChangeQuality(opt.id)}
                        className="pill-btn px-3 py-1 text-xs font-medium"
                        style={{
                          backgroundColor: active
                            ? "var(--main-color)"
                            : "transparent",
                          color: active ? "var(--bg-color)" : "var(--sub-color)",
                        }}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 pt-2 border-t">
                <div>
                  <div className="text-xs font-medium">Default Camera Angle</div>
                  <div className="text-[11px] text-sub">
                    Switch between 3D perspective and flat 2D overhead
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onToggleCameraMode}
                  className="pill-btn inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-mono-num surface-card hover:border-[color:var(--main-color)]"
                >
                  <Camera className="w-3.5 h-3.5 text-main" />
                  <span>{cameraMode === "3d" ? "3D Angle" : "2D Top-Down"}</span>
                </button>
              </div>

              <div className="flex items-center justify-between gap-3 pt-2 border-t">
                <div>
                  <div className="text-xs font-medium">Auto-Flip in Local Mode</div>
                  <div className="text-[11px] text-sub">
                    Rotate perspective to active side after each turn
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onToggleAutoFlipLocal}
                  className="pill-btn px-3.5 py-1.5 text-xs font-mono-num"
                  style={{
                    backgroundColor: autoFlipLocal
                      ? "var(--main-color)"
                      : "color-mix(in srgb, var(--sub-color) 16%, transparent)",
                    color: autoFlipLocal ? "var(--bg-color)" : "var(--sub-color)",
                  }}
                >
                  {autoFlipLocal ? "On" : "Off"}
                </button>
              </div>

              <div className="flex items-center justify-between gap-3 pt-2 border-t">
                <div className="text-xs font-medium">Board Orientation</div>
                <button
                  type="button"
                  onClick={onFlipBoard}
                  className="pill-btn inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs surface-card hover:border-[color:var(--main-color)]"
                >
                  <FlipVertical2 className="w-3.5 h-3.5 text-main" />
                  <span>Flip Board</span>
                </button>
              </div>
            </div>
          </section>

          {/* Audio */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-mono-num uppercase tracking-wider text-sub">
              Audio
            </h3>
            <div className="surface-nested rounded-2xl p-3.5 space-y-3">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={onToggleMute}
                  className="pill-btn p-2 surface-card text-sub hover:text-main"
                  aria-label={muted ? "Unmute audio" : "Mute audio"}
                >
                  {muted ? (
                    <VolumeX className="w-4 h-4 text-err" />
                  ) : (
                    <Volume2 className="w-4 h-4 text-main" />
                  )}
                </button>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={muted ? 0 : Math.round(volume * 100)}
                  onChange={(e) => onChangeVolume(Number(e.target.value) / 100)}
                  className="flex-1 accent-[var(--main-color)] cursor-pointer"
                  aria-label="Master volume"
                />
                <span className="text-xs font-mono-num text-sub w-10 text-right">
                  {muted ? "0%" : `${Math.round(volume * 100)}%`}
                </span>
              </div>

              <div className="flex items-center justify-between gap-3 pt-2 border-t">
                <div>
                  <div className="text-xs font-medium">Audio Impact</div>
                  <div className="text-[11px] text-sub">
                    Dynamic headroom & acoustics during capture sequences
                  </div>
                </div>
                <div className="flex items-center gap-1 p-1 rounded-full surface-card">
                  {INTENSITY_OPTIONS.map((opt) => {
                    const active = audioIntensity === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onChangeAudioIntensity(opt.id)}
                        className="pill-btn px-3 py-1 text-xs font-medium"
                        style={{
                          backgroundColor: active
                            ? "var(--main-color)"
                            : "transparent",
                          color: active ? "var(--bg-color)" : "var(--sub-color)",
                        }}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>

          {/* Understated Finisher Loadout */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-mono-num uppercase tracking-wider text-sub">
                Capture Sequences
              </h3>
              <button
                type="button"
                onClick={() => onChangeLoadout({ ...DEFAULT_KILL_LOADOUT })}
                className="pill-btn inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-mono-num text-sub hover:text-main surface-nested"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Set All Random</span>
              </button>
            </div>
            <div className="surface-nested rounded-2xl p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-medium">
                    Zen Mode (Pure Chess)
                  </div>
                  <div className="text-[11px] text-sub">
                    Quiet moves without 3D capture sequences
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onToggleZenMode}
                  className="pill-btn px-3.5 py-1.5 text-xs font-mono-num shrink-0"
                  style={{
                    backgroundColor: zenMode
                      ? "var(--main-color)"
                      : "color-mix(in srgb, var(--sub-color) 16%, transparent)",
                    color: zenMode ? "var(--bg-color)" : "var(--sub-color)",
                  }}
                >
                  {zenMode ? "On" : "Off"}
                </button>
              </div>

              <div className="pt-2 border-t space-y-2">
                <div className="text-[11px] font-mono-num text-sub">
                  Preset Packs
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {KILL_LOADOUT_PRESETS.map((preset) => {
                    const isActive =
                      !zenMode &&
                      LOADOUT_PIECES.every(
                        (p) => loadout[p] === preset.loadout[p]
                      );
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => onChangeLoadout({ ...preset.loadout })}
                        className="pill-btn px-2.5 py-1 text-[11px] font-mono-num"
                        style={{
                          backgroundColor: isActive
                            ? "var(--main-color)"
                            : "color-mix(in srgb, var(--sub-color) 16%, transparent)",
                          color: isActive ? "var(--bg-color)" : "var(--sub-color)",
                        }}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div
                className={`pt-2 border-t grid grid-cols-1 sm:grid-cols-2 gap-2.5 transition-opacity ${
                  zenMode ? "opacity-50" : "opacity-100"
                }`}
              >
                {LOADOUT_PIECES.map((piece) => {
                  const options = KILLS_BY_PIECE[piece];
                  return (
                    <label
                      key={piece}
                      className="flex flex-col gap-1 text-xs"
                    >
                      <span className="text-[11px] text-sub font-mono-num">
                        {PIECE_NAMES[piece]}
                      </span>
                      <select
                        value={loadout[piece]}
                        onChange={(e) => {
                          const val = e.target.value as KillId | "random";
                          onChangeLoadout({ ...loadout, [piece]: val });
                        }}
                        className="rounded-xl px-2.5 py-1.5 text-xs font-mono-num border outline-none"
                        style={{
                          backgroundColor: "var(--bg-color)",
                          color: "var(--text-color)",
                          borderColor:
                            "color-mix(in srgb, var(--sub-color) 22%, transparent)",
                        }}
                      >
                        <option value="random">Random</option>
                        {options.map((killId) => (
                          <option key={killId} value={killId}>
                            {KILL_CATALOG[killId].name}
                          </option>
                        ))}
                      </select>
                    </label>
                  );
                })}
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
});
