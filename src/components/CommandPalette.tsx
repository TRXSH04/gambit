"use client";

import React, {
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ArrowLeft,
  Bot,
  Camera,
  ChevronRight,
  Copy,
  Flag,
  FlipVertical2,
  FlaskConical,
  Handshake,
  Maximize2,
  Minimize2,
  Palette,
  Play,
  RotateCcw,
  Search,
  Shuffle,
  Sliders,
  Sparkles,
  Users,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  ALL_THEMES,
  searchThemes,
  type ThemeDefinition,
} from "@/themes/themeEngine";
import type { BotDifficulty, GameMode } from "@/types/chess";
import {
  ALL_KILL_IDS,
  KILL_CATALOG,
  type AudioIntensityMode,
  type KillId,
} from "@/types/kill";
import type { CameraMode } from "./uiHelpers";

type SubMenu =
  | "root"
  | "theme"
  | "mode"
  | "camera"
  | "audio"
  | "finishers"
  | "match"
  | "lab";

interface CommandItem {
  id: string;
  group?: string;
  label: string;
  searchText: string;
  hint?: string;
  icon?: React.ReactNode;
  hasChildren?: boolean;
  themePreview?: ThemeDefinition;
  action: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  activeMode: GameMode;
  currentTheme: ThemeDefinition;
  favoriteThemes: Set<string>;
  onPreviewTheme: (theme: ThemeDefinition) => void;
  onRevertThemePreview: () => void;
  onSelectTheme: (theme: ThemeDefinition) => void;
  cameraMode: CameraMode;
  isFullscreen: boolean;
  onToggleCameraMode: () => void;
  onToggleFullscreen: () => void;
  onResetCamera: () => void;
  onFlipBoard: () => void;
  muted: boolean;
  volume: number;
  audioIntensity: AudioIntensityMode;
  onToggleMute: () => void;
  onSetVolume: (v: number) => void;
  onToggleAudioIntensity: () => void;
  onSelectMode: (mode: GameMode) => void;
  onQuickCreateOnline: () => void;
  onQuickStartBot: (difficulty: BotDifficulty) => void;
  onOpenSettings: () => void;
  onResetLoadoutRandom: () => void;
  zenMode: boolean;
  onToggleZenMode: () => void;
  hasOnlineRoom: boolean;
  isMatchActive: boolean;
  isMatchEnded: boolean;
  onCopyRoomLink: () => void;
  onOfferDraw: () => void;
  onResign: () => void;
  onRematch: () => void;
  onTriggerLabKill: (killId: KillId) => void;
}

function scoreTokens(haystack: string, query: string): number {
  const tokens = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return 1;
  const lower = haystack.toLowerCase();
  let score = 0;
  for (const tok of tokens) {
    const idx = lower.indexOf(tok);
    if (idx === -1) return 0;
    score += idx === 0 ? 12 : idx < 10 ? 6 : 2;
  }
  return score;
}

