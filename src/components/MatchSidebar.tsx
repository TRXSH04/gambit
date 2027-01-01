"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Eye,
  Flag,
  FlipVertical2,
  Handshake,
  Link2,
  Loader2,
  LogOut,
  Pencil,
  RotateCcw,
  Smile,
} from "lucide-react";
import type {
  BotDifficulty,
  CapturedState,
  GameMode,
  GameStatus,
  MoveRecord,
  PieceColor,
  SessionScore,
} from "@/types/chess";
import {
  ROOM_REACTIONS,
  type PlayerRole,
  type RoomClockState,
  type RoomReaction,
  type RoomReactionId,
} from "@/types/room";
import type { SyncTransportStatus } from "@/lib/roomClient";
import { ChessPiece2D } from "./ChessPiece2D";
import { LiveClock } from "./LiveClock";
import { sortCapturedPieces } from "./uiHelpers";

interface PlayerPlateInfo {
  name: string;
  color: PieceColor;
  activeTurn: boolean;
  connected?: boolean;
  isMe?: boolean;
}

interface MatchSidebarProps {
  mode: Exclude<GameMode, "lab">;
  orientation: PieceColor;
  status: GameStatus;
  moves: MoveRecord[];
  captured: CapturedState;
  topPlayer: PlayerPlateInfo;
  bottomPlayer: PlayerPlateInfo;
  clocks: RoomClockState | null;
  clocksPausedForCutscene: boolean;
  // Session score
  sessionScore: SessionScore;
  scoreLeftLabel: string;
  scoreRightLabel: string;
  scoreLeftVal: number;
  scoreRightVal: number;
  // Online-specific
  roomCode?: string;
  myRole?: PlayerRole;
  spectatorCount?: number;
  transportStatus?: SyncTransportStatus;
  copiedLink?: boolean;
  onCopyLink?: () => void;
  onLeaveRoom?: () => void;
  onRenameMe?: (newName: string) => void;
  drawOfferBy?: PieceColor | null;
  rematchOfferBy?: PieceColor | null;
  onOfferDraw?: () => void;
  onAcceptDraw?: () => void;
  onDeclineDraw?: () => void;
  activeReaction?: RoomReaction | null;
  onSendReaction?: (reaction: RoomReactionId) => void;
  // Bot-specific
  botDifficulty?: BotDifficulty;
  botThinking?: boolean;
  playerColorBot?: PieceColor;
  onChangeBotDifficulty?: (d: BotDifficulty) => void;
  onChangeBotColor?: (c: PieceColor) => void;
  // Local-specific
  autoFlipLocal?: boolean;
  onToggleAutoFlipLocal?: () => void;
  // Common actions
  onFlipBoard: () => void;
  onResign: () => void;
  onRematch: () => void;
}

