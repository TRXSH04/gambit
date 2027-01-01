"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Bot,
  Box,
  Check,
  Eye,
  Flag,
  FlaskConical,
  FlipVertical2,
  Grid2x2,
  Handshake,
  Link2,
  List,
  Loader2,
  LogOut,
  Minimize2,
  Pencil,
  Play,
  RotateCcw,
  Share2,
  Smile,
  Users,
  Volume2,
  VolumeX,
  X,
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
import { sortCapturedPieces, type CameraMode } from "./uiHelpers";

export interface CompactPlayerInfo {
  name: string;
  color: PieceColor;
  activeTurn: boolean;
  connected?: boolean;
  isMe?: boolean;
}

/* -------------------------------------------------------------------------- */
/* Compact 44px Player Strip (Mobile Match + Fullscreen Mode)                 */
/* -------------------------------------------------------------------------- */

interface MobilePlayerBarProps {
  player: CompactPlayerInfo;
  captured: CapturedState;
  clocks: RoomClockState | null;
  clocksPaused: boolean;
  botThinking?: boolean;
  activeReaction?: RoomReaction | null;
  className?: string;
}

export const MobilePlayerBar = React.memo(function MobilePlayerBar({
  player,
  captured,
  clocks,
  clocksPaused,
  botThinking = false,
  activeReaction = null,
  className = "",
}: MobilePlayerBarProps) {
  const capturedByPlayer = useMemo(
    () =>
      player.color === "w"
        ? sortCapturedPieces(captured.w)
        : sortCapturedPieces(captured.b),
    [player.color, captured.w, captured.b]
  );
  const capturedColor: PieceColor = player.color === "w" ? "b" : "w";
  const advantage =
    player.color === "w" ? captured.materialDelta : -captured.materialDelta;

  return (
    <div
      className={`h-11 px-2.5 rounded-xl surface-nested flex items-center justify-between gap-2 transition-colors ${className}`}
      style={{
        borderColor: player.activeTurn
          ? "color-mix(in srgb, var(--main-color) 46%, transparent)"
          : undefined,
      }}
    >
      <div className="flex items-center gap-2 min-w-0 flex-1">
        <div
          className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 border"
          style={{
            backgroundColor:
              player.color === "w"
                ? "color-mix(in srgb, var(--text-color) 12%, transparent)"
                : "color-mix(in srgb, var(--bg-color) 72%, transparent)",
            borderColor: player.activeTurn
              ? "color-mix(in srgb, var(--main-color) 48%, transparent)"
              : "color-mix(in srgb, var(--sub-color) 20%, transparent)",
          }}
        >
          <ChessPiece2D type="k" color={player.color} className="w-5 h-5" />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-xs font-semibold truncate leading-tight">
              {player.name}
            </span>
            {botThinking && (
              <Loader2 className="w-3 h-3 text-main animate-spin shrink-0" />
            )}
            {activeReaction && activeReaction.by === player.color && (
              <span
                key={activeReaction.id}
                className="anim-reaction-pop ml-auto shrink-0 inline-flex items-center px-1.5 py-0.5 rounded-full text-[11px] font-mono-num font-bold border shadow-md leading-none"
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

          <div className="flex items-center gap-0.5 min-h-[14px] overflow-hidden">
            {capturedByPlayer.slice(0, 12).map((p, idx) => (
              <ChessPiece2D
                key={`${p}-${idx}`}
                type={p}
                color={capturedColor}
                className="w-3.5 h-3.5 -ml-1 first:ml-0 shrink-0"
              />
            ))}
            {advantage > 0 && (
              <span className="text-[10px] font-mono-num text-main font-semibold ml-1 leading-none">
                +{advantage}
              </span>
            )}
          </div>
        </div>
      </div>

      <LiveClock
        clocks={clocks}
        color={player.color}
        paused={clocksPaused}
        activeTurn={player.activeTurn}
        compact
      />
    </div>
  );
});

/* -------------------------------------------------------------------------- */
/* Compact 40px Match Action Bar (Mobile Active Match)                        */
/* -------------------------------------------------------------------------- */

interface MobileMatchActionBarProps {
  mode: Exclude<GameMode, "lab">;
  status: GameStatus;
  moveCount: number;
  roomCode?: string;
  myRole?: PlayerRole;
  spectatorCount?: number;
  transportStatus?: SyncTransportStatus;
  copiedLink?: boolean;
  onCopyLink?: () => void;
  drawOfferBy?: PieceColor | null;
  rematchOfferBy?: PieceColor | null;
  onOfferDraw?: () => void;
  onAcceptDraw?: () => void;
  onDeclineDraw?: () => void;
  onSendReaction?: (reaction: RoomReactionId) => void;
  botDifficulty?: BotDifficulty;
  autoFlipLocal?: boolean;
  onToggleAutoFlipLocal?: () => void;
  onOpenDrawer: () => void;
  onFlipBoard: () => void;
  onResign: () => void;
  onRematch: () => void;
  className?: string;
}

export const MobileMatchActionBar = React.memo(function MobileMatchActionBar({
  mode,
  status,
  moveCount,
  roomCode,
  myRole,
  spectatorCount = 0,
  transportStatus,
  copiedLink,
  onCopyLink,
  drawOfferBy,
  rematchOfferBy,
  onOfferDraw,
  onAcceptDraw,
  onDeclineDraw,
  onSendReaction,
  botDifficulty = "medium",
  autoFlipLocal = false,
  onToggleAutoFlipLocal,
  onOpenDrawer,
  onFlipBoard,
  onResign,
  onRematch,
  className = "",
}: MobileMatchActionBarProps) {
  const [confirmResign, setConfirmResign] = useState(false);
  const [reactOpen, setReactOpen] = useState(false);

  useEffect(() => {
    setConfirmResign(false);
  }, [status.phase, moveCount]);

  const isSpectator = mode === "play" && myRole === "spectator";
  const myColor =
    mode === "play" && (myRole === "w" || myRole === "b") ? myRole : null;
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

  return (
    <div className={`space-y-1.5 ${className}`}>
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
              className="pill-btn flex-1 py-1 text-xs font-mono-num font-semibold"
              title={rxn.label}
              aria-label={rxn.label}
            >
              {rxn.display}
            </button>
          ))}
        </div>
      )}

      {incomingDraw && (
        <div
          className="rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-2 border"
          style={{
            backgroundColor:
              "color-mix(in srgb, var(--main-color) 14%, transparent)",
            borderColor:
              "color-mix(in srgb, var(--main-color) 35%, transparent)",
          }}
        >
          <span className="text-[11px] font-medium truncate">
            Draw offered
          </span>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onAcceptDraw}
              className="pill-btn px-2.5 py-1 text-[11px] font-semibold bg-main"
            >
              Accept
            </button>
            <button
              type="button"
              onClick={onDeclineDraw}
              className="pill-btn px-2 py-1 text-[11px] surface-nested text-sub"
            >
              Decline
            </button>
          </div>
        </div>
      )}

      <div className="h-10 flex items-center justify-between gap-1.5">
        {/* Left: Mode context pill */}
        {mode === "play" && roomCode ? (
          <button
            type="button"
            onClick={onCopyLink}
            className="pill-btn h-9 px-2.5 inline-flex items-center gap-1.5 text-[11px] font-mono-num surface-nested text-sub hover:text-[color:var(--text-color)] min-w-0"
            title="Copy invite link"
          >
            <span
              className="w-1.5 h-1.5 rounded-full shrink-0"
              style={{
                backgroundColor:
                  transportStatus === "error"
                    ? "var(--error-color)"
                    : "var(--main-color)",
              }}
            />
            <span className="font-semibold text-[color:var(--text-color)] truncate">
              {roomCode}
            </span>
            {spectatorCount > 0 && (
              <span className="inline-flex items-center gap-0.5 text-sub">
                <Eye className="w-3 h-3 text-main" />
                {spectatorCount}
              </span>
            )}
            {copiedLink ? (
              <Check className="w-3 h-3 text-main shrink-0" />
            ) : (
              <Link2 className="w-3 h-3 shrink-0" />
            )}
          </button>
        ) : mode === "bot" ? (
          <button
            type="button"
            onClick={onOpenDrawer}
            className="pill-btn h-9 px-2.5 inline-flex items-center gap-1.5 text-[11px] font-mono-num surface-nested text-sub hover:text-[color:var(--text-color)]"
          >
            <Bot className="w-3.5 h-3.5 text-main" />
            <span className="capitalize">{botDifficulty}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onToggleAutoFlipLocal}
            className="pill-btn h-9 px-2.5 inline-flex items-center gap-1 text-[11px] font-mono-num surface-nested"
            style={{
              color: autoFlipLocal ? "var(--main-color)" : "var(--sub-color)",
            }}
          >
            <span>Auto-Flip: {autoFlipLocal ? "On" : "Off"}</span>
          </button>
        )}

        {/* Right: Quick match controls */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onOpenDrawer}
            className="pill-btn h-9 px-2.5 inline-flex items-center gap-1 text-[11px] font-mono-num surface-nested text-sub hover:text-[color:var(--text-color)]"
            aria-label="Open moves and room details"
          >
            <List className="w-3.5 h-3.5 text-main" />
            <span>{Math.ceil(moveCount / 2)}</span>
          </button>

          <button
            type="button"
            onClick={onFlipBoard}
            className="pill-btn h-9 w-9 inline-flex items-center justify-center surface-nested text-sub hover:text-[color:var(--text-color)]"
            title="Flip board"
            aria-label="Flip board"
          >
            <FlipVertical2 className="w-3.5 h-3.5" />
          </button>

          {mode === "play" && !isSpectator && onSendReaction && (
            <button
              type="button"
              onClick={() => setReactOpen((prev) => !prev)}
              className="pill-btn h-9 w-9 inline-flex items-center justify-center surface-nested"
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

          {!isSpectator &&
            status.phase === "playing" &&
            mode === "play" &&
            onOfferDraw && (
              <button
                type="button"
                onClick={onOfferDraw}
                disabled={outgoingDraw}
                className="pill-btn h-9 w-9 inline-flex items-center justify-center surface-nested text-sub hover:text-[color:var(--text-color)] disabled:opacity-45"
                title={outgoingDraw ? "Draw offered" : "Offer draw"}
                aria-label="Offer draw"
              >
                <Handshake className="w-3.5 h-3.5" />
              </button>
            )}

          {!isSpectator && status.phase === "playing" ? (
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
              className="pill-btn h-9 px-2.5 inline-flex items-center gap-1 text-[11px] font-medium surface-nested"
              style={{
                color: confirmResign ? "var(--error-color)" : "var(--sub-color)",
                borderColor: confirmResign
                  ? "color-mix(in srgb, var(--error-color) 48%, transparent)"
                  : undefined,
              }}
              aria-label="Resign match"
            >
              <Flag className="w-3.5 h-3.5" />
              {confirmResign && <span>Confirm</span>}
            </button>
          ) : (
            !isSpectator && (
              <button
                type="button"
                onClick={onRematch}
                disabled={mode === "play" && rematchOfferedByMe}
                className="pill-btn h-9 px-3 inline-flex items-center gap-1 text-[11px] font-semibold bg-main disabled:opacity-50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>
                  {mode === "play"
                    ? rematchOfferedByMe
                      ? "Wait"
                      : rematchOfferedByOpponent
                      ? "Accept"
                      : "Rematch"
                    : "New"}
                </span>
              </button>
            )
          )}
        </div>
      </div>
    </div>
  );
});

