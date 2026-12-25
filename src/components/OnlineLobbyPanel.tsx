"use client";

import React, { useState } from "react";
import {
  ArrowRight,
  Check,
  Copy,
  Link2,
  Loader2,
  LogOut,
  Plus,
  Share2,
} from "lucide-react";
import {
  TIME_CONTROLS,
  type PieceColor,
  type TimeControlId,
} from "@/types/chess";
import type { RoomState } from "@/types/room";
import { formatCodeClient } from "@/lib/roomClient";

interface OnlineLobbyPanelProps {
  waitingRoom: RoomState | null;
  playerName: string;
  onChangePlayerName: (name: string) => void;
  busy: boolean;
  error: string | null;
  onCreateRoom: (
    timeControl: TimeControlId,
    colorPref: PieceColor | "random"
  ) => void;
  onJoinRoom: (code: string) => void;
  onCopyLink: () => void;
  onLeaveRoom: () => void;
  copiedLink: boolean;
}

const TIME_OPTIONS: TimeControlId[] = ["untimed", "3+2", "5+0", "10+0"];
const COLOR_OPTIONS: Array<{ id: PieceColor | "random"; label: string }> = [
  { id: "w", label: "White" },
  { id: "random", label: "Random" },
  { id: "b", label: "Black" },
];