export const MatchSidebar = React.memo(function MatchSidebar({
  mode,
  status,
  moves,
  captured,
  topPlayer,
  bottomPlayer,
  clocks,
  clocksPausedForCutscene,
  sessionScore,
  scoreLeftLabel,
  scoreRightLabel,
  scoreLeftVal,
  scoreRightVal,
  roomCode,
  myRole,
  spectatorCount = 0,
  transportStatus,
  copiedLink,
  onCopyLink,
  onLeaveRoom,
  onRenameMe,
  drawOfferBy,
  rematchOfferBy,
  onOfferDraw,
  onAcceptDraw,
  onDeclineDraw,
  activeReaction = null,
  onSendReaction,
  botDifficulty = "medium",
  botThinking = false,
  playerColorBot = "w",
  onChangeBotDifficulty,
  onChangeBotColor,
  autoFlipLocal = false,
  onToggleAutoFlipLocal,
  onFlipBoard,
  onResign,
  onRematch,
}: MatchSidebarProps) {
  const [confirmResign, setConfirmResign] = useState(false);
  const [reactOpen, setReactOpen] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(bottomPlayer.name);
  const movesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    movesEndRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [moves.length]);

  useEffect(() => {
    setConfirmResign(false);
  }, [status.phase, moves.length]);

  const moveRows = useMemo(() => {
    const rows: Array<{ moveNum: number; white?: MoveRecord; black?: MoveRecord }> = [];
    for (let i = 0; i < moves.length; i += 2) {
      rows.push({
        moveNum: Math.floor(i / 2) + 1,
        white: moves[i],
        black: moves[i + 1],
      });
    }
    return rows;
  }, [moves]);

  const isSpectator = mode === "play" && myRole === "spectator";
  const myColor = mode === "play" && (myRole === "w" || myRole === "b") ? myRole : null;
  const incomingDraw =
    mode === "play" &&
    myColor !== null &&
    drawOfferBy !== null &&
    drawOfferBy !== myColor;
  const outgoingDraw =
    mode === "play" && myColor !== null && drawOfferBy === myColor;
  const rematchOfferedByMe =
    mode === "play" && myColor !== null && rematchOfferBy === myColor;
  const rematchOfferedByOpponent =
    mode === "play" &&
    myColor !== null &&
    rematchOfferBy !== null &&
    rematchOfferBy !== myColor;

  const renderPlate = (player: PlayerPlateInfo, position: "top" | "bottom") => {
    const capturedByPlayer =
      player.color === "w" ? sortCapturedPieces(captured.w) : sortCapturedPieces(captured.b);
    const capturedColor: PieceColor = player.color === "w" ? "b" : "w";
    const advantage =
      player.color === "w" ? captured.materialDelta : -captured.materialDelta;

    return (
      <div
        className="surface-nested rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2.5 transition-colors"
        style={{
          borderColor: player.activeTurn
            ? "color-mix(in srgb, var(--main-color) 40%, transparent)"
            : undefined,
        }}
      >
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0 border"
              style={{
                backgroundColor: player.color === "w" ? "#eceef2" : "#1c1e22",
                borderColor: "color-mix(in srgb, var(--sub-color) 45%, transparent)",
              }}
            />

            {position === "bottom" && editingName && onRenameMe ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const trimmed = draftName.trim();
                  if (trimmed) onRenameMe(trimmed);
                  setEditingName(false);
                }}
                className="flex items-center gap-1 min-w-0 flex-1"
              >
                <input
                  type="text"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  maxLength={24}
                  autoFocus
                  onBlur={() => {
                    const trimmed = draftName.trim();
                    if (trimmed) onRenameMe(trimmed);
                    setEditingName(false);
                  }}
                  className="w-full bg-transparent border-b text-base sm:text-xs font-medium outline-none"
                  style={{ color: "var(--text-color)" }}
                />
              </form>
            ) : (
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-xs font-semibold truncate">
                  {player.name}
                </span>
                {position === "bottom" && player.isMe && onRenameMe && (
                  <button
                    type="button"
                    onClick={() => {
                      setDraftName(player.name);
                      setEditingName(true);
                    }}
                    className="text-sub hover:text-main transition-colors shrink-0"
                    title="Edit display name"
                    aria-label="Edit display name"
                  >
                    <Pencil className="w-3 h-3" />
                  </button>
                )}
              </div>
            )}

            {mode === "bot" && position === "top" && botThinking && (
              <Loader2 className="w-3 h-3 text-main animate-spin shrink-0" />
            )}

            {activeReaction && activeReaction.by === player.color && (
              <span
                key={activeReaction.id}
                className="anim-reaction-pop ml-auto shrink-0 inline-flex items-center px-2 py-0.5 rounded-full text-xs font-mono-num font-bold border shadow-md"
                style={{
                  backgroundColor: "var(--sub-alt-color)",
                  borderColor: "color-mix(in srgb, var(--main-color) 48%, transparent)",
                }}
              >
                {ROOM_REACTIONS.find((r) => r.id === activeReaction.reaction)
                  ?.display ?? activeReaction.reaction}
              </span>
            )}
          </div>

          <div className="flex items-center gap-0.5 min-h-[16px] overflow-hidden">
            {capturedByPlayer.map((p, idx) => (
              <ChessPiece2D
                key={`${p}-${idx}`}
                type={p}
                color={capturedColor}
                className="w-4 h-4 -ml-1 first:ml-0 shrink-0"
              />
            ))}
            {advantage > 0 && (
              <span className="text-[10px] font-mono-num text-main font-semibold ml-1">
                +{advantage}
              </span>
            )}
          </div>
        </div>

        {/* Isolated Live Clock */}
        <LiveClock
          clocks={clocks}
          color={player.color}
          paused={clocksPausedForCutscene}
          activeTurn={player.activeTurn}
        />
      </div>
    );
  };

  return (
    <div className="surface-card rounded-3xl p-4 sm:p-5 flex flex-col gap-3.5">
      {/* Mode Header Strip */}
      {mode === "play" && roomCode && (
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b">
          <div className="flex items-center gap-2">
            <span
              className="w-2 h-2 rounded-full"
              style={{
                backgroundColor:
                  transportStatus === "error"
                    ? "var(--error-color)"
                    : "var(--main-color)",
              }}
              title={`Sync: ${transportStatus ?? "connected"}`}
            />
            <span className="text-xs font-mono-num font-semibold tracking-wider">
              {roomCode}
            </span>
            {(spectatorCount > 0 || isSpectator) && (
              <span
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-mono-num text-sub surface-nested"
                title="Live spectators"
              >
                <Eye className="w-3 h-3 text-main" />
                <span>{spectatorCount}</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {onCopyLink && (
              <button
                type="button"
                onClick={onCopyLink}
                className="pill-btn inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-mono-num surface-nested text-sub hover:text-[color:var(--text-color)]"
              >
                {copiedLink ? (
                  <Check className="w-3 h-3 text-main" />
                ) : (
                  <Link2 className="w-3 h-3" />
                )}
                <span>{copiedLink ? "Copied" : "Link"}</span>
              </button>
            )}
            {onLeaveRoom && (
              <button
                type="button"
                onClick={onLeaveRoom}
                className="pill-btn p-1.5 surface-nested text-sub hover:text-err"
                title="Leave room"
                aria-label="Leave room"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {mode === "bot" && (
        <div className="space-y-2.5 pb-2.5 border-b">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold tracking-tight">Engine</span>
            <div className="flex items-center gap-1 p-0.5 rounded-full surface-nested">
              {(["easy", "medium", "hard"] as BotDifficulty[]).map((diff) => {
                const active = botDifficulty === diff;
                return (
                  <button
                    key={diff}
                    type="button"
                    onClick={() => onChangeBotDifficulty?.(diff)}
                    className="pill-btn px-2.5 py-1 text-[11px] font-mono-num capitalize"
                    style={{
                      backgroundColor: active ? "var(--main-color)" : "transparent",
                      color: active ? "var(--bg-color)" : "var(--sub-color)",
                    }}
                  >
                    {diff}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-mono-num text-sub">Play as</span>
            <div className="flex items-center gap-1 p-0.5 rounded-full surface-nested">
              {(
                [
                  { id: "w", label: "White" },
                  { id: "b", label: "Black" },
                ] as const
              ).map((side) => {
                const active = playerColorBot === side.id;
                return (
                  <button
                    key={side.id}
                    type="button"
                    onClick={() => onChangeBotColor?.(side.id)}
                    className="pill-btn px-2.5 py-0.5 text-[11px] font-medium"
                    style={{
                      backgroundColor: active ? "var(--main-color)" : "transparent",
                      color: active ? "var(--bg-color)" : "var(--sub-color)",
                    }}
                  >
                    {side.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {mode === "local" && (
        <div className="flex items-center justify-between gap-2 pb-2.5 border-b">
          <span className="text-xs font-semibold tracking-tight">
            Pass & Play
          </span>
          <button
            type="button"
            onClick={onToggleAutoFlipLocal}
            className="pill-btn px-3 py-1 text-[11px] font-mono-num"
            style={{
              backgroundColor: autoFlipLocal
                ? "var(--main-color)"
                : "color-mix(in srgb, var(--bg-color) 52%, transparent)",
              color: autoFlipLocal ? "var(--bg-color)" : "var(--sub-color)",
            }}
          >
            Auto-Flip: {autoFlipLocal ? "On" : "Off"}
          </button>
        </div>
      )}

      {/* Session Score Bar (when >= 1 game played or in Online room) */}
      {(sessionScore.gamesPlayed > 0 || mode === "play") && (
        <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-full surface-nested text-[11px] font-mono-num">
          <span className="truncate text-sub">{scoreLeftLabel}</span>
          <span className="font-semibold text-main shrink-0">
            {scoreLeftVal} – {scoreRightVal}
            {sessionScore.draws > 0 ? ` (${sessionScore.draws}d)` : ""}
          </span>
          <span className="truncate text-sub text-right">{scoreRightLabel}</span>
        </div>
      )}

      {/* Top Player Plate */}
      {renderPlate(topPlayer, "top")}

      {/* Scrollable SAN Move List */}
      <div className="surface-nested rounded-2xl p-2.5 h-44 sm:h-52 overflow-y-auto">
        {moveRows.length === 0 ? (
          <div className="h-full flex items-center justify-center text-xs font-mono-num text-sub">
            {status.phase === "waiting"
              ? "Waiting for opponent..."
              : "White to move"}
          </div>
        ) : (
          <div className="space-y-0.5 text-xs font-mono-num">
            {moveRows.map((row) => (
              <div
                key={row.moveNum}
                className="grid grid-cols-[2.2rem_1fr_1fr] items-center px-2 py-1 rounded-xl hover:bg-white/[0.03]"
              >
                <span className="text-sub">{row.moveNum}.</span>
                <span className="font-medium truncate">
                  {row.white?.san ?? ""}
                </span>
                <span className="font-medium truncate">
                  {row.black?.san ?? ""}
                </span>
              </div>
            ))}
            <div ref={movesEndRef} />
          </div>
        )}
      </div>

      {/* Bottom Player Plate */}
      {renderPlate(bottomPlayer, "bottom")}

      {/* Incoming Draw Offer Banner */}
      {incomingDraw && (
        <div
          className="rounded-2xl p-3 flex items-center justify-between gap-2 border"
          style={{
            backgroundColor:
              "color-mix(in srgb, var(--main-color) 12%, transparent)",
            borderColor:
              "color-mix(in srgb, var(--main-color) 32%, transparent)",
          }}
        >
          <span className="text-xs font-medium">Opponent offered a draw</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onAcceptDraw}
              className="pill-btn px-3 py-1 text-xs font-semibold bg-main"
            >
              Accept
            </button>
            <button
              type="button"
              onClick={onDeclineDraw}
              className="pill-btn px-2.5 py-1 text-xs surface-nested text-sub"
            >
              Decline
            </button>
          </div>
        </div>
      )}

      {/* Action Controls */}
      <div className="space-y-2 pt-1">
        {reactOpen && mode === "play" && !isSpectator && onSendReaction && (
          <div className="flex items-center justify-between gap-1 p-1 rounded-full surface-nested">
            {ROOM_REACTIONS.map((rxn) => (
              <button
                key={rxn.id}
                type="button"
                onClick={() => {
                  onSendReaction(rxn.id);
                  setReactOpen(false);
                }}
                className="pill-btn flex-1 py-1 text-xs font-mono-num font-semibold hover:bg-white/10"
                title={rxn.label}
                aria-label={rxn.label}
              >
                {rxn.display}
              </button>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onFlipBoard}
            className="pill-btn inline-flex items-center gap-1.5 px-3 py-2 text-xs surface-nested text-sub hover:text-[color:var(--text-color)]"
            title="Flip Board"
          >
            <FlipVertical2 className="w-3.5 h-3.5" />
            <span>Flip</span>
          </button>

          {mode === "play" && !isSpectator && onSendReaction && (
            <button
              type="button"
              onClick={() => setReactOpen((prev) => !prev)}
              className="pill-btn inline-flex items-center justify-center p-2 text-xs surface-nested hover:text-[color:var(--text-color)]"
              style={{
                color: reactOpen ? "var(--main-color)" : "var(--sub-color)",
                borderColor: reactOpen
                  ? "color-mix(in srgb, var(--main-color) 45%, transparent)"
                  : undefined,
              }}
              title="Send reaction"
              aria-label="Send reaction"
            >
              <Smile className="w-3.5 h-3.5" />
            </button>
          )}

        {!isSpectator && status.phase === "playing" && mode === "play" && onOfferDraw && (
          <button
            type="button"
            onClick={onOfferDraw}
            disabled={outgoingDraw}
            className="pill-btn inline-flex items-center gap-1.5 px-3 py-2 text-xs surface-nested text-sub hover:text-[color:var(--text-color)] disabled:opacity-50"
          >
            <Handshake className="w-3.5 h-3.5" />
            <span>{outgoingDraw ? "Draw Sent" : "Draw"}</span>
          </button>
        )}

        {!isSpectator && status.phase === "playing" && (
          <button
            type="button"
            onClick={() => {
              if (!confirmResign) {
                setConfirmResign(true);
              } else {
                setConfirmResign(false);
                onResign();
              }
            }}
            className="pill-btn inline-flex items-center gap-1.5 px-3 py-2 text-xs surface-nested transition-colors"
            style={{
              color: confirmResign ? "var(--error-color)" : "var(--sub-color)",
              borderColor: confirmResign
                ? "color-mix(in srgb, var(--error-color) 45%, transparent)"
                : undefined,
            }}
          >
            <Flag className="w-3.5 h-3.5" />
            <span>{confirmResign ? "Confirm?" : "Resign"}</span>
          </button>
        )}

        {!isSpectator &&
          (status.phase === "ended" || mode === "bot" || mode === "local") && (
            <button
              type="button"
              onClick={onRematch}
              disabled={mode === "play" && rematchOfferedByMe}
              className="pill-btn ml-auto inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-main hover:opacity-90 disabled:opacity-55"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>
                {mode === "play"
                  ? rematchOfferedByMe
                    ? "Waiting..."
                    : rematchOfferedByOpponent
                    ? "Accept Rematch"
                    : "Rematch"
                  : status.phase === "ended"
                  ? "Rematch"
                  : "New Game"}
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
});