/* -------------------------------------------------------------------------- */
/* Fullscreen Bottom Control Bar                                              */
/* -------------------------------------------------------------------------- */

interface FullscreenControlBarProps {
  mode: GameMode;
  status: GameStatus;
  moveCount: number;
  cameraMode: CameraMode;
  muted: boolean;
  myRole?: PlayerRole;
  drawOfferBy?: PieceColor | null;
  rematchOfferBy?: PieceColor | null;
  onExitFullscreen: () => void;
  onToggleCameraMode: () => void;
  onToggleMute: () => void;
  onFlipBoard: () => void;
  onOpenDrawer: () => void;
  onOfferDraw?: () => void;
  onResign: () => void;
  onRematch: () => void;
}

export const FullscreenControlBar = React.memo(function FullscreenControlBar({
  mode,
  status,
  moveCount,
  cameraMode,
  muted,
  myRole,
  drawOfferBy,
  rematchOfferBy,
  onExitFullscreen,
  onToggleCameraMode,
  onToggleMute,
  onFlipBoard,
  onOpenDrawer,
  onOfferDraw,
  onResign,
  onRematch,
}: FullscreenControlBarProps) {
  const [confirmResign, setConfirmResign] = useState(false);

  useEffect(() => {
    setConfirmResign(false);
  }, [status.phase, moveCount]);

  const isSpectator = mode === "play" && myRole === "spectator";
  const myColor =
    mode === "play" && (myRole === "w" || myRole === "b") ? myRole : null;
  const outgoingDraw =
    mode === "play" && myColor !== null && drawOfferBy === myColor;
  const rematchOfferedByMe =
    mode === "play" && myColor !== null && rematchOfferBy === myColor;

  return (
    <div className="w-full max-w-[min(100vw,calc(100dvh-152px))] flex items-center justify-between gap-1.5 py-1">
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={onExitFullscreen}
          className="pill-btn h-9 px-3 inline-flex items-center gap-1.5 text-xs font-medium surface-nested text-[color:var(--text-color)] hover:border-[color:var(--main-color)]"
          title="Exit Fullscreen"
          aria-label="Exit Fullscreen"
        >
          <Minimize2 className="w-3.5 h-3.5 text-main" />
          <span className="hidden xs:inline sm:inline">Exit</span>
        </button>

        <button
          type="button"
          onClick={onToggleCameraMode}
          className="pill-btn h-9 px-2.5 inline-flex items-center gap-1 text-xs font-mono-num surface-nested text-sub hover:text-[color:var(--text-color)]"
          title="Toggle 2D / 3D"
        >
          {cameraMode === "3d" ? (
            <Box className="w-3.5 h-3.5 text-main" />
          ) : (
            <Grid2x2 className="w-3.5 h-3.5 text-main" />
          )}
          <span>{cameraMode.toUpperCase()}</span>
        </button>

        <button
          type="button"
          onClick={onToggleMute}
          className="pill-btn h-9 w-9 inline-flex items-center justify-center surface-nested text-sub hover:text-[color:var(--text-color)]"
          title={muted ? "Unmute" : "Mute"}
          aria-label={muted ? "Unmute" : "Mute"}
        >
          {muted ? (
            <VolumeX className="w-3.5 h-3.5 text-err" />
          ) : (
            <Volume2 className="w-3.5 h-3.5" />
          )}
        </button>
      </div>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={onFlipBoard}
          className="pill-btn h-9 w-9 inline-flex items-center justify-center surface-nested text-sub hover:text-[color:var(--text-color)]"
          title="Flip board"
          aria-label="Flip board"
        >
          <FlipVertical2 className="w-3.5 h-3.5" />
        </button>

        {mode !== "lab" && (
          <button
            type="button"
            onClick={onOpenDrawer}
            className="pill-btn h-9 px-2.5 inline-flex items-center gap-1 text-xs font-mono-num surface-nested text-sub hover:text-[color:var(--text-color)]"
            title="Moves & Match Details"
          >
            <List className="w-3.5 h-3.5 text-main" />
            <span>{Math.ceil(moveCount / 2)}</span>
          </button>
        )}

        {mode === "play" &&
          !isSpectator &&
          status.phase === "playing" &&
          onOfferDraw && (
            <button
              type="button"
              onClick={onOfferDraw}
              disabled={outgoingDraw}
              className="pill-btn h-9 w-9 inline-flex items-center justify-center surface-nested text-sub hover:text-[color:var(--text-color)] disabled:opacity-45"
              title={outgoingDraw ? "Draw sent" : "Offer draw"}
              aria-label="Offer draw"
            >
              <Handshake className="w-3.5 h-3.5" />
            </button>
          )}

        {mode !== "lab" && !isSpectator && status.phase === "playing" && (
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
            className="pill-btn h-9 px-2.5 inline-flex items-center gap-1 text-xs surface-nested"
            style={{
              color: confirmResign ? "var(--error-color)" : "var(--sub-color)",
              borderColor: confirmResign
                ? "color-mix(in srgb, var(--error-color) 48%, transparent)"
                : undefined,
            }}
            title="Resign"
          >
            <Flag className="w-3.5 h-3.5" />
            {confirmResign && <span>Confirm</span>}
          </button>
        )}

        {mode !== "lab" && !isSpectator && status.phase === "ended" && (
          <button
            type="button"
            onClick={onRematch}
            disabled={mode === "play" && rematchOfferedByMe}
            className="pill-btn h-9 px-3 inline-flex items-center gap-1 text-xs font-semibold bg-main disabled:opacity-55"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Rematch</span>
          </button>
        )}
      </div>
    </div>
  );
});

