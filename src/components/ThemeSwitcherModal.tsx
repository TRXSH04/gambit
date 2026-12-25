"use client";

import React, {
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Check, Search, Star, X } from "lucide-react";
import {
  ALL_THEMES,
  searchThemes,
  type ThemeDefinition,
  type ThemeFilter,
} from "@/themes/themeEngine";

interface ThemeSwitcherModalProps {
  open: boolean;
  currentTheme: ThemeDefinition;
  favorites: Set<string>;
  onPreviewTheme: (theme: ThemeDefinition) => void;
  onRevertPreview: () => void;
  onSelectTheme: (theme: ThemeDefinition) => void;
  onToggleFavorite: (themeName: string) => void;
  onClose: () => void;
}

const FILTERS: Array<{ id: ThemeFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "dark", label: "Dark" },
  { id: "light", label: "Light" },
  { id: "favorites", label: "Favorites" },
];

export const ThemeSwitcherModal = React.memo(function ThemeSwitcherModal({
  open,
  currentTheme,
  favorites,
  onPreviewTheme,
  onRevertPreview,
  onSelectTheme,
  onToggleFavorite,
  onClose,
}: ThemeSwitcherModalProps) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ThemeFilter>("all");
  const deferredQuery = useDeferredValue(query);
  const inputRef = useRef<HTMLInputElement>(null);
  const wasOpenRef = useRef(false);
  const onCloseRef = useRef(onClose);
  const onRevertPreviewRef = useRef(onRevertPreview);

  onCloseRef.current = onClose;
  onRevertPreviewRef.current = onRevertPreview;

  useEffect(() => {
    const justOpened = open && !wasOpenRef.current;
    wasOpenRef.current = open;

    if (!open) return;

    let raf = 0;
    if (justOpened) {
      setQuery("");
      raf = requestAnimationFrame(() => inputRef.current?.focus());
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onRevertPreviewRef.current();
        onCloseRef.current();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  const results = useMemo(() => {
    const list = searchThemes(deferredQuery, filter, favorites);
    if (filter === "favorites" || deferredQuery.trim().length > 0) return list;
    // Keep Neutral Glass pinned first, followed by favorites, then alphabetical
    return [...list].sort((a, b) => {
      if (a.name === "neutral_glass") return -1;
      if (b.name === "neutral_glass") return 1;
      const aFav = favorites.has(a.name) ? 0 : 1;
      const bFav = favorites.has(b.name) ? 0 : 1;
      if (aFav !== bFav) return aFav - bFav;
      return 0;
    });
  }, [deferredQuery, filter, favorites]);

  if (!open) return null;

  const handleClose = () => {
    onRevertPreview();
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-start justify-center pt-0 sm:pt-[10vh] px-0 sm:px-4"
      style={{ backgroundColor: "rgba(0, 0, 0, 0.52)" }}
      onClick={handleClose}
    >
      <div
        className="anim-modal-in surface-elevated w-full max-w-2xl rounded-t-3xl sm:rounded-3xl overflow-hidden flex flex-col max-h-[85dvh] sm:max-h-[78vh] pb-[env(safe-area-inset-bottom)] sm:pb-0"
        onClick={(e) => e.stopPropagation()}
        onMouseLeave={onRevertPreview}
      >
        {/* Header + Search */}
        <div className="p-4 sm:p-5 border-b space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold tracking-tight">Themes</h2>
              <p className="text-xs text-sub font-mono-num">
                {ALL_THEMES.length} themes · hover to preview
              </p>
            </div>
            <button
              type="button"
              onClick={handleClose}
              className="pill-btn p-1.5 text-sub hover:text-[color:var(--text-color)]"
              aria-label="Close theme switcher"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="surface-nested flex-1 min-w-[200px] flex items-center gap-2.5 px-3.5 py-2 rounded-full">
              <Search className="w-3.5 h-3.5 text-sub shrink-0" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search 188 themes..."
                className="w-full bg-transparent outline-none text-base sm:text-xs font-mono-num placeholder:opacity-50"
                style={{ color: "var(--text-color)" }}
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="text-sub hover:text-[color:var(--text-color)]"
                  aria-label="Clear search"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1 p-1 rounded-full surface-nested">
              {FILTERS.map((f) => {
                const active = filter === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFilter(f.id)}
                    className="pill-btn px-3 py-1 text-xs font-medium"
                    style={{
                      backgroundColor: active ? "var(--main-color)" : "transparent",
                      color: active ? "var(--bg-color)" : "var(--sub-color)",
                    }}
                  >
                    {f.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Theme Grid */}
        <div className="overflow-y-auto p-3 sm:p-4">
          {results.length === 0 ? (
            <div className="py-12 text-center text-xs font-mono-num text-sub">
              {filter === "favorites"
                ? "No favorite themes yet. Star any theme to pin it here."
                : "No matching themes"}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {results.map((theme) => {
                const isActive = theme.name === currentTheme.name;
                const isFav = favorites.has(theme.name);
                return (
                  <div
                    key={theme.name}
                    onMouseEnter={() => onPreviewTheme(theme)}
                    onClick={() => {
                      onSelectTheme(theme);
                      onClose();
                    }}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onSelectTheme(theme);
                        onClose();
                      }
                    }}
                    className="theme-list-item group flex items-center justify-between gap-2 px-3 py-2 rounded-2xl border transition-colors"
                    style={{
                      backgroundColor: isActive
                        ? "color-mix(in srgb, var(--main-color) 14%, transparent)"
                        : "color-mix(in srgb, var(--bg-color) 38%, transparent)",
                      borderColor: isActive
                        ? "color-mix(in srgb, var(--main-color) 42%, transparent)"
                        : "color-mix(in srgb, var(--sub-color) 12%, transparent)",
                    }}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleFavorite(theme.name);
                        }}
                        className="p-0.5 text-sub hover:text-main transition-colors shrink-0"
                        title={isFav ? "Remove favorite" : "Pin favorite"}
                        aria-label={`Favorite ${theme.label}`}
                      >
                        <Star
                          className="w-3.5 h-3.5"
                          fill={isFav ? "var(--main-color)" : "none"}
                          style={{
                            color: isFav ? "var(--main-color)" : undefined,
                          }}
                        />
                      </button>

                      <span className="text-xs font-mono-num truncate">
                        {theme.label}
                      </span>
                      {isActive && (
                        <Check className="w-3.5 h-3.5 text-main shrink-0" />
                      )}
                    </div>

                    <div
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-full shrink-0 border"
                      style={{
                        backgroundColor: theme.bgColor,
                        borderColor: "rgba(128,128,128,0.22)",
                      }}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: theme.mainColor }}
                      />
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: theme.subColor }}
                      />
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: theme.textColor }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
});
