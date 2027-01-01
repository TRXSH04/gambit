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
  Maximize2,
  Minimize2,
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
  type CutsceneMood,
  type CutsceneRequest,
  type HudCueEvent,
  type KillId,
  type KillLoadout,
} from "@/types/kill";
import type {
  PlayerRole,
  RoomReaction,
  RoomReactionId,
  RoomState,
} from "@/types/room";
import {
  NEUTRAL_GLASS_THEME,
  applyThemeToDocument,
  getThemeByName,
  loadFavoriteThemes,
  loadSavedThemeName,
  saveThemeName,
  saveThemeVarsSnapshot,
  toggleFavoriteTheme,
  type ThemeDefinition,
} from "@/themes/themeEngine";
import { computePremoveTargets } from "@/lib/boardHelpers";
import { computeKillModifier } from "@/lib/killModifiers";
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
import { useFullscreenMatch } from "@/hooks/useFullscreenMatch";
import { Board2D } from "./Board2D";
import { KillFeedOverlay, type HudCueInstance } from "./KillFeedOverlay";
import { PromotionModal } from "./PromotionModal";
import { OnlineLobbyPanel } from "./OnlineLobbyPanel";
import { MatchSidebar } from "./MatchSidebar";
import {
  FullscreenControlBar,
  MobileBottomNav,
  MobileMatchActionBar,
  MobilePlayerBar,
  MovesRoomDrawer,
} from "./MobileMatchChrome";
import {
  loadAutoFlipLocal,
  loadCameraMode,
  loadKillLoadout,
  loadQualityPreset,
  loadZenMode,
  pickLocalKillId,
  saveAutoFlipLocal,
  saveCameraMode,
  saveKillLoadout,
  saveQualityPreset,
  saveZenMode,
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

const ThemeSwitcherModal = dynamic(
  () => import("./ThemeSwitcherModal").then((m) => m.ThemeSwitcherModal),
  { ssr: false }
);

const CommandPalette = dynamic(
  () => import("./CommandPalette").then((m) => m.CommandPalette),
  { ssr: false }
);

const SettingsLoadoutModal = dynamic(
  () => import("./SettingsLoadoutModal").then((m) => m.SettingsLoadoutModal),
  { ssr: false }
);

const KillLabPanel = dynamic(
  () => import("./KillLabPanel").then((m) => m.KillLabPanel),
  {
    ssr: false,
    loading: () => (
      <div className="surface-card rounded-3xl p-5 text-xs font-mono-num text-sub">
        Loading sequence lab...
      </div>
    ),
  }
);

const MatchResultModal = dynamic(
  () => import("./MatchResultModal").then((m) => m.MatchResultModal),
  { ssr: false }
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

const MOOD_BLEED_COLORS: Record<CutsceneMood, string> = {
  neutral: "rgba(212, 215, 222, 0.08)",
  tactical: "rgba(56, 189, 248, 0.34)",
  inferno: "rgba(255, 71, 20, 0.38)",
  anime: "rgba(255, 23, 68, 0.4)",
  void: "rgba(168, 85, 247, 0.4)",
  nuclear: "rgba(255, 136, 0, 0.42)",
  royal: "rgba(251, 191, 36, 0.36)",
  comic: "rgba(250, 204, 21, 0.34)",
};

interface HighlightClip {
  fen: string;
  request: CutsceneRequest;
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
  const [cameraHydrated, setCameraHydrated] = useState(false);
  const [sceneReady, setSceneReady] = useState(false);
  const [cameraResetNonce, setCameraResetNonce] = useState(0);
  const [quality, setQuality] = useState<QualityPreset>("auto");
  const [orientation, setOrientation] = useState<PieceColor>("w");
  const [autoFlipLocal, setAutoFlipLocal] = useState(false);
  const [zenMode, setZenMode] = useState(false);
  const [loadout, setLoadout] = useState<KillLoadout>(() => ({
    ...DEFAULT_KILL_LOADOUT,
  }));
  const [volume, setVolume] = useState(0.75);
  const [muted, setMuted] = useState(false);
  const [audioIntensity, setAudioIntensity] =
    useState<AudioIntensityMode>("unhinged");

  // ---- Modals, Drawer, Fullscreen & Toast ----
  const { isFullscreen, toggleFullscreen, exitFullscreen } = useFullscreenMatch();
  const [drawerOpen, setDrawerOpen] = useState(false);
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

  // ---- Selection, Premove & Cutscene ----
  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [premove, setPremove] = useState<{ from: Square; to: Square } | null>(
    null
  );
  const [activeCutscene, setActiveCutscene] = useState<CutsceneRequest | null>(
    null
  );
  const [cutsceneMood, setCutsceneMood] = useState<CutsceneMood>("neutral");
  const [userSlowMo, setUserSlowMo] = useState(false);
  const [highlightReel, setHighlightReel] = useState<{
    clips: HighlightClip[];
    index: number;
  } | null>(null);
  const highlightReelRef = useRef<{
    clips: HighlightClip[];
    index: number;
  } | null>(null);
  highlightReelRef.current = highlightReel;
  const captureCanvasRef = useRef<(() => string | null) | null>(null);
  const [visibleReaction, setVisibleReaction] = useState<RoomReaction | null>(
    null
  );
  const lastSeenReactionIdRef = useRef<string | null>(null);
  const reactionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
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
  const [optimisticMove, setOptimisticMove] = useState<{
    fen: string;
    lastMove: { from: Square; to: Square };
    basedOnVersion: number;
  } | null>(null);
  const optimisticSoundVersionRef = useRef<number | null>(null);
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
  const zenModeRef = useRef(zenMode);
  zenModeRef.current = zenMode;
  const committedThemeRef = useRef<ThemeDefinition>(NEUTRAL_GLASS_THEME);
  const previewThemeRef = useRef<ThemeDefinition | null>(null);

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
    committedThemeRef.current = savedTheme;
    setCommittedTheme(savedTheme);
    applyThemeToDocument(savedTheme);
    saveThemeVarsSnapshot(savedTheme);

    const initialCameraMode = loadCameraMode();
    setFavoriteThemes(loadFavoriteThemes());
    setCameraMode(initialCameraMode);
    setCameraHydrated(true);
    if (initialCameraMode === "3d") {
      setSceneReady(true);
    }
    setQuality(loadQualityPreset());
    setAutoFlipLocal(loadAutoFlipLocal());
    setZenMode(loadZenMode());
    setLoadout(loadKillLoadout());
    setVolume(soundEngine.getVolume());
    setMuted(soundEngine.isMuted());
    setAudioIntensity(soundEngine.getIntensity());
    setPlayerName(getSavedPlayerName());
  }, []);

  // Idle-mount 3D ChessScene behind lightweight 2D board so mobile paints <150ms,
  // while pre-warming WebGL silently before capture #1 (or mounting immediately for 3D / cutscenes).
  useEffect(() => {
    if (!cameraHydrated || sceneReady) return;
    if (cameraMode === "3d" || activeCutscene !== null) {
      setSceneReady(true);
      return;
    }
    if (
      typeof window !== "undefined" &&
      typeof window.requestIdleCallback === "function"
    ) {
      const id = window.requestIdleCallback(() => setSceneReady(true), {
        timeout: 350,
      });
      return () => window.cancelIdleCallback(id);
    }
    const timer = window.setTimeout(() => setSceneReady(true), 250);
    return () => window.clearTimeout(timer);
  }, [cameraHydrated, sceneReady, cameraMode, activeCutscene]);

  // ---- Theme Helpers ----
  const handlePreviewTheme = useCallback((t: ThemeDefinition) => {
    previewThemeRef.current = t;
    setPreviewTheme(t);
    applyThemeToDocument(t);
  }, []);

  const handleRevertThemePreview = useCallback(() => {
    if (previewThemeRef.current === null) return;
    previewThemeRef.current = null;
    setPreviewTheme(null);
    applyThemeToDocument(committedThemeRef.current);
  }, []);

  const handleSelectTheme = useCallback((t: ThemeDefinition) => {
    committedThemeRef.current = t;
    previewThemeRef.current = null;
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

  const handleToggleZenMode = useCallback(() => {
    setZenMode((prev) => {
      const next = !prev;
      saveZenMode(next);
      soundEngine.playSfx("ui_tick", 0.5);
      showToast(next ? "Zen Mode: Pure Chess" : "Capture sequences enabled");
      return next;
    });
  }, [showToast]);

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
      soundEngine.vibrate([30, 20, 60]);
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

  // Clear queued HUD cues, slow-mo, mood & stage shake cleanly whenever cutscene ends or resets
  useEffect(() => {
    if (!activeCutscene) {
      setHudCues([]);
      setUserSlowMo(false);
      setCutsceneMood("neutral");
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
      if (reactionTimerRef.current) {
        clearTimeout(reactionTimerRef.current);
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

      setOptimisticMove((prev) =>
        prev && incoming.version > prev.basedOnVersion ? null : prev
      );
      setRoom(incoming);

      // Detect newly arrived reaction ping (deduped by id, auto-clears after 3.4s)
      const incomingReaction = incoming.lastReaction;
      if (
        incomingReaction &&
        incomingReaction.id !== lastSeenReactionIdRef.current &&
        Date.now() - incomingReaction.at < 8000
      ) {
        lastSeenReactionIdRef.current = incomingReaction.id;
        setVisibleReaction(incomingReaction);
        if (incomingReaction.by !== resolvedRole) {
          soundEngine.playSfx("ui_tick", 0.5);
        }
        if (reactionTimerRef.current) {
          clearTimeout(reactionTimerRef.current);
        }
        reactionTimerRef.current = setTimeout(() => {
          reactionTimerRef.current = null;
          setVisibleReaction((prev) =>
            prev?.id === incomingReaction.id ? null : prev
          );
        }, 3400);
      }

      // Detect newly arrived cutscene (deduped by id; only play when viewing Play mode)
      const incomingCut = incoming.activeCutscene;
      if (modeRef.current === "play") {
        if (incomingCut && !playedCutsceneIdsRef.current.has(incomingCut.id)) {
          playedCutsceneIdsRef.current.add(incomingCut.id);
          optimisticSoundVersionRef.current = null;
          if (zenModeRef.current) {
            soundEngine.playSfx("move_wood", 0.9);
            if (resolvedRole === "w" || resolvedRole === "b") {
              void submitRoomAction(incoming.code, "cutscene_done", {
                cutsceneId: incomingCut.id,
                clientId: getOrCreateClientId(),
              }).catch(() => {});
            }
          } else {
            setActiveCutscene(incomingCut);
          }
        } else if (incoming.moves.length > prevOnlineMoveCountRef.current) {
          const alreadyPlayedOptimistic =
            optimisticSoundVersionRef.current !== null &&
            incoming.version > optimisticSoundVersionRef.current;
          if (alreadyPlayedOptimistic) {
            optimisticSoundVersionRef.current = null;
          } else {
            // Calm non-capture move sound
            soundEngine.playSfx("move_wood", 0.9);
          }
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
        setPremove(null);
        if (incomingCut && !zenModeRef.current) {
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
        setPremove(null);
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
        setPremove(null);
        setOptimisticMove(null);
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
        setPremove(null);
        setOptimisticMove(null);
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
    setPremove(null);
    setOptimisticMove(null);
    setActiveCutscene(null);
    setResultModalOpen(false);
    setDrawerOpen(false);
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
        const modifierInfo = computeKillModifier(current.moves, {
          color: played.color as PieceColor,
          attacker: attackerPiece,
          captured: played.captured as PieceType | undefined,
          isCheckmate,
        });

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
          modifier: modifierInfo?.modifier,
          modifierLabel: modifierInfo?.label,
          modifierColor: modifierInfo?.color,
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

      if (cutscene && !zenMode) {
        soundEngine.vibrate(8);
        setActiveCutscene(cutscene);
        if (nextStatus.phase === "ended") {
          pendingResultOpenRef.current = true;
        }
      } else {
        soundEngine.playSfx("move_wood", 0.9);
        soundEngine.vibrate(8);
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
    [botGame, localGame, loadout, playerColorBot, autoFlipLocal, zenMode]
  );

  // ---- Cutscene Completion Handler ----
  const handleCutsceneComplete = useCallback(
    (cutsceneId: string) => {
      playedCutsceneIdsRef.current.add(cutsceneId);

      // Advance active Highlight Reel montage if playing
      const reel = highlightReelRef.current;
      if (reel) {
        const nextIdx = reel.index + 1;
        if (nextIdx < reel.clips.length) {
          setHighlightReel({ clips: reel.clips, index: nextIdx });
          setActiveCutscene(reel.clips[nextIdx].request);
        } else {
          setHighlightReel(null);
          setActiveCutscene(null);
          setResultModalOpen(true);
        }
        return;
      }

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
  const activeOptimistic =
    mode === "play" &&
    room !== null &&
    optimisticMove !== null &&
    room.version === optimisticMove.basedOnVersion
      ? optimisticMove
      : null;

  const activeFen = useMemo(() => {
    if (highlightReel && highlightReel.clips[highlightReel.index]) {
      return highlightReel.clips[highlightReel.index].fen;
    }
    if (mode === "play") {
      if (activeOptimistic) return activeOptimistic.fen;
      return room?.fen ?? INITIAL_FEN;
    }
    if (mode === "bot") return botGame.fen;
    if (mode === "local") return localGame.fen;
    return labFen;
  }, [highlightReel, mode, activeOptimistic, room?.fen, botGame.fen, localGame.fen, labFen]);

  const activeLastMove = useMemo(() => {
    if (mode === "play") {
      if (activeOptimistic) return activeOptimistic.lastMove;
      return room?.lastMove ?? null;
    }
    if (mode === "bot") return botGame.lastMove;
    if (mode === "local") return localGame.lastMove;
    return null;
  }, [
    mode,
    activeOptimistic,
    room?.lastMove,
    botGame.lastMove,
    localGame.lastMove,
  ]);

  const activeCheckSquare = useMemo(
    () => (mode === "lab" ? null : findKingInCheckSquare(activeFen)),
    [mode, activeFen]
  );

  const canInteractBoard = useMemo(() => {
    if (activeCutscene) return false;
    if (mode === "lab") return false;
    if (mode === "play") {
      if (!room || room.status.phase !== "playing") return false;
      if (activeOptimistic) return false;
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
    activeOptimistic,
    myRole,
    botGame.status.phase,
    botGame.status.turn,
    playerColorBot,
    botThinking,
    localGame.status.phase,
  ]);

  const myColor = useMemo<PieceColor | null>(() => {
    if (mode === "play") {
      return myRole === "w" || myRole === "b" ? myRole : null;
    }
    if (mode === "bot") {
      return playerColorBot;
    }
    return null;
  }, [mode, myRole, playerColorBot]);

  const canPremove = useMemo(() => {
    if (activeCutscene || !myColor) return false;
    if (mode === "play") {
      return (
        room?.status.phase === "playing" && room.status.turn !== myColor
      );
    }
    if (mode === "bot") {
      return (
        botGame.status.phase === "playing" && botGame.status.turn !== myColor
      );
    }
    return false;
  }, [
    activeCutscene,
    myColor,
    mode,
    room?.status.phase,
    room?.status.turn,
    botGame.status.phase,
    botGame.status.turn,
  ]);

  const handleCancelPremove = useCallback(() => {
    setPremove(null);
    setSelectedSquare(null);
  }, []);

  // Legal targets for the selected square (or pseudo-legal premove targets on opponent's turn)
  const legalTargets = useMemo<Square[]>(() => {
    if (!selectedSquare) return [];
    if (canInteractBoard) {
      try {
        const chess = new Chess(activeFen);
        const moves = chess.moves({ square: selectedSquare, verbose: true });
        return moves.map((m) => m.to as Square);
      } catch {
        return [];
      }
    }
    if (canPremove && myColor) {
      return computePremoveTargets(activeFen, selectedSquare, myColor);
    }
    return [];
  }, [selectedSquare, canInteractBoard, canPremove, myColor, activeFen]);

  // Clear queued premove whenever match ends, returns to waiting, or switches to local/lab
  const activeMatchPhase =
    mode === "play"
      ? room?.status.phase ?? null
      : mode === "bot"
      ? botGame.status.phase
      : null;

  useEffect(() => {
    if (
      mode === "local" ||
      mode === "lab" ||
      activeMatchPhase !== "playing"
    ) {
      setPremove(null);
    }
  }, [mode, activeMatchPhase]);

  // ---- Submit Move (Online / Bot / Local) ----
  const executeMove = useCallback(
    async (from: Square, to: Square, promotion?: PieceType) => {
      setSelectedSquare(null);
      if (mode === "play") {
        if (!room) return;
        const baseVersion = room.version;
        let preferredKillId: KillId | "random" = "random";
        try {
          const chess = new Chess(room.fen);
          const piece = chess.get(from);
          preferredKillId = piece
            ? loadout[piece.type as PieceType]
            : "random";
          const localPlayed = chess.move({ from, to, promotion });
          if (localPlayed) {
            setOptimisticMove({
              fen: chess.fen(),
              lastMove: { from, to },
              basedOnVersion: baseVersion,
            });
            soundEngine.vibrate(8);
            const isCapture = Boolean(localPlayed.captured);
            const isPromo = Boolean(localPlayed.promotion);
            const isMate = chess.isCheckmate();
            if (!isCapture && !isPromo && !isMate) {
              soundEngine.playSfx("move_wood", 0.9);
              optimisticSoundVersionRef.current = baseVersion;
            }
          }
        } catch {
          // Let authoritative server validate if local check fails
        }

        try {
          const res = await submitRoomMove(room.code, {
            from,
            to,
            promotion,
            preferredKillId,
            clientId: getOrCreateClientId(),
          });
          applyIncomingRoom(res.room);
        } catch (err: unknown) {
          setOptimisticMove(null);
          optimisticSoundVersionRef.current = null;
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

  // Instant Chess.com-style auto-execution the moment it becomes our turn
  useEffect(() => {
    if (!canInteractBoard || !premove || activeCutscene) return;
    const queued = premove;
    setPremove(null);
    setSelectedSquare(null);

    try {
      const chess = new Chess(activeFen);
      const legal = chess.moves({ square: queued.from, verbose: true });
      const matching = legal.filter((m) => m.to === queued.to);
      if (matching.length === 0) return;

      const piece = chess.get(queued.from);
      const isPawnPromoRank =
        piece?.type === "p" &&
        (queued.to[1] === "8" || queued.to[1] === "1");
      const needsPromo =
        isPawnPromoRank || matching.some((m) => Boolean(m.promotion));
      const promotion: PieceType | undefined = needsPromo ? "q" : undefined;
      void executeMove(queued.from, queued.to, promotion);
    } catch {
      // Illegal or stale premove (e.g. king in check or blocked) — silently ignore
    }
  }, [canInteractBoard, premove, activeCutscene, activeFen, executeMove]);

  const handleMoveDrop = useCallback(
    (from: Square, to: Square) => {
      if (from === to) return;

      if (canInteractBoard) {
        soundEngine.unlock();

        let chess: Chess;
        try {
          chess = new Chess(activeFen);
        } catch {
          return;
        }

        const legal = chess.moves({ square: from, verbose: true });
        const matching = legal.filter((m) => m.to === to);
        if (matching.length === 0) return;

        const needsPromo = matching.some((m) => Boolean(m.promotion));
        if (needsPromo) {
          setSelectedSquare(null);
          setPendingPromotion({
            from,
            to,
            color: chess.turn() as PieceColor,
          });
        } else {
          void executeMove(from, to);
        }
        return;
      }

      if (canPremove && myColor) {
        soundEngine.unlock();
        const targets = computePremoveTargets(activeFen, from, myColor);
        if (targets.includes(to)) {
          setPremove({ from, to });
          setSelectedSquare(null);
          soundEngine.playSfx("ui_tick", 0.35);
          soundEngine.vibrate(8);
        } else {
          setPremove(null);
          setSelectedSquare(null);
        }
      }
    },
    [canInteractBoard, canPremove, myColor, activeFen, executeMove]
  );

  const handleSquareClick = useCallback(
    (square: Square) => {
      if (!canInteractBoard) {
        if (!canPremove || !myColor) return;
        soundEngine.unlock();

        let chess: Chess;
        try {
          chess = new Chess(activeFen);
        } catch {
          return;
        }

        if (selectedSquare) {
          if (selectedSquare === square) {
            setSelectedSquare(null);
            setPremove(null);
            return;
          }

          const targets = computePremoveTargets(
            activeFen,
            selectedSquare,
            myColor
          );
          if (targets.includes(square)) {
            setPremove({ from: selectedSquare, to: square });
            setSelectedSquare(null);
            soundEngine.playSfx("ui_tick", 0.35);
            soundEngine.vibrate(8);
            return;
          }
        }

        const piece = chess.get(square);
        if (piece && piece.color === myColor) {
          setPremove(null);
          setSelectedSquare(square);
          soundEngine.playSfx("ui_tick", 0.35);
        } else {
          setSelectedSquare(null);
          setPremove(null);
        }
        return;
      }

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
    [canInteractBoard, canPremove, myColor, activeFen, selectedSquare, executeMove]
  );

  // ---- Mode & Match Actions ----
  const handleSelectMode = useCallback((nextMode: GameMode) => {
    setMode(nextMode);
    setSelectedSquare(null);
    setPremove(null);
    setOptimisticMove(null);
    setHighlightReel(null);
    setResultModalOpen(false);
    setActiveCutscene(null);
    setDrawerOpen(false);
    soundEngine.playSfx("ui_tick", 0.45);
  }, []);

  // ---- Stable Modal / Drawer Callbacks (prevents modal effect resets) ----
  const handleCloseThemeModal = useCallback(() => {
    handleRevertThemePreview();
    setThemeModalOpen(false);
  }, [handleRevertThemePreview]);
  const handleOpenThemeModal = useCallback(() => setThemeModalOpen(true), []);
  const handleCloseCmd = useCallback(() => {
    handleRevertThemePreview();
    setCmdOpen(false);
  }, [handleRevertThemePreview]);
  const handleOpenCmd = useCallback(() => setCmdOpen(true), []);
  const handleCloseSettings = useCallback(() => setSettingsOpen(false), []);
  const handleOpenSettings = useCallback(() => setSettingsOpen(true), []);
  const handleCloseResultModal = useCallback(() => setResultModalOpen(false), []);
  const handleOpenDrawer = useCallback(() => setDrawerOpen(true), []);
  const handleCloseDrawer = useCallback(() => setDrawerOpen(false), []);
  const handleCancelPromotion = useCallback(() => setPendingPromotion(null), []);
  const handleSelectPromotion = useCallback(
    (piece: Extract<PieceType, "q" | "r" | "b" | "n">) => {
      if (!pendingPromotion) return;
      const { from, to } = pendingPromotion;
      setPendingPromotion(null);
      void executeMove(from, to, piece);
    },
    [pendingPromotion, executeMove]
  );
  const handleQuickCreateOnline = useCallback(() => {
    void handleCreateRoom("5+0", "random");
  }, [handleCreateRoom]);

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
      setPremove(null);
      setActiveCutscene(null);
      setResultModalOpen(false);
      setMode("bot");
    },
    [botDifficulty, playerColorBot]
  );

  const handleQuickStartBot = useCallback(
    (diff: BotDifficulty) => {
      handleStartNewBotGame(diff, playerColorBot);
    },
    [handleStartNewBotGame, playerColorBot]
  );

  const handleChangeBotDifficulty = useCallback(
    (d: BotDifficulty) => {
      handleStartNewBotGame(d, playerColorBot);
    },
    [handleStartNewBotGame, playerColorBot]
  );

  const handleChangeBotColor = useCallback(
    (c: PieceColor) => {
      handleStartNewBotGame(botDifficulty, c);
    },
    [handleStartNewBotGame, botDifficulty]
  );

  const handleStartNewLocalGame = useCallback(() => {
    setLocalGame(createFreshOfflineGame());
    setOrientation("w");
    setSelectedSquare(null);
    setPremove(null);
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

  const handleSendReaction = useCallback(
    async (reaction: RoomReactionId) => {
      if (mode !== "play" || !room) return;
      soundEngine.playSfx("ui_tick", 0.45);
      try {
        const res = await submitRoomAction(room.code, "react", {
          reaction,
          clientId: getOrCreateClientId(),
        });
        applyIncomingRoom(res.room);
      } catch {
        // ignore transient reaction failure
      }
    },
    [mode, room, applyIncomingRoom]
  );

  const handleShareSnapshot = useCallback(async () => {
    const title = activeCutscene
      ? activeCutscene.feedText
      : mode === "play" && room
      ? `Room ${room.code}`
      : "gambit";
    const subtitle = activeCutscene?.modifierLabel ?? undefined;
    const accent = activeCutscene?.modifierColor ?? activeTheme.mainColor;
    try {
      const { captureAndShareSnapshot } = await import("@/lib/shareSnapshot");
      const result = await captureAndShareSnapshot({
        getCanvasDataUrl: () => captureCanvasRef.current?.() ?? null,
        title,
        subtitle,
        accentColor: accent,
        bgColor: activeTheme.bgColor,
      });
      if (result === "downloaded") {
        showToast("Snapshot saved");
      } else if (result === "failed") {
        showToast("Could not capture snapshot", true);
      }
    } catch {
      showToast("Could not capture snapshot", true);
    }
  }, [activeCutscene, mode, room, activeTheme.mainColor, activeTheme.bgColor, showToast]);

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
      if (typeof window !== "undefined" && window.innerWidth < 1024) {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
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
        handleRevertThemePreview();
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
          cmdOpen ||
          drawerOpen ||
          isFullscreen
        ) {
          // Each open modal, drawer, or fullscreen mode handles Escape cleanly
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
    drawerOpen,
    isFullscreen,
    activeCutscene,
    handleRevertThemePreview,
  ]);

  // Compute Player Plates + Session Score labels for current mode (ZERO clock ticker in GambitApp!)
  const matchView = useMemo(() => {
    if (mode === "play" && room) {
      const whitePlayer = room.players.w;
      const blackPlayer = room.players.b;
      const whiteName = whitePlayer?.name ?? "Waiting...";
      const blackName = blackPlayer?.name ?? "Waiting...";

      const plateFor = (color: PieceColor) => ({
        name: color === "w" ? whiteName : blackName,
        color,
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
        activeTurn:
          botGame.status.phase === "playing" && botGame.status.turn === color,
        connected: undefined as boolean | undefined,
        isMe: false,
      });
      const topColor: PieceColor = orientation === "w" ? "b" : "w";
      const bottomColor: PieceColor = orientation;

      return {
        status: botGame.status,
        moves: botGame.moves,
        captured: botGame.captured,
        topPlayer: plateFor(topColor),
        bottomPlayer: plateFor(bottomColor),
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
      activeTurn:
        localGame.status.phase === "playing" && localGame.status.turn === color,
      connected: undefined as boolean | undefined,
      isMe: false,
    });
    const topColor: PieceColor = orientation === "w" ? "b" : "w";
    const bottomColor: PieceColor = orientation;

    return {
      status: localGame.status,
      moves: localGame.moves,
      captured: localGame.captured,
      topPlayer: plateFor(topColor),
      bottomPlayer: plateFor(bottomColor),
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
    playerColorBot,
    botDifficulty,
    botGame,
    botSession,
    localGame,
    localSession,
  ]);

  // Highlight Reel clips extracted from the finished match
  const matchHighlights = useMemo<HighlightClip[]>(() => {
    if (mode === "lab") return [];
    const clips: HighlightClip[] = [];
    for (let i = 0; i < matchView.moves.length; i++) {
      const m = matchView.moves[i];
      if (!m.killId || !(m.killId in KILL_CATALOG)) continue;
      const killId = m.killId as KillId;
      const meta = KILL_CATALOG[killId];
      const victim: PieceType = m.isCheckmate
        ? "k"
        : m.captured ?? m.piece;
      const victimColor: PieceColor =
        meta.specialType === "promotion"
          ? m.color
          : m.color === "w"
          ? "b"
          : "w";
      const mod = computeKillModifier(matchView.moves.slice(0, i), {
        color: m.color,
        attacker: m.piece,
        captured: m.captured,
        isCheckmate: m.isCheckmate,
      });
      clips.push({
        fen: m.fenAfter,
        request: {
          id: `reel_${m.ply}_${killId}_${Date.now()}`,
          killId,
          attacker: m.piece,
          victim,
          fromSquare: m.from,
          toSquare: m.to,
          attackerColor: m.color,
          victimColor,
          promotedTo: m.promotion,
          specialType: meta.specialType,
          feedText: formatKillFeedText(m.piece, victim, killId),
          modifier: mod?.modifier,
          modifierLabel: mod?.label,
          modifierColor: mod?.color,
        },
      });
    }
    return clips;
  }, [mode, matchView.moves]);

  const handleWatchHighlights = useCallback(() => {
    if (matchHighlights.length === 0) return;
    soundEngine.unlock();
    setResultModalOpen(false);
    setHighlightReel({ clips: matchHighlights, index: 0 });
    setActiveCutscene(matchHighlights[0].request);
  }, [matchHighlights]);

  const handleStopReel = useCallback(() => {
    setHighlightReel(null);
    setActiveCutscene(null);
    setSkipCutsceneNonce((n) => n + 1);
    setResultModalOpen(true);
  }, []);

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
  const isActiveMatch = !showOnlineLobby && mode !== "lab";
  const activeClocks = mode === "play" ? room?.clocks ?? null : null;
  const clocksPausedForCutscene = Boolean(activeCutscene);
  const scenePaused = cameraMode === "2d" && !activeCutscene;
  const shouldMountScene =
    sceneReady || (cameraHydrated && (cameraMode === "3d" || activeCutscene !== null));

  const stageShakeClass =
    activeCutscene && stageShake
      ? stageShake.nonce % 2 === 0
        ? " anim-stage-shake-a"
        : " anim-stage-shake-b"
      : "";

  const stageShakeStyle: React.CSSProperties | undefined =
    activeCutscene && stageShake
      ? ({
          "--shake-px": `${Math.round(5 + stageShake.intensity * 13)}px`,
          "--shake-rot": `${(0.35 + stageShake.intensity * 0.85).toFixed(2)}deg`,
          "--shake-ms": `${stageShake.durationMs}ms`,
        } as React.CSSProperties)
      : undefined;

  const boardStageClassName = isFullscreen
    ? `relative surface-stage rounded-2xl overflow-hidden w-[min(100vw,calc(100dvh-152px))] aspect-square shrink-0${stageShakeClass}`
    : showOnlineLobby
    ? `hidden lg:block relative surface-stage rounded-3xl overflow-hidden lg:h-[min(76vh,680px)] lg:min-h-[380px]${stageShakeClass}`
    : mode === "lab"
    ? `relative surface-stage rounded-2xl lg:rounded-3xl overflow-hidden w-full max-w-[min(100vw-16px,400px)] mx-auto aspect-square lg:max-w-none lg:mx-0 lg:aspect-auto lg:h-[min(76vh,680px)] lg:min-h-[380px]${stageShakeClass}`
    : `relative surface-stage rounded-none sm:rounded-2xl lg:rounded-3xl overflow-hidden w-full max-w-[min(100vw,calc(100dvh-230px))] mx-auto aspect-square lg:max-w-none lg:mx-0 lg:aspect-auto lg:h-[min(76vh,680px)] lg:min-h-[380px]${stageShakeClass}`;

  return (
    <div
      className={
        isFullscreen
          ? "fixed inset-0 z-40 h-[100dvh] w-screen bg-[var(--bg-color)] flex flex-col items-center justify-between overflow-hidden pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] px-2 sm:px-4"
          : "min-h-[100dvh] relative overflow-x-hidden pb-[calc(58px+env(safe-area-inset-bottom))] lg:pb-0"
      }
    >
      {/* Ambient Mood Bleed behind board during capture cutscenes */}
      <div
        aria-hidden
        className={`pointer-events-none fixed inset-0 z-0 transition-opacity duration-300 ${
          activeCutscene ? "opacity-100" : "opacity-0"
        }`}
        style={{
          background: `radial-gradient(circle at 50% 44%, ${
            MOOD_BLEED_COLORS[cutsceneMood] ?? MOOD_BLEED_COLORS.neutral
          } 0%, rgba(0, 0, 0, 0.58) 68%, rgba(0, 0, 0, 0.86) 100%)`,
        }}
      />

      <div
        className={
          isFullscreen
            ? "w-full h-full flex flex-col items-center justify-between gap-1.5 py-1.5"
            : `relative z-10 max-w-6xl mx-auto ${
                isActiveMatch ? "px-0 sm:px-4 lg:px-6" : "px-3 sm:px-6"
              } pt-[env(safe-area-inset-top)] lg:py-6 space-y-2 lg:space-y-5`
        }
      >
        {/* Top Bar — Slim 48px on Mobile, Spacious mtdb Glass on Desktop (hidden in Fullscreen) */}
        {!isFullscreen && (
          <header
            className={`flex items-center justify-between gap-2 lg:gap-3 h-12 lg:h-auto transition-opacity duration-200 ${
              isActiveMatch ? "px-3 sm:px-0" : ""
            } ${activeCutscene ? "opacity-15 lg:opacity-100 pointer-events-none lg:pointer-events-auto" : "opacity-100"}`}
          >
            {/* Left: Minimal square badge + lowercase monospace wordmark */}
            <button
              type="button"
              onClick={() => handleSelectMode("play")}
              className="flex items-center gap-2 lg:gap-3 text-left group transition-transform active:scale-95 shrink-0"
              title="gambit"
            >
              <div
                className="w-8 h-8 lg:w-9 lg:h-9 rounded-xl lg:rounded-2xl flex items-center justify-center bg-main transition-transform group-hover:scale-105 shrink-0"
                aria-hidden
              >
                <svg
                  viewBox="0 0 64 64"
                  className="w-4 h-4 lg:w-5 lg:h-5"
                  fill="currentColor"
                >
                  <path d="M21 48h22v-4H21v4zm3-7h16c-.4-6.2-2.6-10.4-6-13.2 2.4-.9 4.5-2.6 5.6-4.8.7-1.4.4-3-.8-3.9l-4.5-3.3-2.5-3.8c-.4-.6-1.3-.6-1.7 0l-1.8 2.9c-4.7 1.7-7.8 5.9-8.3 11.1l4.8 1.2c.6-2.4 2.1-4.2 4.3-5.1-1.9 3.6-4.7 6.8-5.1 15.9z" />
                </svg>
              </div>
              <span className="text-sm lg:text-base font-bold font-mono-num tracking-tight group-hover:text-main transition-colors">
                gambit
              </span>
            </button>

            {/* Center: Frosted glass pill nav (Desktop lg+ only; moved to bottom nav on mobile) */}
            <nav
              className="hidden lg:flex items-center gap-1 p-1.5 rounded-full overflow-x-auto max-w-full surface-card"
              aria-label="Primary navigation"
            >
              {NAV_TABS.map((tab) => {
                const isActive = mode === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => handleSelectMode(tab.id)}
                    className="pill-btn inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium whitespace-nowrap"
                    style={{
                      backgroundColor: isActive
                        ? "var(--main-color)"
                        : "transparent",
                      color: isActive ? "var(--bg-color)" : "var(--sub-color)",
                    }}
                  >
                    {tab.icon}
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </nav>

            {/* Right: Utility pills */}
            <div className="flex items-center gap-1.5 lg:gap-2">
              <button
                type="button"
                onClick={handleToggleCameraMode}
                className="pill-btn inline-flex items-center gap-1 px-2.5 lg:px-3 py-1.5 lg:py-2 text-[11px] lg:text-xs font-mono-num text-sub surface-card hover:text-[color:var(--text-color)] hover:border-[color:var(--main-color)]"
                title="Toggle 2D / 3D Board"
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
                onClick={toggleFullscreen}
                className="pill-btn p-2 text-sub surface-card hover:text-[color:var(--text-color)] hover:border-[color:var(--main-color)]"
                title={isFullscreen ? "Exit Fullscreen" : "Fullscreen Mode"}
                aria-label={
                  isFullscreen ? "Exit Fullscreen" : "Enter Fullscreen"
                }
              >
                {isFullscreen ? (
                  <Minimize2 className="w-4 h-4 text-main" />
                ) : (
                  <Maximize2 className="w-4 h-4" />
                )}
              </button>

              <button
                type="button"
                onClick={handleResetCamera}
                className="hidden lg:inline-flex pill-btn p-2 text-sub surface-card hover:text-[color:var(--text-color)] hover:border-[color:var(--main-color)]"
                title="Reset camera angle"
                aria-label="Reset camera angle"
              >
                <Crosshair className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={handleOpenCmd}
                className="hidden lg:inline-flex pill-btn items-center gap-1.5 px-3 py-2 text-xs font-mono-num text-sub surface-card hover:text-[color:var(--text-color)] hover:border-[color:var(--main-color)]"
                title="Command Palette (Esc or Ctrl+K)"
              >
                <Terminal className="w-3.5 h-3.5" />
                <span>esc</span>
              </button>

              <button
                type="button"
                onClick={handleOpenThemeModal}
                className="pill-btn inline-flex items-center gap-1.5 lg:gap-2 px-2.5 lg:px-3 py-1.5 text-xs font-mono-num surface-card hover:border-[color:var(--main-color)]"
                title="Switch Theme (188 themes)"
                aria-label="Switch Theme"
              >
                <span className="hidden lg:inline truncate max-w-[120px]">
                  {activeTheme.label}
                </span>
                <span className="inline-flex items-center gap-0.5 py-0.5">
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

              <button
                type="button"
                onClick={handleOpenSettings}
                className="pill-btn p-2 text-sub surface-card hover:text-[color:var(--text-color)] hover:border-[color:var(--main-color)]"
                title="Preferences & Loadout"
                aria-label="Preferences and Loadout"
              >
                <Settings className="w-4 h-4" />
              </button>
            </div>
          </header>
        )}

        {/* Fullscreen Top Opponent Strip */}
        {isFullscreen && (
          <div className="w-full max-w-[min(100vw,calc(100dvh-152px))] shrink-0">
            {mode !== "lab" ? (
              <MobilePlayerBar
                player={matchView.topPlayer}
                captured={matchView.captured}
                clocks={activeClocks}
                clocksPaused={clocksPausedForCutscene}
                botThinking={mode === "bot" && botThinking}
              />
            ) : (
              <div className="h-11 px-3 rounded-xl surface-nested flex items-center justify-between text-xs font-mono-num">
                <span className="font-semibold">Sequence Lab</span>
                <span className="text-sub">Fullscreen Preview</span>
              </div>
            )}
          </div>
        )}

        {/* Main Responsive Board + Sidebar Layout */}
        <main
          key="gambit-main"
          className={
            isFullscreen
              ? "flex-1 w-full flex items-center justify-center min-h-0"
              : "grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_356px] gap-2 lg:gap-5 items-start lg:pb-10"
          }
        >
          {/* Mobile Active Match Top Opponent Bar (lg:hidden, above board) */}
          {!isFullscreen && isActiveMatch && (
            <div
              className={`lg:hidden px-2.5 sm:px-0 w-full max-w-[min(100vw,calc(100dvh-230px))] mx-auto transition-opacity duration-200 ${
                activeCutscene ? "opacity-15 pointer-events-none" : "opacity-100"
              }`}
            >
              <MobilePlayerBar
                player={matchView.topPlayer}
                captured={matchView.captured}
                clocks={activeClocks}
                clocksPaused={clocksPausedForCutscene}
                botThinking={mode === "bot" && botThinking}
                activeReaction={visibleReaction}
              />
            </div>
          )}

          {/* Persistent Board Stage (ChessScene + instant 2D<->3D Board2D + KillFeedOverlay) */}
          <section
            key="board-stage"
            className={boardStageClassName}
            style={stageShakeStyle}
          >
            <div className="absolute inset-0">
              {shouldMountScene && (
                <ChessScene
                  fen={activeFen}
                  orientation={orientation}
                  theme={activeTheme}
                  cameraMode={cameraMode}
                  cameraResetNonce={cameraResetNonce}
                  quality={quality}
                  interactive={canInteractBoard}
                  paused={scenePaused}
                  selectedSquare={selectedSquare}
                  legalTargets={legalTargets}
                  lastMove={activeLastMove}
                  checkSquare={activeCheckSquare}
                  premove={premove}
                  canPremove={canPremove}
                  myColor={myColor}
                  onCancelPremove={handleCancelPremove}
                  activeCutscene={activeCutscene}
                  skipCutsceneNonce={skipCutsceneNonce}
                  userSlowMo={userSlowMo}
                  onSquareClick={handleSquareClick}
                  onCutsceneComplete={handleCutsceneComplete}
                  onHudCue={handleHudCue}
                  onPlaySfx={handlePlaySfx}
                  onMoodChange={setCutsceneMood}
                  captureFnRef={captureCanvasRef}
                />
              )}
            </div>

            {cameraMode === "2d" && (
              <div
                className={`absolute inset-0 z-10 ${
                  isFullscreen ? "p-0" : "p-0 lg:p-3"
                } transition-opacity duration-[60ms] ${
                  activeCutscene
                    ? "opacity-0 pointer-events-none"
                    : "opacity-100"
                }`}
                style={{ backgroundColor: "var(--sub-alt-color)" }}
              >
                <div
                  className="w-full h-full flex items-center justify-center"
                  style={{ containerType: "size" }}
                >
                  <div
                    className="rounded-none sm:rounded-xl overflow-hidden"
                    style={{
                      width: "min(100cqw, 100cqh)",
                      height: "min(100cqw, 100cqh)",
                    }}
                  >
                    <Board2D
                      fen={activeFen}
                      orientation={orientation}
                      theme={activeTheme}
                      interactive={canInteractBoard}
                      selectedSquare={selectedSquare}
                      legalTargets={legalTargets}
                      lastMove={activeLastMove}
                      checkSquare={activeCheckSquare}
                      premove={premove}
                      canPremove={canPremove}
                      myColor={myColor}
                      onCancelPremove={handleCancelPremove}
                      onSquareClick={handleSquareClick}
                      onMoveDrop={handleMoveDrop}
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Cutscene-only HUD overlay (zero blur, pure GPU transform/opacity) */}
            <KillFeedOverlay
              activeCutscene={activeCutscene}
              hudCues={hudCues}
              onSkip={handleSkipCutscene}
              slowMoActive={userSlowMo}
              onSlowMoChange={setUserSlowMo}
              onSnapshot={handleShareSnapshot}
              reelProgress={
                highlightReel
                  ? {
                      current: highlightReel.index + 1,
                      total: highlightReel.clips.length,
                    }
                  : null
              }
              onStopReel={highlightReel ? handleStopReel : undefined}
            />

            {/* Discreet status pill when idle in 3D mode — crisp translucent surface, ZERO backdrop-filter */}
            {!activeCutscene && !isFullscreen && cameraMode === "3d" && (
              <div className="hidden lg:block pointer-events-none absolute bottom-3.5 left-3.5 z-20">
                <div
                  className="surface-pill-solid inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-[11px] font-mono-num font-medium"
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

          {/* Mobile Active Match Bottom Your Bar + Compact Action Bar (lg:hidden) */}
          {!isFullscreen && isActiveMatch && (
            <div
              className={`lg:hidden px-2.5 sm:px-0 w-full max-w-[min(100vw,calc(100dvh-230px))] mx-auto space-y-1.5 transition-opacity duration-200 ${
                activeCutscene ? "opacity-15 pointer-events-none" : "opacity-100"
              }`}
            >
              <MobilePlayerBar
                player={matchView.bottomPlayer}
                captured={matchView.captured}
                clocks={activeClocks}
                clocksPaused={clocksPausedForCutscene}
                activeReaction={visibleReaction}
              />
              <MobileMatchActionBar
                mode={mode as Exclude<GameMode, "lab">}
                status={matchView.status}
                moveCount={matchView.moves.length}
                roomCode={room?.code}
                myRole={myRole}
                spectatorCount={room?.spectatorCount ?? 0}
                transportStatus={transportStatus}
                copiedLink={copiedLink}
                onCopyLink={handleCopyRoomLink}
                drawOfferBy={room?.drawOfferBy}
                rematchOfferBy={room?.rematchOfferBy}
                onOfferDraw={handleOfferDraw}
                onAcceptDraw={handleAcceptDraw}
                onDeclineDraw={handleDeclineDraw}
                onSendReaction={handleSendReaction}
                botDifficulty={botDifficulty}
                autoFlipLocal={autoFlipLocal}
                onToggleAutoFlipLocal={handleToggleAutoFlipLocal}
                onOpenDrawer={handleOpenDrawer}
                onFlipBoard={handleFlipBoard}
                onResign={handleResign}
                onRematch={handleRematch}
              />
            </div>
          )}

          {/* Right Frosted-Glass Sidebar (Desktop always; Mobile only for Lobby & Lab) */}
          {!isFullscreen && (
            <aside
              className={`w-full space-y-4 ${
                isActiveMatch ? "hidden lg:block" : "block"
              }`}
            >
              {mode === "lab" ? (
                <KillLabPanel
                  isPlaying={Boolean(activeCutscene)}
                  onTrigger={handleTriggerLab}
                  onSkip={handleSkipCutscene}
                  onSnapshot={handleShareSnapshot}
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
                  clocks={activeClocks}
                  clocksPausedForCutscene={clocksPausedForCutscene}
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
                  activeReaction={visibleReaction}
                  onSendReaction={handleSendReaction}
                  botDifficulty={botDifficulty}
                  botThinking={botThinking}
                  playerColorBot={playerColorBot}
                  onChangeBotDifficulty={handleChangeBotDifficulty}
                  onChangeBotColor={handleChangeBotColor}
                  autoFlipLocal={autoFlipLocal}
                  onToggleAutoFlipLocal={handleToggleAutoFlipLocal}
                  onFlipBoard={handleFlipBoard}
                  onResign={handleResign}
                  onRematch={handleRematch}
                />
              )}
            </aside>
          )}
        </main>

        {/* Fullscreen Bottom Your Strip + Sleek Control Bar */}
        {isFullscreen && (
          <div className="w-full flex flex-col items-center gap-1 shrink-0">
            {mode !== "lab" && (
              <div className="w-full max-w-[min(100vw,calc(100dvh-152px))]">
                <MobilePlayerBar
                  player={matchView.bottomPlayer}
                  captured={matchView.captured}
                  clocks={activeClocks}
                  clocksPaused={clocksPausedForCutscene}
                />
              </div>
            )}
            <FullscreenControlBar
              mode={mode}
              status={matchView.status}
              moveCount={matchView.moves.length}
              cameraMode={cameraMode}
              muted={muted}
              myRole={myRole}
              drawOfferBy={room?.drawOfferBy}
              rematchOfferBy={room?.rematchOfferBy}
              onExitFullscreen={exitFullscreen}
              onToggleCameraMode={handleToggleCameraMode}
              onToggleMute={handleToggleMute}
              onFlipBoard={handleFlipBoard}
              onOpenDrawer={handleOpenDrawer}
              onOfferDraw={handleOfferDraw}
              onResign={handleResign}
              onRematch={handleRematch}
            />
          </div>
        )}
      </div>

      {/* Pinned Mobile Bottom Navigation Bar (lg:hidden, hidden in Fullscreen) */}
      {!isFullscreen && (
        <MobileBottomNav
          mode={mode}
          onSelectMode={handleSelectMode}
          className={
            activeCutscene ? "opacity-15 pointer-events-none" : "opacity-100"
          }
        />
      )}

      {/* Slide-Up Moves & Room Drawer (GPU transform, z-[45], works in Mobile & Fullscreen) */}
      {mode !== "lab" && (
        <MovesRoomDrawer
          open={drawerOpen}
          onClose={handleCloseDrawer}
          mode={mode}
          status={matchView.status}
          moves={matchView.moves}
          sessionScore={matchView.sessionScore}
          scoreLeftLabel={matchView.scoreLeftLabel}
          scoreRightLabel={matchView.scoreRightLabel}
          scoreLeftVal={matchView.scoreLeftVal}
          scoreRightVal={matchView.scoreRightVal}
          myName={matchView.bottomPlayer.name}
          canRenameMe={Boolean(matchView.bottomPlayer.isMe)}
          roomCode={room?.code}
          myRole={myRole}
          spectatorCount={room?.spectatorCount ?? 0}
          copiedLink={copiedLink}
          onCopyLink={handleCopyRoomLink}
          onLeaveRoom={handleLeaveRoom}
          onRenameMe={handleRenameOnline}
          drawOfferBy={room?.drawOfferBy}
          rematchOfferBy={room?.rematchOfferBy}
          onAcceptDraw={handleAcceptDraw}
          onDeclineDraw={handleDeclineDraw}
          botDifficulty={botDifficulty}
          playerColorBot={playerColorBot}
          onChangeBotDifficulty={handleChangeBotDifficulty}
          onChangeBotColor={handleChangeBotColor}
          autoFlipLocal={autoFlipLocal}
          onToggleAutoFlipLocal={handleToggleAutoFlipLocal}
          onRematch={handleRematch}
        />
      )}

      {/* Modals — Dynamically code-split & mounted only when open; stacked at z-50 above Fullscreen & Drawer */}
      <div className="relative z-50">
        {themeModalOpen && (
          <ThemeSwitcherModal
            open={themeModalOpen}
            currentTheme={committedTheme}
            favorites={favoriteThemes}
            onPreviewTheme={handlePreviewTheme}
            onRevertPreview={handleRevertThemePreview}
            onSelectTheme={handleSelectTheme}
            onToggleFavorite={handleToggleFavoriteTheme}
            onClose={handleCloseThemeModal}
          />
        )}

        {cmdOpen && (
          <CommandPalette
            open={cmdOpen}
            onClose={handleCloseCmd}
            activeMode={mode}
            currentTheme={committedTheme}
            favoriteThemes={favoriteThemes}
            onPreviewTheme={handlePreviewTheme}
            onRevertThemePreview={handleRevertThemePreview}
            onSelectTheme={handleSelectTheme}
            cameraMode={cameraMode}
            isFullscreen={isFullscreen}
            onToggleCameraMode={handleToggleCameraMode}
            onToggleFullscreen={toggleFullscreen}
            onResetCamera={handleResetCamera}
            onFlipBoard={handleFlipBoard}
            muted={muted}
            volume={volume}
            audioIntensity={audioIntensity}
            onToggleMute={handleToggleMute}
            onSetVolume={handleChangeVolume}
            onToggleAudioIntensity={handleToggleAudioIntensity}
            onSelectMode={handleSelectMode}
            onQuickCreateOnline={handleQuickCreateOnline}
            onQuickStartBot={handleQuickStartBot}
            onOpenSettings={handleOpenSettings}
            onResetLoadoutRandom={handleResetLoadoutRandom}
            zenMode={zenMode}
            onToggleZenMode={handleToggleZenMode}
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
        )}

        {settingsOpen && (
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
            zenMode={zenMode}
            onToggleZenMode={handleToggleZenMode}
            onClose={handleCloseSettings}
          />
        )}

        <PromotionModal
          open={Boolean(pendingPromotion)}
          color={pendingPromotion?.color ?? "w"}
          onSelect={handleSelectPromotion}
          onCancel={handleCancelPromotion}
        />

        {resultModalOpen && mode !== "lab" && (
          <MatchResultModal
            open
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
            highlightCount={matchHighlights.length}
            onWatchHighlights={handleWatchHighlights}
            onShareCard={handleShareSnapshot}
            onRematch={handleRematch}
            onClose={handleCloseResultModal}
          />
        )}
      </div>

      {/* Discreet Toast Pill */}
      {toast && (
        <div
          className={`fixed left-1/2 -translate-x-1/2 z-[60] pointer-events-none ${
            isFullscreen
              ? "bottom-16"
              : "bottom-[calc(64px+env(safe-area-inset-bottom))] lg:bottom-5"
          }`}
        >
          <div
            className="surface-elevated rounded-full px-4 py-2 text-xs font-mono-num whitespace-nowrap"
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