/* -------------------------------------------------------------------------- */
/* Slide-Up Moves & Room Drawer (GPU transform transition, z-[45])            */
/* -------------------------------------------------------------------------- */

interface MovesRoomDrawerProps {
  open: boolean;
  onClose: () => void;
  mode: Exclude<GameMode, "lab">;
  status: GameStatus;
  moves: MoveRecord[];
  sessionScore: SessionScore;
  scoreLeftLabel: string;
  scoreRightLabel: string;
  scoreLeftVal: number;
  scoreRightVal: number;
  myName: string;
  canRenameMe: boolean;
  roomCode?: string;
  myRole?: PlayerRole;
  spectatorCount?: number;
  copiedLink?: boolean;
  onCopyLink?: () => void;
  onLeaveRoom?: () => void;
  onRenameMe?: (name: string) => void;
  drawOfferBy?: PieceColor | null;
  rematchOfferBy?: PieceColor | null;
  onAcceptDraw?: () => void;
  onDeclineDraw?: () => void;
  botDifficulty?: BotDifficulty;
  playerColorBot?: PieceColor;
  onChangeBotDifficulty?: (d: BotDifficulty) => void;
  onChangeBotColor?: (c: PieceColor) => void;
  autoFlipLocal?: boolean;
  onToggleAutoFlipLocal?: () => void;
  onRematch: () => void;
}

