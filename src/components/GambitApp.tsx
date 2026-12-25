"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import dynamic from "next/dynamic";
import { Chess, type Move } from "chess.js";
import {
  Bot,
  Box,
  Crosshair,
  FlaskConical,
  Grid2x2,
  Play,
  Settings,
  Terminal,
  Users,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  computeCapturedState,
  type BotDifficulty,
  type CapturedState,
  type GameMode,
  type GameResultReason,
  type GameStatus,
  type MoveRecord,
  type PieceColor,
  type PieceType,
  type SessionScore,
  type Square,
  type TimeControlId,
} from "@/types/chess";
import {
  DEFAULT_KILL_LOADOUT,
  KILL_CATALOG,
  formatKillFeedText,
  type AudioIntensityMode,
  type CutsceneRequest,
  type HudCueEvent,
  type KillId,
  type KillLoadout,
} from "@/types/kill";
import type { PlayerRole, RoomState } from "@/types/room";
import {
  NEUTRAL_GLASS_THEME,
  applyThemeToDocument,
  getThemeByName,
  loadFavoriteThemes,
  loadSavedThemeName,
  saveThemeName,
  toggleFavoriteTheme,
  type ThemeDefinition,
} from "@/themes/themeEngine";
import {
  createRoom,
  getOrCreateClientId,
  getSavedPlayerName,
  joinRoom,
  normalizeCodeClient,
  savePlayerName,
  submitRoomAction,
  submitRoomMove,
  subscribeToRoom,
  type SyncTransportStatus,
} from "@/lib/roomClient";
import { useBotWorker } from "@/ai/useBotWorker";
import { soundEngine } from "@/audio/soundEngine";
import type { ChessSceneProps } from "@/engine/ChessScene";
import { KillFeedOverlay, type HudCueInstance } from "./KillFeedOverlay";
import { ThemeSwitcherModal } from "./ThemeSwitcherModal";
import { CommandPalette } from "./CommandPalette";
import { PromotionModal } from "./PromotionModal";
import { SettingsLoadoutModal } from "./SettingsLoadoutModal";
import { OnlineLobbyPanel } from "./OnlineLobbyPanel";
import { MatchSidebar } from "./MatchSidebar";
import { KillLabPanel } from "./KillLabPanel";
import { MatchResultModal } from "./MatchResultModal";
import {
  loadAutoFlipLocal,
  loadCameraMode,
  loadKillLoadout,
  loadQualityPreset,
  pickLocalKillId,
  saveAutoFlipLocal,
  saveCameraMode,
  saveKillLoadout,
  saveQualityPreset,
  type CameraMode,
  type QualityPreset,
} from "./uiHelpers";

const ChessScene = dynamic<ChessSceneProps>(
  () => import("@/engine/ChessScene").then((m) => m.ChessScene),
  {
    ssr: false,
    loading: () => (
      <div className="h-full w-full flex items-center justify-center">
        <span className="text-xs font-mono-num text-sub">Loading board...</span>
      </div>
    ),
  }
);

const INITIAL_FEN =
  "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

const EMPTY_SESSION: SessionScore = {
  slotA: 0,
  slotB: 0,
  draws: 0,
  gamesPlayed: 0,
};

interface OfflineGameState {
  fen: string;
  moves: MoveRecord[];
  captured: CapturedState;
  lastMove: { from: Square; to: Square } | null;
  status: GameStatus;
}

function createFreshOfflineGame(): OfflineGameState {
  return {
    fen: INITIAL_FEN,
    moves: [],
    captured: { w: [], b: [], materialDelta: 0 },
    lastMove: null,
    status: {
      phase: "playing",
      turn: "w",
      inCheck: false,
      winner: null,
      reason: null,
    },
  };
}

function findKingInCheckSquare(fen: string): Square | null {
  try {
    const chess = new Chess(fen);
    if (!chess.inCheck()) return null;
    const turn = chess.turn();
    const board = chess.board();
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const sq = board[r][c];
        if (sq && sq.type === "k" && sq.color === turn) {
          return sq.square as Square;
        }
      }
    }
  } catch {
    // ignore malformed fen
  }
  return null;
}

function deriveOfflineStatus(chess: Chess): GameStatus {
  const turn = chess.turn() as PieceColor;
  const inCheck = chess.inCheck();
  if (chess.isCheckmate()) {
    return {
      phase: "ended",
      turn,
      inCheck: true,
      winner: turn === "w" ? "b" : "w",
      reason: "checkmate",
    };
  }
  if (chess.isStalemate()) {
    return { phase: "ended", turn, inCheck: false, winner: "draw", reason: "stalemate" };
  }
  if (chess.isThreefoldRepetition()) {
    return { phase: "ended", turn, inCheck, winner: "draw", reason: "threefold" };
  }
  if (chess.isInsufficientMaterial()) {
    return { phase: "ended", turn, inCheck, winner: "draw", reason: "insufficient" };
  }
  if (chess.isDraw()) {
    return { phase: "ended", turn, inCheck, winner: "draw", reason: "fifty_move" };
  }
  return { phase: "playing", turn, inCheck, winner: null, reason: null };
}

function buildLabShowcaseFen(
  attacker: PieceType,
  victim: PieceType,
  killId: KillId
): { fen: string; fromSquare: Square; toSquare: Square; promotedTo?: PieceType } {
  const meta = KILL_CATALOG[killId];
  // Construct a clean uncluttered 8x8 FEN with minimal pieces for maximum clarity
  const grid: Array<Array<string | null>> = Array.from({ length: 8 }, () =>
    Array<string | null>(8).fill(null)
  );
  const place = (sq: Square, char: string) => {
    const file = sq.charCodeAt(0) - 97;
    const rank = 8 - parseInt(sq[1], 10);
    if (rank >= 0 && rank < 8 && file >= 0 && file < 8) {
      grid[rank][file] = char;
    }
  };
  const toFen = () => {
    const rows = grid.map((row) => {
      let s = "";
      let empty = 0;
      for (const cell of row) {
        if (!cell) {
          empty++;
        } else {
          if (empty > 0) {
            s += String(empty);
            empty = 0;
          }
          s += cell;
        }
      }
      if (empty > 0) s += String(empty);
      return s;
    });
    return `${rows.join("/")} w - - 0 1`;
  };

  if (meta.specialType === "promotion") {
    place("e8", "Q");
    place("a1", "K");
    place("h8", "k");
    return { fen: toFen(), fromSquare: "e7", toSquare: "e8", promotedTo: "q" };
  }

  if (meta.specialType === "en_passant") {
    place("e6", "P");
    place("a1", "K");
    place("h8", "k");
    return { fen: toFen(), fromSquare: "d5", toSquare: "e6" };
  }

  if (meta.specialType === "checkmate") {
    place("e5", attacker.toUpperCase());
    if (attacker !== "k") place("a1", "K");
    return { fen: toFen(), fromSquare: "c3", toSquare: "e5" };
  }

  // Standard capture showcase: attacker moves c3 -> e5 capturing victim
  place("e5", attacker.toUpperCase());
  if (attacker !== "k") place("a1", "K");
  if (victim !== "k") place("h8", "k");
  return { fen: toFen(), fromSquare: "c3", toSquare: "e5" };
}

const NAV_TABS: Array<{
  id: GameMode;
  label: string;
  icon: React.ReactNode;
}> = [
  { id: "play", label: "Play", icon: <Play className="w-3.5 h-3.5" /> },
  { id: "bot", label: "Bot", icon: <Bot className="w-3.5 h-3.5" /> },
  { id: "local", label: "Local", icon: <Users className="w-3.5 h-3.5" /> },
  { id: "lab", label: "Lab", icon: <FlaskConical className="w-3.5 h-3.5" /> },
];

interface GambitAppProps {
  initialRoomCode?: string;
}