export const CommandPalette = React.memo(function CommandPalette({
  open,
  onClose,
  activeMode,
  currentTheme,
  favoriteThemes,
  onPreviewTheme,
  onRevertThemePreview,
  onSelectTheme,
  cameraMode,
  isFullscreen,
  onToggleCameraMode,
  onToggleFullscreen,
  onResetCamera,
  onFlipBoard,
  muted,
  volume,
  audioIntensity,
  onToggleMute,
  onSetVolume,
  onToggleAudioIntensity,
  onSelectMode,
  onQuickCreateOnline,
  onQuickStartBot,
  onOpenSettings,
  onResetLoadoutRandom,
  zenMode,
  onToggleZenMode,
  hasOnlineRoom,
  isMatchActive,
  isMatchEnded,
  onCopyRoomLink,
  onOfferDraw,
  onResign,
  onRematch,
  onTriggerLabKill,
}: CommandPaletteProps) {
  const [menu, setMenu] = useState<SubMenu>("root");
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const deferredQuery = useDeferredValue(query);

  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const wasOpenRef = useRef(false);
  const onCloseRef = useRef(onClose);
  const onPreviewThemeRef = useRef(onPreviewTheme);
  const onRevertThemePreviewRef = useRef(onRevertThemePreview);

  onCloseRef.current = onClose;
  onPreviewThemeRef.current = onPreviewTheme;
  onRevertThemePreviewRef.current = onRevertThemePreview;

  useEffect(() => {
    const justOpened = open && !wasOpenRef.current;
    const justClosed = !open && wasOpenRef.current;
    wasOpenRef.current = open;

    if (justOpened) {
      setMenu("root");
      setQuery("");
      setSelectedIndex(0);
      const raf = requestAnimationFrame(() => inputRef.current?.focus());
      return () => cancelAnimationFrame(raf);
    }
    if (justClosed) {
      onRevertThemePreviewRef.current();
    }
  }, [open]);

  const orderedThemes = useMemo(() => {
    return [...ALL_THEMES].sort((a, b) => {
      if (a.name === "neutral_glass") return -1;
      if (b.name === "neutral_glass") return 1;
      const aFav = favoriteThemes.has(a.name) ? 0 : 1;
      const bFav = favoriteThemes.has(b.name) ? 0 : 1;
      return aFav - bFav;
    });
  }, [favoriteThemes]);

  const themeCommands: CommandItem[] = useMemo(() => {
    return orderedThemes.map((t) => {
      const isFav = favoriteThemes.has(t.name);
      const isActive = t.name === currentTheme.name;
      return {
        id: `theme-${t.name}`,
        group: "Theme",
        label: isFav ? `★ ${t.label}` : t.label,
        searchText: `theme ${t.label} ${t.name} ${t.isLight ? "light" : "dark"}${
          isFav ? " favorite" : ""
        }`,
        hint: isActive ? "active" : t.isLight ? "light" : "dark",
        themePreview: t,
        action: () => {
          onSelectTheme(t);
          onClose();
        },
      };
    });
  }, [orderedThemes, favoriteThemes, currentTheme.name, onSelectTheme, onClose]);

  const modeCommands: CommandItem[] = useMemo(
    () => [
      {
        id: "mode-create-online",
        group: "Play",
        label: "Create Online Room",
        searchText: "create online room multiplayer friend invite link play",
        hint: "5+0",
        icon: <Play className="w-3.5 h-3.5" />,
        action: () => {
          onClose();
          onQuickCreateOnline();
        },
      },
      {
        id: "mode-join-online",
        group: "Play",
        label: "Join Online Room",
        searchText: "join online room code lobby play",
        icon: <Play className="w-3.5 h-3.5" />,
        action: () => {
          onSelectMode("play");
          onClose();
        },
      },
      {
        id: "mode-bot-easy",
        group: "Play",
        label: "Play vs Bot — Easy",
        searchText: "bot ai computer easy solo chess",
        icon: <Bot className="w-3.5 h-3.5" />,
        action: () => {
          onClose();
          onQuickStartBot("easy");
        },
      },
      {
        id: "mode-bot-medium",
        group: "Play",
        label: "Play vs Bot — Medium",
        searchText: "bot ai computer medium solo chess",
        icon: <Bot className="w-3.5 h-3.5" />,
        action: () => {
          onClose();
          onQuickStartBot("medium");
        },
      },
      {
        id: "mode-bot-hard",
        group: "Play",
        label: "Play vs Bot — Hard",
        searchText: "bot ai computer hard solo chess",
        icon: <Bot className="w-3.5 h-3.5" />,
        action: () => {
          onClose();
          onQuickStartBot("hard");
        },
      },
      {
        id: "mode-local",
        group: "Play",
        label: "Local Pass-and-Play",
        searchText: "local pass and play two player offline board",
        icon: <Users className="w-3.5 h-3.5" />,
        action: () => {
          onSelectMode("local");
          onClose();
        },
      },
      {
        id: "mode-lab",
        group: "Play",
        label: "Open Lab",
        searchText: "lab sandbox kill preview animations",
        icon: <FlaskConical className="w-3.5 h-3.5" />,
        action: () => {
          onSelectMode("lab");
          onClose();
        },
      },
    ],
    [onClose, onQuickCreateOnline, onQuickStartBot, onSelectMode]
  );

  const cameraCommands: CommandItem[] = useMemo(
    () => [
      {
        id: "cam-toggle-2d-3d",
        group: "Camera",
        label:
          cameraMode === "3d"
            ? "Switch to 2D Top-Down Camera"
            : "Switch to 3D Angled Camera",
        searchText: "camera toggle 2d 3d top down overhead perspective angle",
        hint: cameraMode.toUpperCase(),
        icon: <Camera className="w-3.5 h-3.5" />,
        action: () => {
          onToggleCameraMode();
          onClose();
        },
      },
      {
        id: "cam-fullscreen",
        group: "Camera",
        label: isFullscreen
          ? "Exit Fullscreen Mode"
          : "Enter Fullscreen Mode",
        searchText:
          "fullscreen toggle maximize minimize expand zen focus board screen",
        hint: isFullscreen ? "on" : "off",
        icon: isFullscreen ? (
          <Minimize2 className="w-3.5 h-3.5" />
        ) : (
          <Maximize2 className="w-3.5 h-3.5" />
        ),
        action: () => {
          onToggleFullscreen();
          onClose();
        },
      },
      {
        id: "cam-reset",
        group: "Camera",
        label: "Reset Camera",
        searchText: "camera reset view orbit center",
        icon: <RotateCcw className="w-3.5 h-3.5" />,
        action: () => {
          onResetCamera();
          onClose();
        },
      },
      {
        id: "board-flip",
        group: "Camera",
        label: "Flip Board",
        searchText: "flip board orientation rotate side white black",
        icon: <FlipVertical2 className="w-3.5 h-3.5" />,
        action: () => {
          onFlipBoard();
          onClose();
        },
      },
    ],
    [
      cameraMode,
      isFullscreen,
      onToggleCameraMode,
      onToggleFullscreen,
      onResetCamera,
      onFlipBoard,
      onClose,
    ]
  );

  const audioCommands: CommandItem[] = useMemo(
    () => [
      {
        id: "audio-mute",
        group: "Audio",
        label: muted ? "Unmute Audio" : "Mute Audio",
        searchText: "audio sound mute unmute silence",
        hint: muted ? "muted" : `${Math.round(volume * 100)}%`,
        icon: muted ? (
          <VolumeX className="w-3.5 h-3.5" />
        ) : (
          <Volume2 className="w-3.5 h-3.5" />
        ),
        action: () => {
          onToggleMute();
          onClose();
        },
      },
      {
        id: "audio-intensity",
        group: "Audio",
        label:
          audioIntensity === "unhinged"
            ? "Audio Impact: Switch to Balanced"
            : "Audio Impact: Switch to Unhinged",
        searchText:
          "audio sound impact intensity unhinged balanced loudness bass dsp",
        hint: audioIntensity,
        icon: <Sliders className="w-3.5 h-3.5" />,
        action: () => {
          onToggleAudioIntensity();
          onClose();
        },
      },
      {
        id: "audio-25",
        group: "Audio",
        label: "Volume: 25%",
        searchText: "audio sound volume 25 low quiet",
        icon: <Volume2 className="w-3.5 h-3.5" />,
        action: () => {
          onSetVolume(0.25);
          onClose();
        },
      },
      {
        id: "audio-50",
        group: "Audio",
        label: "Volume: 50%",
        searchText: "audio sound volume 50 medium",
        icon: <Volume2 className="w-3.5 h-3.5" />,
        action: () => {
          onSetVolume(0.5);
          onClose();
        },
      },
      {
        id: "audio-100",
        group: "Audio",
        label: "Volume: 100%",
        searchText: "audio sound volume 100 full max loud",
        icon: <Volume2 className="w-3.5 h-3.5" />,
        action: () => {
          onSetVolume(1);
          onClose();
        },
      },
    ],
    [
      muted,
      volume,
      audioIntensity,
      onToggleMute,
      onSetVolume,
      onToggleAudioIntensity,
      onClose,
    ]
  );

  const finisherCommands: CommandItem[] = useMemo(
    () => [
      {
        id: "fin-open",
        group: "Preferences",
        label: "Open Finisher Loadout & Preferences",
        searchText: "finisher loadout settings preferences capture sequences",
        icon: <Sliders className="w-3.5 h-3.5" />,
        action: () => {
          onClose();
          onOpenSettings();
        },
      },
      {
        id: "fin-zen",
        group: "Preferences",
        label: zenMode
          ? "Disable Zen Mode (Enable Capture Sequences)"
          : "Enable Zen Mode (Pure Quiet Chess)",
        searchText: "zen mode pure chess quiet disable cutscenes sequences",
        hint: zenMode ? "on" : "off",
        icon: <Sparkles className="w-3.5 h-3.5" />,
        action: () => {
          onToggleZenMode();
          onClose();
        },
      },
      {
        id: "fin-random",
        group: "Preferences",
        label: "Set All Finishers to Random",
        searchText: "finisher loadout random reset all",
        icon: <Shuffle className="w-3.5 h-3.5" />,
        action: () => {
          onResetLoadoutRandom();
          onClose();
        },
      },
    ],
    [onClose, onOpenSettings, onResetLoadoutRandom, zenMode, onToggleZenMode]
  );

  const matchCommands: CommandItem[] = useMemo(() => {
    const items: CommandItem[] = [];
    if (hasOnlineRoom) {
      items.push({
        id: "match-copy-link",
        group: "Match",
        label: "Copy Room Link",
        searchText: "copy room link invite url share friend",
        icon: <Copy className="w-3.5 h-3.5" />,
        action: () => {
          onCopyRoomLink();
          onClose();
        },
      });
    }
    if (isMatchActive) {
      items.push(
        {
          id: "match-draw",
          group: "Match",
          label: "Offer Draw",
          searchText: "offer draw tie match",
          icon: <Handshake className="w-3.5 h-3.5" />,
          action: () => {
            onOfferDraw();
            onClose();
          },
        },
        {
          id: "match-resign",
          group: "Match",
          label: "Resign Match",
          searchText: "resign forfeit surrender match",
          icon: <Flag className="w-3.5 h-3.5" />,
          action: () => {
            onResign();
            onClose();
          },
        }
      );
    }
    if (isMatchEnded || activeMode === "bot" || activeMode === "local") {
      items.push({
        id: "match-rematch",
        group: "Match",
        label: "Rematch / New Game",
        searchText: "rematch new game restart match",
        icon: <RotateCcw className="w-3.5 h-3.5" />,
        action: () => {
          onRematch();
          onClose();
        },
      });
    }
    return items;
  }, [
    hasOnlineRoom,
    isMatchActive,
    isMatchEnded,
    activeMode,
    onCopyRoomLink,
    onOfferDraw,
    onResign,
    onRematch,
    onClose,
  ]);

  const labCommands: CommandItem[] = useMemo(
    () =>
      ALL_KILL_IDS.map((killId) => {
        const meta = KILL_CATALOG[killId];
        return {
          id: `lab-${killId}`,
          group: "Lab",
          label: meta.name,
          searchText: `lab trigger kill animation ${meta.name} ${killId} ${meta.piece} ${meta.feedVerb}`,
          hint: `${meta.durationSec.toFixed(1)}s`,
          icon: <Sparkles className="w-3.5 h-3.5" />,
          action: () => {
            onTriggerLabKill(killId);
            onClose();
          },
        };
      }),
    [onTriggerLabKill, onClose]
  );

  const rootMenuCommands: CommandItem[] = useMemo(
    () => [
      {
        id: "cat-theme",
        label: "Theme...",
        searchText: "theme colors palette monkeytype",
        hint: currentTheme.label,
        icon: <Palette className="w-3.5 h-3.5" />,
        hasChildren: true,
        action: () => {
          setMenu("theme");
          setQuery("");
          setSelectedIndex(0);
        },
      },
      {
        id: "cat-mode",
        label: "Play / Mode...",
        searchText: "play mode online room bot local lab",
        hint: activeMode,
        icon: <Play className="w-3.5 h-3.5" />,
        hasChildren: true,
        action: () => {
          setMenu("mode");
          setQuery("");
          setSelectedIndex(0);
        },
      },
      {
        id: "cat-camera",
        label: "Camera & Board...",
        searchText: "camera 2d 3d reset flip board fullscreen",
        hint: isFullscreen ? "fullscreen" : cameraMode.toUpperCase(),
        icon: <Camera className="w-3.5 h-3.5" />,
        hasChildren: true,
        action: () => {
          setMenu("camera");
          setQuery("");
          setSelectedIndex(0);
        },
      },
      {
        id: "cat-audio",
        label: "Audio...",
        searchText: "audio sound volume mute impact unhinged balanced",
        hint: muted
          ? "muted"
          : `${Math.round(volume * 100)}% · ${audioIntensity}`,
        icon: muted ? (
          <VolumeX className="w-3.5 h-3.5" />
        ) : (
          <Volume2 className="w-3.5 h-3.5" />
        ),
        hasChildren: true,
        action: () => {
          setMenu("audio");
          setQuery("");
          setSelectedIndex(0);
        },
      },
      {
        id: "cat-finishers",
        label: "Preferences & Loadout...",
        searchText: "finishers loadout preferences settings",
        icon: <Sliders className="w-3.5 h-3.5" />,
        hasChildren: true,
        action: () => {
          setMenu("finishers");
          setQuery("");
          setSelectedIndex(0);
        },
      },
      ...(matchCommands.length > 0
        ? [
            {
              id: "cat-match",
              label: "Match...",
              searchText: "match copy link draw resign rematch",
              hint: `${matchCommands.length} actions`,
              icon: <Flag className="w-3.5 h-3.5" />,
              hasChildren: true,
              action: () => {
                setMenu("match");
                setQuery("");
                setSelectedIndex(0);
              },
            } as CommandItem,
          ]
        : []),
      {
        id: "cat-lab",
        label: "Lab Quick-Trigger...",
        searchText: "lab quick trigger animation preview",
        hint: "24 items",
        icon: <FlaskConical className="w-3.5 h-3.5" />,
        hasChildren: true,
        action: () => {
          setMenu("lab");
          setQuery("");
          setSelectedIndex(0);
        },
      },
    ],
    [
      currentTheme.label,
      activeMode,
      cameraMode,
      isFullscreen,
      muted,
      volume,
      audioIntensity,
      matchCommands.length,
    ]
  );

  const filtered = useMemo(() => {
    const q = deferredQuery.trim();
    if (menu === "theme") {
      if (!q) return themeCommands;
      const matched = searchThemes(q, "all", favoriteThemes);
      const allowed = new Set(matched.map((t) => t.name));
      const orderMap = new Map(matched.map((t, i) => [t.name, i]));
      return themeCommands
        .filter((c) => c.themePreview && allowed.has(c.themePreview.name))
        .sort(
          (a, b) =>
            (orderMap.get(a.themePreview!.name) ?? 999) -
            (orderMap.get(b.themePreview!.name) ?? 999)
        );
    }

    const filterList = (list: CommandItem[]) => {
      if (!q) return list;
      return list
        .map((item) => ({ item, score: scoreTokens(item.searchText, q) }))
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score)
        .map((x) => x.item);
    };

    if (menu === "mode") return filterList(modeCommands);
    if (menu === "camera") return filterList(cameraCommands);
    if (menu === "audio") return filterList(audioCommands);
    if (menu === "finishers") return filterList(finisherCommands);
    if (menu === "match") return filterList(matchCommands);
    if (menu === "lab") return filterList(labCommands);

    if (!q) return rootMenuCommands;

    const allFlat: CommandItem[] = [
      ...modeCommands,
      ...cameraCommands,
      ...audioCommands,
      ...finisherCommands,
      ...matchCommands,
      ...labCommands,
      ...themeCommands,
    ];

    return allFlat
      .map((item) => ({ item, score: scoreTokens(item.searchText, q) }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 60)
      .map((x) => x.item);
  }, [
    menu,
    deferredQuery,
    favoriteThemes,
    rootMenuCommands,
    themeCommands,
    modeCommands,
    cameraCommands,
    audioCommands,
    finisherCommands,
    matchCommands,
    labCommands,
  ]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [deferredQuery, menu]);

  // Live theme preview as the user arrows or hovers over any theme item
  useEffect(() => {
    if (!open) return;
    const item = filtered[selectedIndex];
    if (item?.themePreview) {
      onPreviewThemeRef.current(item.themePreview);
    } else {
      onRevertThemePreviewRef.current();
    }
  }, [open, selectedIndex, filtered]);

  useEffect(() => {
    const container = listRef.current;
    if (!container) return;
    const activeEl = container.querySelector<HTMLElement>(
      `[data-cmd-idx="${selectedIndex}"]`
    );
    activeEl?.scrollIntoView({ block: "nearest" });
  }, [selectedIndex]);

  if (!open) return null;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onRevertThemePreviewRef.current();
      if (menu !== "root") {
        setMenu("root");
        setQuery("");
        setSelectedIndex(0);
      } else {
        onCloseRef.current();
      }
      return;
    }

    if (e.key === "ArrowDown" || (e.key === "Tab" && !e.shiftKey)) {
      e.preventDefault();
      setSelectedIndex((prev) =>
        filtered.length > 0 ? (prev + 1) % filtered.length : 0
      );
      return;
    }

    if (e.key === "ArrowUp" || (e.key === "Tab" && e.shiftKey)) {
      e.preventDefault();
      setSelectedIndex((prev) =>
        filtered.length > 0
          ? (prev - 1 + filtered.length) % filtered.length
          : 0
      );
      return;
    }

    if (e.key === "Enter") {
      e.preventDefault();
      filtered[selectedIndex]?.action();
      return;
    }

    if (e.key === "Backspace" && query === "" && menu !== "root") {
      e.preventDefault();
      onRevertThemePreview();
      setMenu("root");
      setSelectedIndex(0);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4"
      style={{ backgroundColor: "rgba(0, 0, 0, 0.52)" }}
      onClick={() => {
        onRevertThemePreview();
        onClose();
      }}
    >
      <div
        className="anim-modal-in surface-elevated w-full max-w-xl rounded-3xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b">
          {menu !== "root" ? (
            <button
              type="button"
              onClick={() => {
                onRevertThemePreview();
                setMenu("root");
                setQuery("");
                setSelectedIndex(0);
                inputRef.current?.focus();
              }}
              className="text-sub hover:text-main transition-colors"
              aria-label="Back to root menu"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          ) : (
            <Search className="w-4 h-4 text-sub shrink-0" />
          )}

          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              menu === "root"
                ? "Search commands, 188 themes, camera, modes..."
                : `Search ${menu}...`
            }
            className="w-full bg-transparent outline-none text-base sm:text-sm font-mono-num placeholder:opacity-50"
            style={{ color: "var(--text-color)" }}
          />

          <span className="text-[11px] font-mono-num text-sub shrink-0 hidden sm:inline">
            esc
          </span>
        </div>

        <div
          ref={listRef}
          className="max-h-[56vh] overflow-y-auto p-1.5 space-y-0.5"
          role="listbox"
        >
          {filtered.length === 0 ? (
            <div className="px-4 py-8 text-center text-sm text-sub font-mono-num">
              Nothing found
            </div>
          ) : (
            filtered.map((item, idx) => {
              const isSelected = idx === selectedIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-cmd-idx={idx}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => item.action()}
                  className="w-full flex items-center justify-between gap-3 px-3.5 py-2 rounded-2xl text-left text-sm transition-colors duration-75"
                  style={{
                    backgroundColor: isSelected
                      ? "var(--text-color)"
                      : "transparent",
                    color: isSelected ? "var(--bg-color)" : "var(--sub-color)",
                  }}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {item.icon && (
                      <span
                        className="shrink-0"
                        style={{
                          color: isSelected
                            ? "var(--bg-color)"
                            : "var(--sub-color)",
                        }}
                      >
                        {item.icon}
                      </span>
                    )}
                    {item.group && menu === "root" && query.trim() !== "" && (
                      <span
                        className="text-xs font-mono-num opacity-70 shrink-0"
                        style={{
                          color: isSelected
                            ? "var(--bg-color)"
                            : "var(--sub-color)",
                        }}
                      >
                        {item.group} &gt;
                      </span>
                    )}
                    <span
                      className="truncate font-mono-num text-xs sm:text-sm"
                      style={{
                        color: isSelected
                          ? "var(--bg-color)"
                          : "var(--text-color)",
                      }}
                    >
                      {item.label}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {item.themePreview && (
                      <span
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full"
                        style={{
                          backgroundColor: item.themePreview.bgColor,
                          border: "1px solid rgba(128,128,128,0.22)",
                        }}
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full"
                          style={{ backgroundColor: item.themePreview.mainColor }}
                        />
                        <span
                          className="w-2.5 h-2.5 rounded-full"
                          style={{ backgroundColor: item.themePreview.subColor }}
                        />
                        <span
                          className="w-2.5 h-2.5 rounded-full"
                          style={{ backgroundColor: item.themePreview.textColor }}
                        />
                      </span>
                    )}
                    {item.hint && (
                      <span
                        className="text-xs font-mono-num"
                        style={{
                          color: isSelected
                            ? "var(--bg-color)"
                            : "var(--sub-color)",
                          opacity: isSelected ? 0.8 : 0.9,
                        }}
                      >
                        {item.hint}
                      </span>
                    )}
                    {item.hasChildren && (
                      <ChevronRight
                        className="w-3.5 h-3.5"
                        style={{
                          color: isSelected
                            ? "var(--bg-color)"
                            : "var(--sub-color)",
                        }}
                      />
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
});