export const MovesRoomDrawer = React.memo(function MovesRoomDrawer({
  open,
  onClose,
  mode,
  status,
  moves,
  sessionScore,
  scoreLeftLabel,
  scoreRightLabel,
  scoreLeftVal,
  scoreRightVal,
  myName,
  canRenameMe,
  roomCode,
  myRole,
  spectatorCount = 0,
  copiedLink,
  onCopyLink,
  onLeaveRoom,
  onRenameMe,
  drawOfferBy,
  rematchOfferBy,
  onAcceptDraw,
  onDeclineDraw,
  botDifficulty = "medium",
  playerColorBot = "w",
  onChangeBotDifficulty,
  onChangeBotColor,
  autoFlipLocal = false,
  onToggleAutoFlipLocal,
  onRematch,
}: MovesRoomDrawerProps) {
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(myName);
  const movesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const raf = requestAnimationFrame(() => {
      movesEndRef.current?.scrollIntoView({ block: "nearest" });
    });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [open, onClose, moves.length]);

  const moveRows = useMemo(() => {
    const rows: Array<{
      moveNum: number;
      white?: MoveRecord;
      black?: MoveRecord;
    }> = [];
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
  const myColor =
    mode === "play" && (myRole === "w" || myRole === "b") ? myRole : null;
  const incomingDraw =
    mode === "play" &&
    myColor !== null &&
    drawOfferBy !== null &&
    drawOfferBy !== myColor;
  const rematchOfferedByMe =
    mode === "play" && myColor !== null && rematchOfferBy === myColor;
  const rematchOfferedByOpponent =
    mode === "play" &&
    myColor !== null &&
    rematchOfferBy !== null &&
    rematchOfferBy !== myColor;

  const handleShareInvite = () => {
    if (!roomCode) return;
    const clean = roomCode.replace(/[^A-Z0-9]/gi, "");
    const url =
      typeof window !== "undefined"
        ? `${window.location.origin}/r/${clean}`
        : `/r/${clean}`;
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      void navigator
        .share({
          title: `gambit — Room ${roomCode}`,
          text: `Play chess with me on gambit! Room ${roomCode}`,
          url,
        })
        .catch(() => {
          // User cancelled share sheet
        });
    } else {
      onCopyLink?.();
    }
  };

  return (
    <div
      className={`fixed inset-0 z-[45] transition-opacity duration-200 ${
        open
          ? "opacity-100 pointer-events-auto"
          : "opacity-0 pointer-events-none"
      }`}
      aria-hidden={!open}
    >
      {/* Backdrop */}
      <div
        className="absolute inset-0"
        style={{ backgroundColor: "rgba(0, 0, 0, 0.52)" }}
        onClick={onClose}
      />

      {/* Slide-up Sheet (pure GPU transform) */}
      <div
        className={`absolute inset-x-0 bottom-0 mx-auto w-full max-w-lg rounded-t-3xl border-t border-x flex flex-col max-h-[78dvh] transition-transform duration-200 ease-out pb-[env(safe-area-inset-bottom)] ${
          open ? "translate-y-0" : "translate-y-full"
        }`}
        style={{
          backgroundColor: "var(--sub-alt-color)",
          borderColor: "color-mix(in srgb, var(--sub-color) 22%, transparent)",
          willChange: "transform",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drag handle + header */}
        <div className="pt-2.5 pb-3 px-4 border-b space-y-2">
          <div
            className="w-10 h-1 rounded-full mx-auto opacity-35"
            style={{ backgroundColor: "var(--sub-color)" }}
          />
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <h2 className="text-sm font-semibold tracking-tight">
                {mode === "play" && roomCode
                  ? `Room ${roomCode}`
                  : mode === "bot"
                  ? "Bot Match"
                  : "Pass & Play"}
              </h2>
              {mode === "play" && spectatorCount > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-mono-num text-sub surface-nested">
                  <Eye className="w-3 h-3 text-main" />
                  {spectatorCount}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="pill-btn p-1.5 text-sub hover:text-[color:var(--text-color)]"
              aria-label="Close drawer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="overflow-y-auto p-4 space-y-3.5">
          {/* Session Score */}
          {(sessionScore.gamesPlayed > 0 || mode === "play") && (
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-full surface-nested text-xs font-mono-num">
              <span className="truncate text-sub">{scoreLeftLabel}</span>
              <span className="font-semibold text-main shrink-0">
                {scoreLeftVal} – {scoreRightVal}
                {sessionScore.draws > 0 ? ` (${sessionScore.draws}d)` : ""}
              </span>
              <span className="truncate text-sub text-right">
                {scoreRightLabel}
              </span>
            </div>
          )}

          {/* Incoming Draw Offer */}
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

          {/* Mode-Specific Controls */}
          {mode === "play" && roomCode && (
            <div className="surface-nested rounded-2xl p-3 space-y-2.5">
              {canRenameMe && onRenameMe && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-mono-num text-sub">
                    Your name
                  </span>
                  {editingName ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const trimmed = draftName.trim();
                        if (trimmed) onRenameMe(trimmed);
                        setEditingName(false);
                      }}
                      className="flex items-center gap-1.5"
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
                        className="w-36 bg-transparent border-b text-base sm:text-xs font-medium outline-none text-right"
                        style={{ color: "var(--text-color)" }}
                      />
                    </form>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setDraftName(myName);
                        setEditingName(true);
                      }}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold hover:text-main"
                    >
                      <span>{myName}</span>
                      <Pencil className="w-3 h-3 text-sub" />
                    </button>
                  )}
                </div>
              )}

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={handleShareInvite}
                  className="pill-btn py-2 px-2.5 inline-flex items-center justify-center gap-1.5 text-xs font-semibold bg-main"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>Share</span>
                </button>
                <button
                  type="button"
                  onClick={onCopyLink}
                  className="pill-btn py-2 px-2.5 inline-flex items-center justify-center gap-1.5 text-xs font-mono-num surface-nested text-sub hover:text-[color:var(--text-color)]"
                >
                  {copiedLink ? (
                    <Check className="w-3.5 h-3.5 text-main" />
                  ) : (
                    <Link2 className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedLink ? "Copied" : "Link"}</span>
                </button>
                {onLeaveRoom && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onLeaveRoom();
                    }}
                    className="pill-btn py-2 px-2.5 inline-flex items-center justify-center gap-1.5 text-xs surface-nested text-sub hover:text-err"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Leave</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {mode === "bot" && (
            <div className="surface-nested rounded-2xl p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium">Difficulty</span>
                <div className="flex items-center gap-1 p-0.5 rounded-full surface-nested">
                  {(["easy", "medium", "hard"] as BotDifficulty[]).map((diff) => {
                    const active = botDifficulty === diff;
                    return (
                      <button
                        key={diff}
                        type="button"
                        onClick={() => onChangeBotDifficulty?.(diff)}
                        className="pill-btn px-2.5 py-1 text-xs font-mono-num capitalize"
                        style={{
                          backgroundColor: active
                            ? "var(--main-color)"
                            : "transparent",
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
                <span className="text-xs text-sub">Play as</span>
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
                        className="pill-btn px-3 py-1 text-xs font-medium"
                        style={{
                          backgroundColor: active
                            ? "var(--main-color)"
                            : "transparent",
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
            <div className="surface-nested rounded-2xl p-3 flex items-center justify-between gap-2">
              <span className="text-xs font-medium">Auto-Flip Board</span>
              <button
                type="button"
                onClick={onToggleAutoFlipLocal}
                className="pill-btn px-3 py-1 text-xs font-mono-num"
                style={{
                  backgroundColor: autoFlipLocal
                    ? "var(--main-color)"
                    : "color-mix(in srgb, var(--bg-color) 52%, transparent)",
                  color: autoFlipLocal ? "var(--bg-color)" : "var(--sub-color)",
                }}
              >
                {autoFlipLocal ? "On" : "Off"}
              </button>
            </div>
          )}

          {/* Move List */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-mono-num uppercase tracking-wider text-sub px-1">
              Moves ({moves.length})
            </div>
            <div className="surface-nested rounded-2xl p-2.5 max-h-52 overflow-y-auto">
              {moveRows.length === 0 ? (
                <div className="py-6 text-center text-xs font-mono-num text-sub">
                  {status.phase === "waiting"
                    ? "Waiting for opponent..."
                    : "White to move"}
                </div>
              ) : (
                <div className="space-y-0.5 text-xs font-mono-num">
                  {moveRows.map((row) => (
                    <div
                      key={row.moveNum}
                      className="grid grid-cols-[2.2rem_1fr_1fr] items-center px-2 py-1 rounded-xl"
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
          </div>

          {/* Rematch / New Game */}
          {!isSpectator &&
            (status.phase === "ended" || mode === "bot" || mode === "local") && (
              <button
                type="button"
                onClick={() => {
                  onRematch();
                  onClose();
                }}
                disabled={mode === "play" && rematchOfferedByMe}
                className="pill-btn w-full py-2.5 inline-flex items-center justify-center gap-2 text-xs font-semibold bg-main disabled:opacity-55"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>
                  {mode === "play"
                    ? rematchOfferedByMe
                      ? "Waiting for Opponent..."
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

/* -------------------------------------------------------------------------- */
/* Pinned Mobile Bottom Navigation Bar (lg:hidden, zero blur lag)             */
/* -------------------------------------------------------------------------- */

const MOBILE_NAV_ITEMS: Array<{
  id: GameMode;
  label: string;
  icon: React.ReactNode;
}> = [
  { id: "play", label: "Play", icon: <Play className="w-4 h-4" /> },
  { id: "bot", label: "Bot", icon: <Bot className="w-4 h-4" /> },
  { id: "local", label: "Local", icon: <Users className="w-4 h-4" /> },
  { id: "lab", label: "Lab", icon: <FlaskConical className="w-4 h-4" /> },
];

interface MobileBottomNavProps {
  mode: GameMode;
  onSelectMode: (mode: GameMode) => void;
  className?: string;
}

export const MobileBottomNav = React.memo(function MobileBottomNav({
  mode,
  onSelectMode,
  className = "",
}: MobileBottomNavProps) {
  return (
    <nav
      className={`fixed bottom-0 inset-x-0 z-30 lg:hidden border-t pb-[env(safe-area-inset-bottom)] transition-opacity duration-200 ${className}`}
      style={{
        backgroundColor: "var(--sub-alt-color)",
        borderColor: "color-mix(in srgb, var(--sub-color) 18%, transparent)",
      }}
      aria-label="Mobile navigation"
    >
      <div className="grid grid-cols-4 max-w-md mx-auto">
        {MOBILE_NAV_ITEMS.map((item) => {
          const active = mode === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectMode(item.id)}
              className="min-h-[50px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors"
              style={{
                color: active ? "var(--main-color)" : "var(--sub-color)",
              }}
            >
              <span
                className="px-3 py-0.5 rounded-full transition-colors"
                style={{
                  backgroundColor: active
                    ? "color-mix(in srgb, var(--main-color) 16%, transparent)"
                    : "transparent",
                }}
              >
                {item.icon}
              </span>
              <span className="leading-tight">{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
});