export function GambitApp({ initialRoomCode }: GambitAppProps) {
  // ---- Mode & Theme ----
  const [mode, setMode] = useState<GameMode>("play");
  const [committedTheme, setCommittedTheme] =
    useState<ThemeDefinition>(NEUTRAL_GLASS_THEME);
  const [previewTheme, setPreviewTheme] = useState<ThemeDefinition | null>(null);
  const [favoriteThemes, setFavoriteThemes] = useState<Set<string>>(
    () => new Set()
  );

  // ---- Camera, Audio & Preferences ----
  const [cameraMode, setCameraMode] = useState<CameraMode>("3d");
  const [cameraResetNonce, setCameraResetNonce] = useState(0);
  const [quality, setQuality] = useState<QualityPreset>("auto");
  const [orientation, setOrientation] = useState<PieceColor>("w");
  const [autoFlipLocal, setAutoFlipLocal] = useState(false);
  const [loadout, setLoadout] = useState<KillLoadout>(() => ({
    ...DEFAULT_KILL_LOADOUT,
  }));
  const [volume, setVolume] = useState(0.75);
  const [muted, setMuted] = useState(false);
  const [audioIntensity, setAudioIntensity] =
    useState<AudioIntensityMode>("unhinged");

  // ---- Modals & Toast ----
  const [themeModalOpen, setThemeModalOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [resultModalOpen, setResultModalOpen] = useState(false);
  const [pendingPromotion, setPendingPromotion] = useState<{
    from: Square;
    to: Square;
    color: PieceColor;
  } | null>(null);
  const [toast, setToast] = useState<{ text: string; isError?: boolean } | null>(
    null
  );

  // ---- Selection & Cutscene ----
  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [activeCutscene, setActiveCutscene] = useState<CutsceneRequest | null>(
    null
  );
  const [skipCutsceneNonce, setSkipCutsceneNonce] = useState(0);
  const [hudCues, setHudCues] = useState<HudCueInstance[]>([]);
  const [stageShake, setStageShake] = useState<{
    nonce: number;
    intensity: number;
    durationMs: number;
  } | null>(null);
  const stageShakeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hudNonceRef = useRef(0);
  const playedCutsceneIdsRef = useRef<Set<string>>(new Set());
  const pendingResultOpenRef = useRef(false);

  // ---- Online Room State ----
  const [playerName, setPlayerName] = useState("");
  const [room, setRoom] = useState<RoomState | null>(null);
  const [myRole, setMyRole] = useState<PlayerRole>("spectator");
  const [roomBusy, setRoomBusy] = useState(false);
  const [roomError, setRoomError] = useState<string | null>(null);
  const [transportStatus, setTransportStatus] =
    useState<SyncTransportStatus>("connecting");
  const [copiedLink, setCopiedLink] = useState(false);
  const [clockNow, setClockNow] = useState<number>(() => Date.now());
  const prevOnlineMoveCountRef = useRef(0);
  const prevOnlinePhaseRef = useRef<RoomState["status"]["phase"] | null>(null);
  const clientIdRef = useRef<string>("ssr");

  // ---- Bot State ----
  const [botGame, setBotGame] = useState<OfflineGameState>(() =>
    createFreshOfflineGame()
  );
  const [botDifficulty, setBotDifficulty] = useState<BotDifficulty>("medium");
  const [playerColorBot, setPlayerColorBot] = useState<PieceColor>("w");
  const [botSession, setBotSession] = useState<SessionScore>(() => ({
    ...EMPTY_SESSION,
  }));
  const { requestMove: requestBotMove, thinking: botThinking } = useBotWorker();
  const botRequestSeqRef = useRef(0);

  // ---- Local Pass-and-Play State ----
  const [localGame, setLocalGame] = useState<OfflineGameState>(() =>
    createFreshOfflineGame()
  );
  const [localSession, setLocalSession] = useState<SessionScore>(() => ({
    ...EMPTY_SESSION,
  }));

  // ---- Lab State ----
  const [labFen, setLabFen] = useState<string>(INITIAL_FEN);
  const modeRef = useRef<GameMode>(mode);
  modeRef.current = mode;

  const activeTheme = previewTheme ?? committedTheme;

  const showToast = useCallback((text: string, isError = false) => {
    setToast({ text, isError });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 3000);
  }, []);

  // ---- Initial Client Hydration (SSR-safe) ----
  useEffect(() => {
    clientIdRef.current = getOrCreateClientId();
    soundEngine.attachUnlockListeners();

    const savedTheme = getThemeByName(loadSavedThemeName());
    setCommittedTheme(savedTheme);
    applyThemeToDocument(savedTheme);

    setFavoriteThemes(loadFavoriteThemes());
    setCameraMode(loadCameraMode());
    setQuality(loadQualityPreset());
    setAutoFlipLocal(loadAutoFlipLocal());
    setLoadout(loadKillLoadout());
    setVolume(soundEngine.getVolume());
    setMuted(soundEngine.isMuted());
    setAudioIntensity(soundEngine.getIntensity());
    setPlayerName(getSavedPlayerName());
  }, []);

  // ---- Theme Helpers ----
  const handlePreviewTheme = useCallback((t: ThemeDefinition) => {
    setPreviewTheme(t);
    applyThemeToDocument(t);
  }, []);

  const handleRevertThemePreview = useCallback(() => {
    setPreviewTheme(null);
    applyThemeToDocument(committedTheme);
  }, [committedTheme]);

  const handleSelectTheme = useCallback((t: ThemeDefinition) => {
    setCommittedTheme(t);
    setPreviewTheme(null);
    saveThemeName(t.name);
    applyThemeToDocument(t);
  }, []);

  const handleToggleFavoriteTheme = useCallback((name: string) => {
    const next = toggleFavoriteTheme(name);
    setFavoriteThemes(new Set(next));
  }, []);

  // ---- Preferences Helpers ----
  const handleToggleCameraMode = useCallback(() => {
    setCameraMode((prev) => {
      const next: CameraMode = prev === "3d" ? "2d" : "3d";
      saveCameraMode(next);
      soundEngine.playSfx("ui_tick", 0.6);
      return next;
    });
  }, []);

  const handleResetCamera = useCallback(() => {
    setCameraResetNonce((n) => n + 1);
    soundEngine.playSfx("ui_tick", 0.5);
  }, []);

  const handleFlipBoard = useCallback(() => {
    setOrientation((o) => (o === "w" ? "b" : "w"));
    soundEngine.playSfx("ui_tick", 0.5);
  }, []);

  const handleChangeQuality = useCallback((q: QualityPreset) => {
    setQuality(q);
    saveQualityPreset(q);
  }, []);

  const handleToggleAutoFlipLocal = useCallback(() => {
    setAutoFlipLocal((prev) => {
      const next = !prev;
      saveAutoFlipLocal(next);
      return next;
    });
  }, []);

  const handleChangeLoadout = useCallback((next: KillLoadout) => {
    setLoadout(next);
    saveKillLoadout(next);
  }, []);

  const handleResetLoadoutRandom = useCallback(() => {
    const next = { ...DEFAULT_KILL_LOADOUT };
    setLoadout(next);
    saveKillLoadout(next);
    showToast("Capture sequences reset to Random");
  }, [showToast]);

  const handleToggleMute = useCallback(() => {
    const nextMuted = soundEngine.toggleMute();
    setMuted(nextMuted);
    if (!nextMuted) soundEngine.playSfx("ui_tick", 0.6);
  }, []);

  const handleChangeVolume = useCallback((v: number) => {
    soundEngine.setVolume(v);
    setVolume(soundEngine.getVolume());
    setMuted(soundEngine.isMuted());
  }, []);

  const handleChangeAudioIntensity = useCallback(
    (next: AudioIntensityMode) => {
      soundEngine.setIntensity(next);
      setAudioIntensity(soundEngine.getIntensity());
      soundEngine.playSfx("ui_tick", 0.55);
    },
    []
  );

  const handleToggleAudioIntensity = useCallback(() => {
    const next = soundEngine.toggleIntensity();
    setAudioIntensity(next);
    soundEngine.playSfx("ui_tick", 0.55);
    showToast(`Audio Impact: ${next === "unhinged" ? "Unhinged" : "Balanced"}`);
  }, [showToast]);

  const handleChangePlayerName = useCallback((name: string) => {
    setPlayerName(name);
    savePlayerName(name);
  }, []);

  // ---- Audio & HUD callbacks passed to 3D ChessScene ----
  const handlePlaySfx = useCallback((cue: string, gain?: number) => {
    soundEngine.playSfx(cue, gain);
  }, []);

  const handleHudCue = useCallback((cue: HudCueEvent) => {
    hudNonceRef.current += 1;
    const nonce = hudNonceRef.current;
    if (cue.type === "screen_shake") {
      const intensity = Math.max(0.2, Math.min(1.4, cue.intensity ?? 0.85));
      const durationMs = Math.max(120, Math.min(900, cue.durationMs ?? 340));
      setStageShake({ nonce, intensity, durationMs });
      if (stageShakeTimerRef.current) {
        clearTimeout(stageShakeTimerRef.current);
      }
      stageShakeTimerRef.current = setTimeout(() => {
        stageShakeTimerRef.current = null;
        setStageShake((prev) => (prev?.nonce === nonce ? null : prev));
      }, durationMs + 30);
    }
    setHudCues((prev) => [...prev.slice(-31), { nonce, cue }]);
  }, []);

  // Clear queued HUD cues and stage shake cleanly whenever cutscene ends or resets
  useEffect(() => {
    if (!activeCutscene) {
      setHudCues([]);
      setStageShake(null);
      if (stageShakeTimerRef.current) {
        clearTimeout(stageShakeTimerRef.current);
        stageShakeTimerRef.current = null;
      }
    }
  }, [activeCutscene]);

  useEffect(() => {
    return () => {
      if (stageShakeTimerRef.current) {
        clearTimeout(stageShakeTimerRef.current);
      }
    };
  }, []);

  const handleSkipCutscene = useCallback(() => {
    if (!activeCutscene) return;
    setSkipCutsceneNonce((n) => n + 1);
  }, [activeCutscene]);

  // ---- Online Room Subscription & Sync ----
  const applyIncomingRoom = useCallback(
    (incoming: RoomState, incomingRole?: PlayerRole) => {
      const resolvedRole = incomingRole ?? myRole;
      if (incomingRole) setMyRole(incomingRole);

      setRoom(incoming);

      // Detect newly arrived cutscene (deduped by id; only play when viewing Play mode)
      const incomingCut = incoming.activeCutscene;
      if (modeRef.current === "play") {
        if (incomingCut && !playedCutsceneIdsRef.current.has(incomingCut.id)) {
          playedCutsceneIdsRef.current.add(incomingCut.id);
          setActiveCutscene(incomingCut);
        } else if (incoming.moves.length > prevOnlineMoveCountRef.current) {
          // Calm non-capture move sound
          soundEngine.playSfx("move_wood", 0.9);
          if (incoming.status.inCheck) {
            soundEngine.playSfx("check_alert", 0.8);
          }
        }
      }

      // Detect transition to ended
      if (
        incoming.status.phase === "ended" &&
        prevOnlinePhaseRef.current !== "ended"
      ) {
        if (incomingCut) {
          pendingResultOpenRef.current = true;
        } else {
          setResultModalOpen(true);
          if (incoming.status.winner === resolvedRole) {
            soundEngine.playSfx("victory_chord", 0.85);
          } else if (
            incoming.status.winner !== "draw" &&
            (resolvedRole === "w" || resolvedRole === "b")
          ) {
            soundEngine.playSfx("defeat_chord", 0.8);
          }
        }
      }

      // Reset result modal when rematch starts
      if (
        incoming.status.phase === "playing" &&
        prevOnlinePhaseRef.current === "ended"
      ) {
        setResultModalOpen(false);
        setSelectedSquare(null);
        if (resolvedRole === "w" || resolvedRole === "b") {
          setOrientation(resolvedRole);
        }
      }

      prevOnlineMoveCountRef.current = incoming.moves.length;
      prevOnlinePhaseRef.current = incoming.status.phase;
    },
    [myRole]
  );

  // Auto-join initialRoomCode from /r/[code]
  useEffect(() => {
    if (!initialRoomCode) return;
    const clean = normalizeCodeClient(initialRoomCode);
    if (clean.length < 4) return;
    let active = true;

    setMode("play");
    setRoomBusy(true);
    setRoomError(null);

    const cid = getOrCreateClientId();
    const savedName = getSavedPlayerName();

    joinRoom(clean, { clientId: cid, playerName: savedName || undefined })
      .then((res) => {
        if (!active) return;
        prevOnlineMoveCountRef.current = res.room.moves.length;
        prevOnlinePhaseRef.current = res.room.status.phase;
        setRoom(res.room);
        setMyRole(res.role);
        setOrientation(res.role === "b" ? "b" : "w");
      })
      .catch((err: unknown) => {
        if (!active) return;
        setRoomError(err instanceof Error ? err.message : "Could not join room");
      })
      .finally(() => {
        if (active) setRoomBusy(false);
      });

    return () => {
      active = false;
    };
  }, [initialRoomCode]);

  // Subscribe to SSE/polling whenever room code is active
  const activeRoomCode = room?.code ?? null;
  useEffect(() => {
    if (!activeRoomCode) return;
    const cid = getOrCreateClientId();
    const unsubscribe = subscribeToRoom(
      activeRoomCode,
      cid,
      (updatedRoom, updatedRole) => {
        applyIncomingRoom(updatedRoom, updatedRole);
      },
      (st) => setTransportStatus(st)
    );
    return unsubscribe;
  }, [activeRoomCode, applyIncomingRoom]);

  // Live clock display ticker for active timed online matches
  const onlineClockTicking = Boolean(
    mode === "play" &&
      room &&
      room.status.phase === "playing" &&
      room.clocks.initialMs !== null
  );
  useEffect(() => {
    if (!onlineClockTicking) return;
    setClockNow(Date.now());
    const id = window.setInterval(() => setClockNow(Date.now()), 120);
    return () => window.clearInterval(id);
  }, [onlineClockTicking]);

  // ---- Online Room Actions ----
  const handleCreateRoom = useCallback(
    async (
      timeControl: TimeControlId,
      colorPreference: PieceColor | "random"
    ) => {
      setRoomBusy(true);
      setRoomError(null);
      try {
        const res = await createRoom({
          timeControl,
          colorPreference,
          playerName: playerName.trim() || undefined,
          clientId: getOrCreateClientId(),
        });
        prevOnlineMoveCountRef.current = 0;
        prevOnlinePhaseRef.current = res.room.status.phase;
        setRoom(res.room);
        setMyRole(res.role);
        setOrientation(res.role === "b" ? "b" : "w");
        setSelectedSquare(null);
        setMode("play");
        if (typeof window !== "undefined") {
          window.history.replaceState(
            null,
            "",
            `/r/${normalizeCodeClient(res.room.code)}`
          );
        }
      } catch (err: unknown) {
        setRoomError(
          err instanceof Error ? err.message : "Failed to create room"
        );
      } finally {
        setRoomBusy(false);
      }
    },
    [playerName]
  );

  const handleJoinRoom = useCallback(
    async (codeInput: string) => {
      const clean = normalizeCodeClient(codeInput);
      if (clean.length < 6) {
        setRoomError("Enter a valid 6-character room code");
        return;
      }
      setRoomBusy(true);
      setRoomError(null);
      try {
        const res = await joinRoom(clean, {
          clientId: getOrCreateClientId(),
          playerName: playerName.trim() || undefined,
        });
        prevOnlineMoveCountRef.current = res.room.moves.length;
        prevOnlinePhaseRef.current = res.room.status.phase;
        setRoom(res.room);
        setMyRole(res.role);
        setOrientation(res.role === "b" ? "b" : "w");
        setSelectedSquare(null);
        setMode("play");
        if (typeof window !== "undefined") {
          window.history.replaceState(null, "", `/r/${clean}`);
        }
      } catch (err: unknown) {
        setRoomError(err instanceof Error ? err.message : "Room not found");
      } finally {
        setRoomBusy(false);
      }
    },
    [playerName]
  );

  const handleLeaveRoom = useCallback(() => {
    setRoom(null);
    setMyRole("spectator");
    setRoomError(null);
    setSelectedSquare(null);
    setActiveCutscene(null);
    setResultModalOpen(false);
    if (typeof window !== "undefined" && window.location.pathname.startsWith("/r/")) {
      window.history.replaceState(null, "", "/");
    }
  }, []);

  const handleCopyRoomLink = useCallback(() => {
    if (!room) return;
    const clean = normalizeCodeClient(room.code);
    const url =
      typeof window !== "undefined"
        ? `${window.location.origin}/r/${clean}`
        : `/r/${clean}`;
    void navigator.clipboard?.writeText(url).then(() => {
      setCopiedLink(true);
      showToast("Invite link copied");
      window.setTimeout(() => setCopiedLink(false), 1800);
    });
  }, [room, showToast]);

  const handleRenameOnline = useCallback(
    async (newName: string) => {
      handleChangePlayerName(newName);
      if (!room) return;
      try {
        const res = await submitRoomAction(room.code, "rename", {
          playerName: newName,
          clientId: getOrCreateClientId(),
        });
        setRoom(res.room);
      } catch {
        // ignore transient error
      }
    },
    [room, handleChangePlayerName]
  );

  // ---- Offline Move Engine (Bot & Local) ----
  const applyOfflineMove = useCallback(
    (
      targetMode: "bot" | "local",
      from: Square,
      to: Square,
      promotion?: PieceType
    ): boolean => {
      const current = targetMode === "bot" ? botGame : localGame;
      const chess = new Chess(current.fen);
      let played: Move | null = null;
      try {
        played = chess.move({ from, to, promotion });
      } catch {
        return false;
      }
      if (!played) return false;

      const isEnPassant = played.flags.includes("e");
      const isPromotion = Boolean(played.promotion);
      const isCapture = Boolean(played.captured);
      const isCheckmate = chess.isCheckmate();
      const attackerPiece = played.piece as PieceType;

      let cutscene: CutsceneRequest | null = null;
      if (isCapture || isPromotion || isCheckmate) {
        const killId = pickLocalKillId(attackerPiece, loadout, {
          isCheckmate,
          isEnPassant,
          isPromotion: isPromotion && !isCapture,
        });
        const meta = KILL_CATALOG[killId];
        const actualVictim: PieceType = isCheckmate
          ? "k"
          : isCapture
          ? (played.captured as PieceType)
          : attackerPiece;

        cutscene = {
          id: `local_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          killId,
          attacker: attackerPiece,
          victim: actualVictim,
          fromSquare: from,
          toSquare: to,
          attackerColor: played.color as PieceColor,
          victimColor: played.color === "w" ? "b" : "w",
          promotedTo: played.promotion as PieceType | undefined,
          specialType: meta.specialType,
          feedText: formatKillFeedText(attackerPiece, actualVictim, killId),
        };
      }

      const record: MoveRecord = {
        ply: current.moves.length + 1,
        san: played.san,
        uci: `${from}${to}${played.promotion ?? ""}`,
        from,
        to,
        color: played.color as PieceColor,
        piece: attackerPiece,
        captured: played.captured as PieceType | undefined,
        promotion: played.promotion as PieceType | undefined,
        isEnPassant,
        isCastling: played.flags.includes("k") || played.flags.includes("q"),
        isCheck: chess.inCheck(),
        isCheckmate,
        fenAfter: chess.fen(),
        killId: cutscene?.killId,
        timestamp: Date.now(),
      };

      const nextMoves = [...current.moves, record];
      const nextStatus = deriveOfflineStatus(chess);
      const nextState: OfflineGameState = {
        fen: chess.fen(),
        moves: nextMoves,
        captured: computeCapturedState(nextMoves),
        lastMove: { from, to },
        status: nextStatus,
      };

      if (targetMode === "bot") {
        setBotGame(nextState);
        if (nextStatus.phase === "ended") {
          setBotSession((prev) => ({
            slotA:
              nextStatus.winner === playerColorBot ? prev.slotA + 1 : prev.slotA,
            slotB:
              nextStatus.winner !== "draw" &&
              nextStatus.winner !== null &&
              nextStatus.winner !== playerColorBot
                ? prev.slotB + 1
                : prev.slotB,
            draws: nextStatus.winner === "draw" ? prev.draws + 1 : prev.draws,
            gamesPlayed: prev.gamesPlayed + 1,
          }));
        }
      } else {
        setLocalGame(nextState);
        if (nextStatus.phase === "ended") {
          setLocalSession((prev) => ({
            slotA: nextStatus.winner === "w" ? prev.slotA + 1 : prev.slotA,
            slotB: nextStatus.winner === "b" ? prev.slotB + 1 : prev.slotB,
            draws: nextStatus.winner === "draw" ? prev.draws + 1 : prev.draws,
            gamesPlayed: prev.gamesPlayed + 1,
          }));
        }
      }

      if (cutscene) {
        setActiveCutscene(cutscene);
        if (nextStatus.phase === "ended") {
          pendingResultOpenRef.current = true;
        }
      } else {
        soundEngine.playSfx("move_wood", 0.9);
        if (nextStatus.inCheck) {
          soundEngine.playSfx("check_alert", 0.8);
        }
        if (nextStatus.phase === "ended") {
          setResultModalOpen(true);
          if (targetMode === "bot") {
            soundEngine.playSfx(
              nextStatus.winner === playerColorBot
                ? "victory_chord"
                : "defeat_chord",
              0.85
            );
          } else {
            soundEngine.playSfx("victory_chord", 0.8);
          }
        } else if (targetMode === "local" && autoFlipLocal) {
          setOrientation(nextStatus.turn);
        }
      }

      return true;
    },
    [botGame, localGame, loadout, playerColorBot, autoFlipLocal]
  );

  // ---- Cutscene Completion Handler ----
  const handleCutsceneComplete = useCallback(
    (cutsceneId: string) => {
      playedCutsceneIdsRef.current.add(cutsceneId);
      setActiveCutscene((prev) => (prev?.id === cutsceneId ? null : prev));

      if (mode === "play" && room && (myRole === "w" || myRole === "b")) {
        void submitRoomAction(room.code, "cutscene_done", {
          cutsceneId,
          clientId: getOrCreateClientId(),
        }).catch(() => {});
      }

      if (mode === "local" && autoFlipLocal && localGame.status.phase === "playing") {
        setOrientation(localGame.status.turn);
      }

      if (pendingResultOpenRef.current) {
        pendingResultOpenRef.current = false;
        setResultModalOpen(true);
        soundEngine.playSfx("victory_chord", 0.85);
      }
    },
    [mode, room, myRole, autoFlipLocal, localGame.status.phase, localGame.status.turn]
  );

  // ---- Bot Turn Trigger (runs off-thread in Web Worker!) ----
  useEffect(() => {
    if (mode !== "bot") return;
    if (botGame.status.phase !== "playing") return;
    if (activeCutscene) return;
    const botColor: PieceColor = playerColorBot === "w" ? "b" : "w";
    if (botGame.status.turn !== botColor) return;

    const seq = ++botRequestSeqRef.current;
    const timer = window.setTimeout(() => {
      void requestBotMove(botGame.fen, botDifficulty)
        .then((res) => {
          if (seq !== botRequestSeqRef.current || !res) return;
          applyOfflineMove("bot", res.from, res.to, res.promotion);
        })
        .catch(() => {
          // ignore cancelled worker request
        });
    }, 220);

    return () => {
      window.clearTimeout(timer);
    };
  }, [
    mode,
    botGame.fen,
    botGame.status.phase,
    botGame.status.turn,
    activeCutscene,
    playerColorBot,
    botDifficulty,
    requestBotMove,
    applyOfflineMove,
  ]);

  // ---- Derived Active Board State ----
  const activeFen = useMemo(() => {
    if (mode === "play") return room?.fen ?? INITIAL_FEN;
    if (mode === "bot") return botGame.fen;
    if (mode === "local") return localGame.fen;
    return labFen;
  }, [mode, room?.fen, botGame.fen, localGame.fen, labFen]);

  const activeLastMove = useMemo(() => {
    if (mode === "play") return room?.lastMove ?? null;
    if (mode === "bot") return botGame.lastMove;
    if (mode === "local") return localGame.lastMove;
    return null;
  }, [mode, room?.lastMove, botGame.lastMove, localGame.lastMove]);

  const activeCheckSquare = useMemo(
    () => (mode === "lab" ? null : findKingInCheckSquare(activeFen)),
    [mode, activeFen]
  );

  const canInteractBoard = useMemo(() => {
    if (activeCutscene) return false;
    if (mode === "lab") return false;
    if (mode === "play") {
      if (!room || room.status.phase !== "playing") return false;
      return myRole === room.status.turn;
    }
    if (mode === "bot") {
      return (
        botGame.status.phase === "playing" &&
        botGame.status.turn === playerColorBot &&
        !botThinking
      );
    }
    return localGame.status.phase === "playing";
  }, [
    activeCutscene,
    mode,
    room,
    myRole,
    botGame.status.phase,
    botGame.status.turn,
    playerColorBot,
    botThinking,
    localGame.status.phase,
  ]);

  // Legal targets for the selected square
  const legalTargets = useMemo<Square[]>(() => {
    if (!selectedSquare || !canInteractBoard) return [];
    try {
      const chess = new Chess(activeFen);
      const moves = chess.moves({ square: selectedSquare, verbose: true });
      return moves.map((m) => m.to as Square);
    } catch {
      return [];
    }
  }, [selectedSquare, canInteractBoard, activeFen]);

  // ---- Submit Move (Online / Bot / Local) ----
  const executeMove = useCallback(
    async (from: Square, to: Square, promotion?: PieceType) => {
      setSelectedSquare(null);
      if (mode === "play") {
        if (!room) return;
        try {
          const chess = new Chess(room.fen);
          const piece = chess.get(from);
          const preferredKillId = piece
            ? loadout[piece.type as PieceType]
            : "random";
          const res = await submitRoomMove(room.code, {
            from,
            to,
            promotion,
            preferredKillId,
            clientId: getOrCreateClientId(),
          });
          applyIncomingRoom(res.room);
        } catch (err: unknown) {
          showToast(
            err instanceof Error ? err.message : "Illegal move",
            true
          );
        }
        return;
      }

      if (mode === "bot" || mode === "local") {
        applyOfflineMove(mode, from, to, promotion);
      }
    },
    [mode, room, loadout, applyIncomingRoom, applyOfflineMove, showToast]
  );

  const handleSquareClick = useCallback(
    (square: Square) => {
      if (!canInteractBoard) return;
      soundEngine.unlock();

      let chess: Chess;
      try {
        chess = new Chess(activeFen);
      } catch {
        return;
      }

      const turn = chess.turn() as PieceColor;

      if (selectedSquare) {
        if (selectedSquare === square) {
          setSelectedSquare(null);
          return;
        }

        const legal = chess.moves({ square: selectedSquare, verbose: true });
        const matching = legal.filter((m) => m.to === square);
        if (matching.length > 0) {
          const needsPromo = matching.some((m) => Boolean(m.promotion));
          if (needsPromo) {
            setPendingPromotion({ from: selectedSquare, to: square, color: turn });
          } else {
            void executeMove(selectedSquare, square);
          }
          return;
        }
      }

      // Otherwise select own piece on that square
      const piece = chess.get(square);
      if (piece && piece.color === turn) {
        setSelectedSquare(square);
        soundEngine.playSfx("ui_tick", 0.35);
      } else {
        setSelectedSquare(null);
      }
    },
    [canInteractBoard, activeFen, selectedSquare, executeMove]
  );

  // ---- Mode & Match Actions ----
  const handleSelectMode = useCallback((nextMode: GameMode) => {
    setMode(nextMode);
    setSelectedSquare(null);
    setResultModalOpen(false);
    setActiveCutscene(null);
    soundEngine.playSfx("ui_tick", 0.45);
  }, []);

  const handleStartNewBotGame = useCallback(
    (nextDiff?: BotDifficulty, nextColor?: PieceColor) => {
      botRequestSeqRef.current += 1;
      const diff = nextDiff ?? botDifficulty;
      const col = nextColor ?? playerColorBot;
      setBotDifficulty(diff);
      setPlayerColorBot(col);
      setBotGame(createFreshOfflineGame());
      setOrientation(col);
      setSelectedSquare(null);
      setActiveCutscene(null);
      setResultModalOpen(false);
      setMode("bot");
    },
    [botDifficulty, playerColorBot]
  );

  const handleStartNewLocalGame = useCallback(() => {
    setLocalGame(createFreshOfflineGame());
    setOrientation("w");
    setSelectedSquare(null);
    setActiveCutscene(null);
    setResultModalOpen(false);
  }, []);

  const handleResign = useCallback(async () => {
    if (mode === "play" && room) {
      try {
        const res = await submitRoomAction(room.code, "resign", {
          clientId: getOrCreateClientId(),
        });
        applyIncomingRoom(res.room);
      } catch (err: unknown) {
        showToast(err instanceof Error ? err.message : "Could not resign", true);
      }
      return;
    }

    if (mode === "bot" && botGame.status.phase === "playing") {
      const winner: PieceColor = playerColorBot === "w" ? "b" : "w";
      setBotGame((prev) => ({
        ...prev,
        status: {
          ...prev.status,
          phase: "ended",
          winner,
          reason: "resignation" as GameResultReason,
        },
      }));
      setBotSession((prev) => ({
        ...prev,
        slotB: prev.slotB + 1,
        gamesPlayed: prev.gamesPlayed + 1,
      }));
      setResultModalOpen(true);
      soundEngine.playSfx("defeat_chord", 0.8);
      return;
    }

    if (mode === "local" && localGame.status.phase === "playing") {
      const winner: PieceColor = localGame.status.turn === "w" ? "b" : "w";
      setLocalGame((prev) => ({
        ...prev,
        status: {
          ...prev.status,
          phase: "ended",
          winner,
          reason: "resignation" as GameResultReason,
        },
      }));
      setLocalSession((prev) => ({
        ...prev,
        slotA: winner === "w" ? prev.slotA + 1 : prev.slotA,
        slotB: winner === "b" ? prev.slotB + 1 : prev.slotB,
        gamesPlayed: prev.gamesPlayed + 1,
      }));
      setResultModalOpen(true);
      soundEngine.playSfx("victory_chord", 0.75);
    }
  }, [
    mode,
    room,
    botGame.status.phase,
    playerColorBot,
    localGame.status.phase,
    localGame.status.turn,
    applyIncomingRoom,
    showToast,
  ]);

  const handleOfferDraw = useCallback(async () => {
    if (mode !== "play" || !room) return;
    try {
      const res = await submitRoomAction(room.code, "offer_draw", {
        clientId: getOrCreateClientId(),
      });
      applyIncomingRoom(res.room);
      showToast("Draw offer sent");
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : "Failed to offer draw", true);
    }
  }, [mode, room, applyIncomingRoom, showToast]);

  const handleAcceptDraw = useCallback(async () => {
    if (mode !== "play" || !room) return;
    try {
      const res = await submitRoomAction(room.code, "accept_draw", {
        clientId: getOrCreateClientId(),
      });
      applyIncomingRoom(res.room);
    } catch {
      // ignore
    }
  }, [mode, room, applyIncomingRoom]);

  const handleDeclineDraw = useCallback(async () => {
    if (mode !== "play" || !room) return;
    try {
      const res = await submitRoomAction(room.code, "decline_draw", {
        clientId: getOrCreateClientId(),
      });
      applyIncomingRoom(res.room);
    } catch {
      // ignore
    }
  }, [mode, room, applyIncomingRoom]);

  const handleRematch = useCallback(async () => {
    if (mode === "play" && room) {
      try {
        const res = await submitRoomAction(room.code, "rematch", {
          clientId: getOrCreateClientId(),
        });
        applyIncomingRoom(res.room);
      } catch (err: unknown) {
        showToast(err instanceof Error ? err.message : "Rematch failed", true);
      }
      return;
    }
    if (mode === "bot") {
      const nextColor: PieceColor =
        botGame.status.phase === "ended"
          ? playerColorBot === "w"
            ? "b"
            : "w"
          : playerColorBot;
      handleStartNewBotGame(botDifficulty, nextColor);
      return;
    }
    if (mode === "local") {
      handleStartNewLocalGame();
    }
  }, [
    mode,
    room,
    botGame.status.phase,
    playerColorBot,
    botDifficulty,
    applyIncomingRoom,
    handleStartNewBotGame,
    handleStartNewLocalGame,
    showToast,
  ]);

  // ---- Lab Trigger ----
  const handleTriggerLab = useCallback(
    (attacker: PieceType, victim: PieceType, killId: KillId) => {
      soundEngine.unlock();
      const showcase = buildLabShowcaseFen(attacker, victim, killId);
      const meta = KILL_CATALOG[killId];
      setMode("lab");
      setLabFen(showcase.fen);
      setOrientation("w");
      setSelectedSquare(null);
      setResultModalOpen(false);
      setActiveCutscene({
        id: `lab_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        killId,
        attacker,
        victim,
        fromSquare: showcase.fromSquare,
        toSquare: showcase.toSquare,
        attackerColor: "w",
        victimColor: "b",
        promotedTo: showcase.promotedTo,
        specialType: meta.specialType,
        feedText: formatKillFeedText(attacker, victim, killId),
      });
    },
    []
  );

  const handlePaletteTriggerLab = useCallback(
    (killId: KillId) => {
      const meta = KILL_CATALOG[killId];
      const attacker: PieceType =
        meta.piece !== "special"
          ? meta.piece
          : meta.specialType === "checkmate"
          ? "q"
          : "p";
      const victim: PieceType =
        meta.specialType === "checkmate"
          ? "k"
          : meta.specialType === "en_passant"
          ? "p"
          : "n";
      handleTriggerLab(attacker, victim, killId);
    },
    [handleTriggerLab]
  );

  // ---- Global Keyboard Shortcuts (Esc / Ctrl+K / Cmd+K / Space skip) ----
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setThemeModalOpen(false);
        setSettingsOpen(false);
        setCmdOpen((prev) => !prev);
        return;
      }

      if (e.key === "Escape") {
        if (
          pendingPromotion ||
          themeModalOpen ||
          settingsOpen ||
          resultModalOpen ||
          cmdOpen
        ) {
          // Each open modal handles closing itself cleanly
          return;
        }
        e.preventDefault();
        if (inInput && target) {
          target.blur();
        }
        setCmdOpen(true);
        return;
      }

      if (
        e.key === " " &&
        !inInput &&
        activeCutscene &&
        !cmdOpen &&
        !themeModalOpen &&
        !settingsOpen
      ) {
        e.preventDefault();
        setSkipCutsceneNonce((n) => n + 1);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    pendingPromotion,
    themeModalOpen,
    settingsOpen,
    resultModalOpen,
    cmdOpen,
    activeCutscene,
  ]);

  // ---- Compute Live Clocks & Sidebar Display Props ----
  const onlineClockDisplay = useMemo(() => {
    if (!room || room.clocks.initialMs === null) {
      return { w: null, b: null, paused: false };
    }
    const c = room.clocks;
    const isPaused =
      Boolean(activeCutscene) ||
      (c.clockPausedUntil !== null && clockNow < c.clockPausedUntil);

    let w = c.w;
    let b = c.b;
    if (c.running && c.activeColor && !isPaused) {
      const effectiveStart =
        c.clockPausedUntil !== null
          ? Math.max(c.lastTickAt, c.clockPausedUntil)
          : c.lastTickAt;
      const elapsed = Math.max(0, clockNow - effectiveStart);
      if (c.activeColor === "w" && w !== null) w = Math.max(0, w - elapsed);
      if (c.activeColor === "b" && b !== null) b = Math.max(0, b - elapsed);
    }
    return { w, b, paused: isPaused && c.running };
  }, [room, clockNow, activeCutscene]);

  // Compute Player Plates + Session Score labels for current mode
  const matchView = useMemo(() => {
    if (mode === "play" && room) {
      const whitePlayer = room.players.w;
      const blackPlayer = room.players.b;
      const whiteName = whitePlayer?.name ?? "Waiting...";
      const blackName = blackPlayer?.name ?? "Waiting...";

      const plateFor = (color: PieceColor) => ({
        name: color === "w" ? whiteName : blackName,
        color,
        clockMs: color === "w" ? onlineClockDisplay.w : onlineClockDisplay.b,
        activeTurn:
          room.status.phase === "playing" && room.status.turn === color,
        connected: color === "w" ? whitePlayer?.connected : blackPlayer?.connected,
        isMe: myRole === color,
      });

      const topColor: PieceColor = orientation === "w" ? "b" : "w";
      const bottomColor: PieceColor = orientation;

      const slotAPlayer =
        whitePlayer?.slot === "slotA"
          ? whitePlayer
          : blackPlayer?.slot === "slotA"
          ? blackPlayer
          : null;
      const slotBPlayer =
        whitePlayer?.slot === "slotB"
          ? whitePlayer
          : blackPlayer?.slot === "slotB"
          ? blackPlayer
          : null;

      const meSlot =
        myRole === "w"
          ? whitePlayer?.slot
          : myRole === "b"
          ? blackPlayer?.slot
          : null;

      let leftLabel = slotAPlayer?.name ?? "Host";
      let rightLabel = slotBPlayer?.name ?? "Friend";
      let leftVal = room.sessionScore.slotA;
      let rightVal = room.sessionScore.slotB;

      if (meSlot === "slotB") {
        leftLabel = slotBPlayer?.name ?? "You";
        rightLabel = slotAPlayer?.name ?? "Friend";
        leftVal = room.sessionScore.slotB;
        rightVal = room.sessionScore.slotA;
      }

      return {
        status: room.status,
        moves: room.moves,
        captured: room.captured,
        topPlayer: plateFor(topColor),
        bottomPlayer: plateFor(bottomColor),
        clocksPaused: onlineClockDisplay.paused,
        sessionScore: room.sessionScore,
        scoreLeftLabel: leftLabel,
        scoreRightLabel: rightLabel,
        scoreLeftVal: leftVal,
        scoreRightVal: rightVal,
      };
    }

    if (mode === "bot") {
      const botColor: PieceColor = playerColorBot === "w" ? "b" : "w";
      const botLabel = `Engine (${botDifficulty[0].toUpperCase()}${botDifficulty.slice(1)})`;
      const plateFor = (color: PieceColor) => ({
        name: color === playerColorBot ? "You" : botLabel,
        color,
        clockMs: null,
        activeTurn:
          botGame.status.phase === "playing" && botGame.status.turn === color,
      });
      const topColor: PieceColor = orientation === "w" ? "b" : "w";
      const bottomColor: PieceColor = orientation;

      return {
        status: botGame.status,
        moves: botGame.moves,
        captured: botGame.captured,
        topPlayer: plateFor(topColor),
        bottomPlayer: plateFor(bottomColor),
        clocksPaused: false,
        sessionScore: botSession,
        scoreLeftLabel: "You",
        scoreRightLabel: "Engine",
        scoreLeftVal: botSession.slotA,
        scoreRightVal: botSession.slotB,
      };
    }

    // Local mode
    const plateFor = (color: PieceColor) => ({
      name: color === "w" ? "White" : "Black",
      color,
      clockMs: null,
      activeTurn:
        localGame.status.phase === "playing" && localGame.status.turn === color,
    });
    const topColor: PieceColor = orientation === "w" ? "b" : "w";
    const bottomColor: PieceColor = orientation;

    return {
      status: localGame.status,
      moves: localGame.moves,
      captured: localGame.captured,
      topPlayer: plateFor(topColor),
      bottomPlayer: plateFor(bottomColor),
      clocksPaused: false,
      sessionScore: localSession,
      scoreLeftLabel: "White",
      scoreRightLabel: "Black",
      scoreLeftVal: localSession.slotA,
      scoreRightVal: localSession.slotB,
    };
  }, [
    mode,
    room,
    myRole,
    orientation,
    onlineClockDisplay,
    playerColorBot,
    botDifficulty,
    botGame,
    botSession,
    localGame,
    localSession,
  ]);

  // Subtle bottom-left status caption on the 3D stage
  const boardStatusText = useMemo(() => {
    if (mode === "lab") return "Sequence Lab";
    if (mode === "play") {
      if (!room) return "Minimal 3D Chess";
      if (room.status.phase === "waiting") {
        return `Room ${room.code} · Waiting for opponent`;
      }
      if (myRole === "spectator") {
        return `Spectating · ${
          room.status.turn === "w" ? "White" : "Black"
        } to move`;
      }
      if (room.status.phase === "ended") {
        return room.status.winner === "draw"
          ? "Match drawn"
          : `${room.status.winner === "w" ? "White" : "Black"} wins`;
      }
      const turnText = room.status.turn === myRole ? "Your turn" : "Opponent's turn";
      return room.status.inCheck ? `${turnText} · Check` : turnText;
    }

    const st = mode === "bot" ? botGame.status : localGame.status;
    if (st.phase === "ended") {
      return st.winner === "draw"
        ? "Match drawn"
        : `${st.winner === "w" ? "White" : "Black"} wins`;
    }
    const side = st.turn === "w" ? "White" : "Black";
    return st.inCheck ? `${side} to move · Check` : `${side} to move`;
  }, [mode, room, myRole, botGame.status, localGame.status]);

  const showOnlineLobby =
    mode === "play" && (!room || room.status.phase === "waiting");

  return (
    <div className="min-h-screen relative overflow-x-hidden">
      <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-6 space-y-5">
        {/* Single-Row Spacious Top Bar (mtdb glass aesthetic) */}
        <header className="flex flex-wrap items-center justify-between gap-3">
          {/* Left: Minimal square badge + lowercase monospace wordmark */}
          <button
            type="button"
            onClick={() => handleSelectMode("play")}
            className="flex items-center gap-3 text-left group transition-transform active:scale-95"
            title="gambit"
          >
            <div
              className="w-9 h-9 rounded-2xl flex items-center justify-center bg-main transition-transform group-hover:scale-105 shrink-0"
              aria-hidden
            >
              <svg viewBox="0 0 64 64" className="w-5 h-5" fill="currentColor">
                <path d="M21 48h22v-4H21v4zm3-7h16c-.4-6.2-2.6-10.4-6-13.2 2.4-.9 4.5-2.6 5.6-4.8.7-1.4.4-3-.8-3.9l-4.5-3.3-2.5-3.8c-.4-.6-1.3-.6-1.7 0l-1.8 2.9c-4.7 1.7-7.8 5.9-8.3 11.1l4.8 1.2c.6-2.4 2.1-4.2 4.3-5.1-1.9 3.6-4.7 6.8-5.1 15.9z" />
              </svg>
            </div>
            <span className="text-base font-bold font-mono-num tracking-tight group-hover:text-main transition-colors">
              gambit
            </span>
          </button>

          {/* Center: Frosted glass pill nav */}
          <nav
            className="flex items-center gap-1 p-1.5 rounded-full overflow-x-auto max-w-full surface-card"
            aria-label="Primary navigation"
          >
            {NAV_TABS.map((tab) => {
              const isActive = mode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleSelectMode(tab.id)}
                  className="pill-btn inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-1.5 text-xs font-medium whitespace-nowrap"
                  style={{
                    backgroundColor: isActive ? "var(--main-color)" : "transparent",
                    color: isActive ? "var(--bg-color)" : "var(--sub-color)",
                  }}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Right: Compact glass utility pills */}
          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
            <button
              type="button"
              onClick={handleToggleMute}
              className="pill-btn p-2 text-sub surface-card hover:text-[color:var(--text-color)] hover:border-[color:var(--main-color)]"
              title={muted ? "Unmute sound" : "Mute sound"}
              aria-label={muted ? "Unmute sound" : "Mute sound"}
            >
              {muted ? (
                <VolumeX className="w-4 h-4 text-err" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
            </button>

            <button
              type="button"
              onClick={handleToggleCameraMode}
              className="pill-btn inline-flex items-center gap-1.5 px-3 py-2 text-xs font-mono-num text-sub surface-card hover:text-[color:var(--text-color)] hover:border-[color:var(--main-color)]"
              title="Toggle 2D Top-Down / 3D Perspective Camera"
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
              onClick={handleResetCamera}
              className="pill-btn p-2 text-sub surface-card hover:text-[color:var(--text-color)] hover:border-[color:var(--main-color)]"
              title="Reset camera angle"
              aria-label="Reset camera angle"
            >
              <Crosshair className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              className="pill-btn inline-flex items-center gap-1.5 px-3 py-2 text-xs font-mono-num text-sub surface-card hover:text-[color:var(--text-color)] hover:border-[color:var(--main-color)]"
              title="Command Palette (Esc or Ctrl+K)"
            >
              <Terminal className="w-3.5 h-3.5" />
              <span>esc</span>
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="pill-btn p-2 text-sub surface-card hover:text-[color:var(--text-color)] hover:border-[color:var(--main-color)]"
              title="Preferences & Loadout"
              aria-label="Preferences and Loadout"
            >
              <Settings className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setThemeModalOpen(true)}
              className="pill-btn inline-flex items-center gap-2 px-3 py-1.5 text-xs font-mono-num surface-card hover:border-[color:var(--main-color)]"
              title="Switch Theme (188 themes)"
            >
              <span className="truncate max-w-[96px] sm:max-w-[120px]">
                {activeTheme.label}
              </span>
              <span className="inline-flex items-center gap-0.5">
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: activeTheme.mainColor }}
                />
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: activeTheme.subColor }}
                />
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: activeTheme.textColor }}
                />
              </span>
            </button>
          </div>
        </header>

        {/* Main Responsive Board + Sidebar Layout */}
        <main className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_356px] gap-5 items-start pb-10">
          {/* 3D Chessboard Stage */}
          <section
            className={`relative surface-card rounded-3xl overflow-hidden aspect-square sm:aspect-[4/3] lg:aspect-auto lg:h-[min(76vh,680px)] min-h-[380px]${
              activeCutscene && stageShake
                ? stageShake.nonce % 2 === 0
                  ? " anim-stage-shake-a"
                  : " anim-stage-shake-b"
                : ""
            }`}
            style={
              activeCutscene && stageShake
                ? ({
                    "--shake-px": `${Math.round(5 + stageShake.intensity * 13)}px`,
                    "--shake-rot": `${(0.35 + stageShake.intensity * 0.85).toFixed(2)}deg`,
                    "--shake-ms": `${stageShake.durationMs}ms`,
                  } as React.CSSProperties)
                : undefined
            }
          >
            <ChessScene
              fen={activeFen}
              orientation={orientation}
              theme={activeTheme}
              cameraMode={cameraMode}
              cameraResetNonce={cameraResetNonce}
              quality={quality}
              interactive={canInteractBoard}
              selectedSquare={selectedSquare}
              legalTargets={legalTargets}
              lastMove={activeLastMove}
              checkSquare={activeCheckSquare}
              activeCutscene={activeCutscene}
              skipCutsceneNonce={skipCutsceneNonce}
              onSquareClick={handleSquareClick}
              onCutsceneComplete={handleCutsceneComplete}
              onHudCue={handleHudCue}
              onPlaySfx={handlePlaySfx}
            />

            {/* Cutscene-only HUD overlay (zero blur, pure GPU transform/opacity) */}
            <KillFeedOverlay
              activeCutscene={activeCutscene}
              hudCues={hudCues}
              onSkip={handleSkipCutscene}
            />

            {/* Subtle discreet status pill when idle (hidden during cutscenes) */}
            {!activeCutscene && (
              <div className="pointer-events-none absolute bottom-3.5 left-3.5 z-10">
                <div
                  className="surface-card inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-[11px] font-mono-num font-medium"
                  style={{
                    color: activeCheckSquare
                      ? "var(--error-color)"
                      : "var(--text-color)",
                  }}
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full"
                    style={{
                      backgroundColor: activeCheckSquare
                        ? "var(--error-color)"
                        : "var(--main-color)",
                    }}
                  />
                  <span>{boardStatusText}</span>
                </div>
              </div>
            )}
          </section>

          {/* Right Frosted-Glass Control Sidebar */}
          <aside className="w-full space-y-4">
            {mode === "lab" ? (
              <KillLabPanel
                isPlaying={Boolean(activeCutscene)}
                onTrigger={handleTriggerLab}
                onSkip={handleSkipCutscene}
              />
            ) : showOnlineLobby ? (
              <OnlineLobbyPanel
                waitingRoom={
                  room && room.status.phase === "waiting" ? room : null
                }
                playerName={playerName}
                onChangePlayerName={handleChangePlayerName}
                busy={roomBusy}
                error={roomError}
                onCreateRoom={handleCreateRoom}
                onJoinRoom={handleJoinRoom}
                onCopyLink={handleCopyRoomLink}
                onLeaveRoom={handleLeaveRoom}
                copiedLink={copiedLink}
              />
            ) : (
              <MatchSidebar
                mode={mode}
                orientation={orientation}
                status={matchView.status}
                moves={matchView.moves}
                captured={matchView.captured}
                topPlayer={matchView.topPlayer}
                bottomPlayer={matchView.bottomPlayer}
                clocksPausedForCutscene={matchView.clocksPaused}
                sessionScore={matchView.sessionScore}
                scoreLeftLabel={matchView.scoreLeftLabel}
                scoreRightLabel={matchView.scoreRightLabel}
                scoreLeftVal={matchView.scoreLeftVal}
                scoreRightVal={matchView.scoreRightVal}
                roomCode={room?.code}
                myRole={myRole}
                spectatorCount={room?.spectatorCount ?? 0}
                transportStatus={transportStatus}
                copiedLink={copiedLink}
                onCopyLink={handleCopyRoomLink}
                onLeaveRoom={handleLeaveRoom}
                onRenameMe={handleRenameOnline}
                drawOfferBy={room?.drawOfferBy}
                rematchOfferBy={room?.rematchOfferBy}
                onOfferDraw={handleOfferDraw}
                onAcceptDraw={handleAcceptDraw}
                onDeclineDraw={handleDeclineDraw}
                botDifficulty={botDifficulty}
                botThinking={botThinking}
                playerColorBot={playerColorBot}
                onChangeBotDifficulty={(d) =>
                  handleStartNewBotGame(d, playerColorBot)
                }
                onChangeBotColor={(c) => handleStartNewBotGame(botDifficulty, c)}
                autoFlipLocal={autoFlipLocal}
                onToggleAutoFlipLocal={handleToggleAutoFlipLocal}
                onFlipBoard={handleFlipBoard}
                onResign={handleResign}
                onRematch={handleRematch}
              />
            )}
          </aside>
        </main>
      </div>

      {/* Modals */}
      <ThemeSwitcherModal
        open={themeModalOpen}
        currentTheme={committedTheme}
        favorites={favoriteThemes}
        onPreviewTheme={handlePreviewTheme}
        onRevertPreview={handleRevertThemePreview}
        onSelectTheme={handleSelectTheme}
        onToggleFavorite={handleToggleFavoriteTheme}
        onClose={() => setThemeModalOpen(false)}
      />

      <CommandPalette
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
        activeMode={mode}
        currentTheme={committedTheme}
        favoriteThemes={favoriteThemes}
        onPreviewTheme={handlePreviewTheme}
        onRevertThemePreview={handleRevertThemePreview}
        onSelectTheme={handleSelectTheme}
        cameraMode={cameraMode}
        onToggleCameraMode={handleToggleCameraMode}
        onResetCamera={handleResetCamera}
        onFlipBoard={handleFlipBoard}
        muted={muted}
        volume={volume}
        audioIntensity={audioIntensity}
        onToggleMute={handleToggleMute}
        onSetVolume={handleChangeVolume}
        onToggleAudioIntensity={handleToggleAudioIntensity}
        onSelectMode={handleSelectMode}
        onQuickCreateOnline={() => void handleCreateRoom("5+0", "random")}
        onQuickStartBot={(d) => handleStartNewBotGame(d, playerColorBot)}
        onOpenSettings={() => setSettingsOpen(true)}
        onResetLoadoutRandom={handleResetLoadoutRandom}
        hasOnlineRoom={Boolean(room)}
        isMatchActive={
          (mode === "play" && room?.status.phase === "playing") ||
          (mode === "bot" && botGame.status.phase === "playing") ||
          (mode === "local" && localGame.status.phase === "playing")
        }
        isMatchEnded={
          (mode === "play" && room?.status.phase === "ended") ||
          (mode === "bot" && botGame.status.phase === "ended") ||
          (mode === "local" && localGame.status.phase === "ended")
        }
        onCopyRoomLink={handleCopyRoomLink}
        onOfferDraw={handleOfferDraw}
        onResign={handleResign}
        onRematch={handleRematch}
        onTriggerLabKill={handlePaletteTriggerLab}
      />

      <SettingsLoadoutModal
        open={settingsOpen}
        quality={quality}
        onChangeQuality={handleChangeQuality}
        volume={volume}
        muted={muted}
        onChangeVolume={handleChangeVolume}
        onToggleMute={handleToggleMute}
        audioIntensity={audioIntensity}
        onChangeAudioIntensity={handleChangeAudioIntensity}
        cameraMode={cameraMode}
        onToggleCameraMode={handleToggleCameraMode}
        autoFlipLocal={autoFlipLocal}
        onToggleAutoFlipLocal={handleToggleAutoFlipLocal}
        onFlipBoard={handleFlipBoard}
        loadout={loadout}
        onChangeLoadout={handleChangeLoadout}
        onClose={() => setSettingsOpen(false)}
      />

      <PromotionModal
        open={Boolean(pendingPromotion)}
        color={pendingPromotion?.color ?? "w"}
        onSelect={(piece) => {
          if (!pendingPromotion) return;
          const { from, to } = pendingPromotion;
          setPendingPromotion(null);
          void executeMove(from, to, piece);
        }}
        onCancel={() => setPendingPromotion(null)}
      />

      <MatchResultModal
        open={resultModalOpen && mode !== "lab"}
        status={matchView.status}
        sessionScore={matchView.sessionScore}
        leftLabel={matchView.scoreLeftLabel}
        rightLabel={matchView.scoreRightLabel}
        leftScore={matchView.scoreLeftVal}
        rightScore={matchView.scoreRightVal}
        isOnline={mode === "play"}
        isSpectator={mode === "play" && myRole === "spectator"}
        rematchOfferedByMe={
          mode === "play" &&
          (myRole === "w" || myRole === "b") &&
          room?.rematchOfferBy === myRole
        }
        rematchOfferedByOpponent={
          mode === "play" &&
          (myRole === "w" || myRole === "b") &&
          room?.rematchOfferBy !== null &&
          room?.rematchOfferBy !== undefined &&
          room?.rematchOfferBy !== myRole
        }
        onRematch={handleRematch}
        onClose={() => setResultModalOpen(false)}
      />

      {/* Discreet Toast Pill */}
      {toast && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 pointer-events-none">
          <div
            className="surface-elevated rounded-full px-4 py-2 text-xs font-mono-num"
            style={{
              color: toast.isError ? "var(--error-color)" : "var(--text-color)",
            }}
          >
            {toast.text}
          </div>
        </div>
      )}
    </div>
  );
}