export const OnlineLobbyPanel = React.memo(function OnlineLobbyPanel({
  waitingRoom,
  playerName,
  onChangePlayerName,
  busy,
  error,
  onCreateRoom,
  onJoinRoom,
  onCopyLink,
  onLeaveRoom,
  copiedLink,
}: OnlineLobbyPanelProps) {
  const [timeControl, setTimeControl] = useState<TimeControlId>("5+0");
  const [colorPref, setColorPref] = useState<PieceColor | "random">("random");
  const [joinCode, setJoinCode] = useState("");
  const [copiedCode, setCopiedCode] = useState(false);

  const handleCopyCode = () => {
    if (!waitingRoom) return;
    void navigator.clipboard?.writeText(waitingRoom.code).then(() => {
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    });
  };

  // Waiting room state (host created a room, waiting for friend to join)
  if (waitingRoom) {
    const shareUrl =
      typeof window !== "undefined"
        ? `${window.location.origin}/r/${waitingRoom.code.replace("-", "")}`
        : `/r/${waitingRoom.code.replace("-", "")}`;

    const handleShareInvite = () => {
      if (
        typeof navigator !== "undefined" &&
        typeof navigator.share === "function"
      ) {
        void navigator
          .share({
            title: `gambit — Room ${waitingRoom.code}`,
            text: `Play chess with me on gambit! Room ${waitingRoom.code}`,
            url: shareUrl,
          })
          .catch(() => {
            // User cancelled share sheet
          });
      } else {
        onCopyLink();
      }
    };

    return (
      <div className="surface-card rounded-3xl p-5 space-y-5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold tracking-tight">Room Ready</h2>
            <p className="text-xs text-sub">
              Share the link or code with an opponent
            </p>
          </div>
          <span
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono-num"
            style={{
              backgroundColor:
                "color-mix(in srgb, var(--main-color) 14%, transparent)",
              color: "var(--main-color)",
            }}
          >
            <Loader2 className="w-3 h-3 animate-spin" />
            <span>Waiting</span>
          </span>
        </div>

        {/* Big room code display */}
        <div className="surface-nested rounded-2xl p-4 text-center space-y-2">
          <div className="text-[11px] font-mono-num uppercase tracking-wider text-sub">
            Room Code · {TIME_CONTROLS[waitingRoom.timeControl].label}
          </div>
          <div className="text-2xl font-bold font-mono-num tracking-[0.18em] text-main">
            {waitingRoom.code}
          </div>
          <div className="text-[11px] font-mono-num text-sub truncate px-2">
            {shareUrl}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={handleShareInvite}
            className="pill-btn w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold bg-main hover:opacity-90"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>Share Invite</span>
          </button>

          <button
            type="button"
            onClick={onCopyLink}
            className="pill-btn w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium surface-nested text-[color:var(--text-color)] hover:border-[color:var(--main-color)]"
          >
            {copiedLink ? (
              <>
                <Check className="w-3.5 h-3.5 text-main" />
                <span>Link Copied</span>
              </>
            ) : (
              <>
                <Link2 className="w-3.5 h-3.5" />
                <span>Copy Invite Link</span>
              </>
            )}
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleCopyCode}
              className="pill-btn inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-mono-num surface-nested text-sub hover:text-[color:var(--text-color)]"
            >
              {copiedCode ? (
                <Check className="w-3.5 h-3.5 text-main" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedCode ? "Copied" : "Copy Code"}</span>
            </button>

            <button
              type="button"
              onClick={onLeaveRoom}
              className="pill-btn inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs surface-nested text-sub hover:text-err"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Leave</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Default Online Lobby (2-click Create + Join Code)
  return (
    <div className="surface-card rounded-3xl p-5 space-y-5">
      <div>
        <h2 className="text-sm font-semibold tracking-tight">Online Match</h2>
        <p className="text-xs text-sub">
          Create a private room or join with a code
        </p>
      </div>

      {/* Optional Display Name */}
      <div className="space-y-1.5">
        <label className="text-[11px] font-mono-num uppercase tracking-wider text-sub">
          Display Name
        </label>
        <input
          type="text"
          value={playerName}
          onChange={(e) => onChangePlayerName(e.target.value)}
          maxLength={24}
          placeholder="Optional name"
          className="w-full rounded-2xl px-3.5 py-2 text-base sm:text-xs font-mono-num surface-nested outline-none focus:border-[color:var(--main-color)] transition-colors"
          style={{ color: "var(--text-color)" }}
        />
      </div>

      {/* Create Game Section */}
      <div className="surface-nested rounded-2xl p-3.5 space-y-3.5">
        <div className="space-y-1.5">
          <div className="text-[11px] font-mono-num uppercase tracking-wider text-sub">
            Time Control
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {TIME_OPTIONS.map((tc) => {
              const active = timeControl === tc;
              return (
                <button
                  key={tc}
                  type="button"
                  onClick={() => setTimeControl(tc)}
                  className="pill-btn py-1.5 text-xs font-mono-num font-medium"
                  style={{
                    backgroundColor: active
                      ? "var(--main-color)"
                      : "color-mix(in srgb, var(--sub-alt-color) 70%, transparent)",
                    color: active ? "var(--bg-color)" : "var(--sub-color)",
                  }}
                >
                  {TIME_CONTROLS[tc].label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="text-[11px] font-mono-num uppercase tracking-wider text-sub">
            Side
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {COLOR_OPTIONS.map((opt) => {
              const active = colorPref === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setColorPref(opt.id)}
                  className="pill-btn py-1.5 text-xs font-medium"
                  style={{
                    backgroundColor: active
                      ? "var(--main-color)"
                      : "color-mix(in srgb, var(--sub-alt-color) 70%, transparent)",
                    color: active ? "var(--bg-color)" : "var(--sub-color)",
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={() => onCreateRoom(timeControl, colorPref)}
          className="pill-btn w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold bg-main hover:opacity-90 disabled:opacity-50"
        >
          {busy ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Plus className="w-3.5 h-3.5" />
          )}
          <span>Create Game</span>
        </button>
      </div>

      {/* Join Room Section */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (joinCode.trim().length >= 4) {
            onJoinRoom(joinCode);
          }
        }}
        className="space-y-2"
      >
        <div className="text-[11px] font-mono-num uppercase tracking-wider text-sub">
          Join by Code
        </div>
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={joinCode}
            onChange={(e) => setJoinCode(formatCodeClient(e.target.value))}
            placeholder="K7X-92Q"
            maxLength={7}
            className="flex-1 rounded-full px-4 py-2 text-base sm:text-xs font-mono-num uppercase tracking-widest surface-nested outline-none focus:border-[color:var(--main-color)] transition-colors"
            style={{ color: "var(--text-color)" }}
          />
          <button
            type="submit"
            disabled={busy || joinCode.replace(/[^A-Z0-9]/gi, "").length < 6}
            className="pill-btn inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold surface-nested hover:border-[color:var(--main-color)] disabled:opacity-40"
          >
            <span>Join</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </form>

      {error && (
        <div
          className="rounded-2xl px-3.5 py-2.5 text-xs font-mono-num"
          style={{
            backgroundColor:
              "color-mix(in srgb, var(--error-color) 14%, transparent)",
            color: "var(--error-color)",
          }}
        >
          {error}
        </div>
      )}
    </div>
  );
});
