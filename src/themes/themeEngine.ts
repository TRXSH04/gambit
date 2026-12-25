import type { Board3DPalette, ThemeDefinition, ThemeFilter } from "@/types/theme";
import rawThemes from "./monkeytypeThemes.json";

export type { Board3DPalette, ThemeDefinition, ThemeFilter };

export const NEUTRAL_GLASS_THEME: ThemeDefinition = {
  name: "neutral_glass",
  label: "Neutral Glass",
  bgColor: "#131416",
  subAltColor: "#1c1e22",
  mainColor: "#d4d7de",
  subColor: "#7c828d",
  textColor: "#eceef2",
  errorColor: "#cf6679",
  caretColor: "#d4d7de",
  isLight: false,
};

const STORAGE_THEME_KEY = "gambit.theme";
const STORAGE_THEME_VARS_KEY = "gambit.theme.vars";
const STORAGE_FAVORITES_KEY = "gambit.theme.favorites";

export interface ThemeVarsSnapshot {
  name: string;
  isLight: boolean;
  bgColor: string;
  subAltColor: string;
  mainColor: string;
  subColor: string;
  textColor: string;
  errorColor: string;
  caretColor: string;
}

export const ALL_THEMES: ThemeDefinition[] = (rawThemes as ThemeDefinition[]).length > 0
  ? (rawThemes as ThemeDefinition[])
  : [NEUTRAL_GLASS_THEME];

const THEME_BY_NAME = new Map<string, ThemeDefinition>();
for (const theme of ALL_THEMES) {
  THEME_BY_NAME.set(theme.name, theme);
}
if (!THEME_BY_NAME.has(NEUTRAL_GLASS_THEME.name)) {
  THEME_BY_NAME.set(NEUTRAL_GLASS_THEME.name, NEUTRAL_GLASS_THEME);
}

interface SearchIndexEntry {
  theme: ThemeDefinition;
  nameLower: string;
  labelLower: string;
  compact: string;
  words: string[];
}

const SEARCH_INDEX: SearchIndexEntry[] = ALL_THEMES.map((theme) => {
  const nameLower = theme.name.toLowerCase();
  const labelLower = theme.label.toLowerCase();
  return {
    theme,
    nameLower,
    labelLower,
    compact: labelLower.replace(/[\s_-]+/g, ""),
    words: labelLower.split(/[\s_-]+/).filter(Boolean),
  };
});

// ---------------------------------------------------------------------------
// Fast pure-JS color math helpers (zero allocations beyond small tuples)
// ---------------------------------------------------------------------------

type RGB = [number, number, number];

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function clamp255(v: number): number {
  const r = Math.round(v);
  return r < 0 ? 0 : r > 255 ? 255 : r;
}

function parseHex(hex: string): RGB {
  let clean = hex.trim().replace(/^#/, "");
  if (clean.length === 3) {
    clean = clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2];
  } else if (clean.length >= 6) {
    clean = clean.slice(0, 6);
  } else {
    return [128, 128, 128];
  }
  const n = parseInt(clean, 16);
  if (Number.isNaN(n)) return [128, 128, 128];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex(rgb: RGB): string {
  const r = clamp255(rgb[0]).toString(16).padStart(2, "0");
  const g = clamp255(rgb[1]).toString(16).padStart(2, "0");
  const b = clamp255(rgb[2]).toString(16).padStart(2, "0");
  return `#${r}${g}${b}`;
}

function mixRgb(a: RGB, b: RGB, t: number): RGB {
  const k = clamp01(t);
  return [
    a[0] + (b[0] - a[0]) * k,
    a[1] + (b[1] - a[1]) * k,
    a[2] + (b[2] - a[2]) * k,
  ];
}

function luminance(rgb: RGB): number {
  const linear = (channel: number): number => {
    const c = clamp01(channel / 255);
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * linear(rgb[0]) + 0.7152 * linear(rgb[1]) + 0.0722 * linear(rgb[2]);
}

function rgbToHsl(rgb: RGB): [number, number, number] {
  const r = clamp01(rgb[0] / 255);
  const g = clamp01(rgb[1] / 255);
  const b = clamp01(rgb[2] / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) * 0.5;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h / 6, s, l];
}

function hslToRgb(h: number, s: number, l: number): RGB {
  const hh = ((h % 1) + 1) % 1;
  const ss = clamp01(s);
  const ll = clamp01(l);
  if (ss === 0) {
    const v = ll * 255;
    return [v, v, v];
  }
  const q = ll < 0.5 ? ll * (1 + ss) : ll + ss - ll * ss;
  const p = 2 * ll - q;
  const hue2rgb = (t: number): number => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  return [hue2rgb(hh + 1 / 3) * 255, hue2rgb(hh) * 255, hue2rgb(hh - 1 / 3) * 255];
}

function adjustLightness(rgb: RGB, targetL: number, maxSat?: number): RGB {
  const [h, s, ] = rgbToHsl(rgb);
  const clampedS = maxSat !== undefined ? Math.min(s, maxSat) : s;
  return hslToRgb(h, clampedS, clamp01(targetL));
}

function ensureContrastAgainst(color: RGB, bgA: RGB, bgB: RGB, minLumDiff: number): RGB {
  const lumC = luminance(color);
  const avgLum = (luminance(bgA) + luminance(bgB)) * 0.5;
  if (Math.abs(lumC - avgLum) >= minLumDiff) return color;
  const target: RGB = avgLum > 0.35 ? [20, 22, 26] : [242, 244, 248];
  let mixed = color;
  for (let i = 1; i <= 8; i++) {
    mixed = mixRgb(color, target, i * 0.12);
    if (Math.abs(luminance(mixed) - avgLum) >= minLumDiff) break;
  }
  return mixed;
}

// ---------------------------------------------------------------------------
// Public Theme Lookup & Fast Search
// ---------------------------------------------------------------------------

export function getThemeByName(name: string): ThemeDefinition {
  if (!name) return NEUTRAL_GLASS_THEME;
  return THEME_BY_NAME.get(name) ?? THEME_BY_NAME.get(name.toLowerCase()) ?? NEUTRAL_GLASS_THEME;
}

function scoreEntry(entry: SearchIndexEntry, q: string, qCompact: string): number {
  const { labelLower, nameLower, compact, words } = entry;

  if (labelLower === q || nameLower === q) return 1000;
  if (labelLower.startsWith(q) || nameLower.startsWith(q)) return 850 - (labelLower.length - q.length) * 0.5;
  if (compact.startsWith(qCompact)) return 800 - (compact.length - qCompact.length) * 0.5;

  for (let i = 0; i < words.length; i++) {
    if (words[i].startsWith(qCompact)) {
      return 720 - i * 10 - (labelLower.length - q.length) * 0.3;
    }
  }

  const subIdx = labelLower.indexOf(q);
  if (subIdx !== -1) return 600 - subIdx * 2 - (labelLower.length - q.length) * 0.2;

  const compactIdx = compact.indexOf(qCompact);
  if (compactIdx !== -1) return 540 - compactIdx * 2;

  // Ordered subsequence fuzzy match with consecutive & word-start bonuses
  let qi = 0;
  let score = 0;
  let prevMatch = -2;
  for (let ti = 0; ti < compact.length && qi < qCompact.length; ti++) {
    if (compact[ti] === qCompact[qi]) {
      score += prevMatch === ti - 1 ? 18 : 8;
      if (ti === 0) score += 12;
      prevMatch = ti;
      qi++;
    }
  }
  if (qi < qCompact.length) return -1;
  return score - (compact.length - qCompact.length) * 0.15;
}

export function searchThemes(
  query: string,
  filter: ThemeFilter,
  favorites: Set<string>
): ThemeDefinition[] {
  const q = query.trim().toLowerCase();
  const qCompact = q.replace(/[\s_-]+/g, "");

  if (!qCompact) {
    const out: ThemeDefinition[] = [];
    for (let i = 0; i < SEARCH_INDEX.length; i++) {
      const theme = SEARCH_INDEX[i].theme;
      if (filter === "dark" && theme.isLight) continue;
      if (filter === "light" && !theme.isLight) continue;
      if (filter === "favorites" && !favorites.has(theme.name)) continue;
      out.push(theme);
    }
    return out;
  }

  const scored: Array<{ theme: ThemeDefinition; score: number; index: number }> = [];
  for (let i = 0; i < SEARCH_INDEX.length; i++) {
    const entry = SEARCH_INDEX[i];
    const theme = entry.theme;
    if (filter === "dark" && theme.isLight) continue;
    if (filter === "light" && !theme.isLight) continue;
    if (filter === "favorites" && !favorites.has(theme.name)) continue;

    const score = scoreEntry(entry, q, qCompact);
    if (score >= 0) {
      scored.push({ theme, score, index: i });
    }
  }

  scored.sort((a, b) => (b.score !== a.score ? b.score - a.score : a.index - b.index));
  return scored.map((item) => item.theme);
}

// ---------------------------------------------------------------------------
// DOM Application
// ---------------------------------------------------------------------------

export function applyThemeToDocument(theme: ThemeDefinition): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const mode = theme.isLight ? "light" : "dark";
  root.style.setProperty("--bg-color", theme.bgColor);
  root.style.setProperty("--sub-alt-color", theme.subAltColor);
  root.style.setProperty("--main-color", theme.mainColor);
  root.style.setProperty("--sub-color", theme.subColor);
  root.style.setProperty("--text-color", theme.textColor);
  root.style.setProperty("--error-color", theme.errorColor);
  root.style.setProperty("--caret-color", theme.caretColor ?? theme.mainColor);
  root.setAttribute("data-theme-mode", mode);
  root.setAttribute("data-theme", theme.name);
  root.style.colorScheme = mode;
}

// ---------------------------------------------------------------------------
// 3D Chessboard & Studio Lighting Palette Derivation
// ---------------------------------------------------------------------------

export function deriveBoard3DPalette(theme: ThemeDefinition): Board3DPalette {
  const bg = parseHex(theme.bgColor);
  const subAlt = parseHex(theme.subAltColor);
  const main = parseHex(theme.mainColor);
  const sub = parseHex(theme.subColor);
  const text = parseHex(theme.textColor);
  const error = parseHex(theme.errorColor);

  const whiteRef: RGB = [245, 246, 248];
  const blackRef: RGB = [18, 20, 24];

  let darkSquareRgb: RGB;
  let lightSquareRgb: RGB;
  let borderRgb: RGB;

  if (!theme.isLight) {
    // Dark theme: crisp low-glare graphite/tinted checkerboard that harmonizes with bg & subAlt
    // while keeping clear separation from BOTH obsidian black pieces and porcelain white pieces.
    const [, bgSat, bgL] = rgbToHsl(bg);
    const baseDark = mixRgb(subAlt, bg, 0.2);
    const darkTargetL = Math.min(Math.max(bgL + 0.14, 0.24), 0.30);
    darkSquareRgb = adjustLightness(
      mixRgb(baseDark, sub, 0.24),
      darkTargetL,
      Math.min(bgSat + 0.05, 0.32)
    );

    const lightBlend = mixRgb(mixRgb(sub, text, 0.32), main, 0.08);
    const lightTargetL = Math.min(Math.max(darkTargetL + 0.26, 0.50), 0.58);
    lightSquareRgb = adjustLightness(
      lightBlend,
      lightTargetL,
      Math.min(rgbToHsl(lightBlend)[1], 0.28)
    );

    // Guarantee unmistakable square separation even on extreme monochrome themes (e.g., stealth)
    if (luminance(lightSquareRgb) - luminance(darkSquareRgb) < 0.15) {
      darkSquareRgb = adjustLightness(darkSquareRgb, 0.25, 0.20);
      lightSquareRgb = adjustLightness(mixRgb(lightSquareRgb, whiteRef, 0.25), 0.54, 0.18);
    }

    borderRgb = adjustLightness(
      mixRgb(subAlt, bg, 0.5),
      Math.max(bgL + 0.03, 0.11),
      Math.min(bgSat + 0.04, 0.28)
    );
  } else {
    // Light theme: muted linen/stone light squares paired with rich mid-dark squares
    // so both bright ivory white pieces and dark obsidian black pieces pop effortlessly.
    const [, bgSat] = rgbToHsl(bg);
    const lightSeed = mixRgb(bg, whiteRef, 0.35);
    lightSquareRgb = adjustLightness(lightSeed, 0.71, Math.min(bgSat * 0.55, 0.22));

    const darkSeed = mixRgb(mixRgb(sub, subAlt, 0.30), main, 0.10);
    darkSquareRgb = adjustLightness(darkSeed, 0.40, Math.min(rgbToHsl(darkSeed)[1], 0.30));

    if (luminance(lightSquareRgb) - luminance(darkSquareRgb) < 0.26) {
      lightSquareRgb = adjustLightness(lightSquareRgb, 0.72, 0.20);
      darkSquareRgb = adjustLightness(mixRgb(darkSquareRgb, blackRef, 0.22), 0.38, 0.26);
    }

    borderRgb = adjustLightness(mixRgb(sub, text, 0.35), 0.28, 0.24);
  }

  // Staunton pieces: always unmistakable ivory/porcelain vs obsidian/charcoal, subtly tinted
  const pieceTint = mixRgb(main, text, 0.55);
  const whitePieceRgb = adjustLightness(
    mixRgb(whiteRef, pieceTint, 0.10),
    theme.isLight ? 0.94 : 0.91,
    0.10
  );
  const blackPieceRgb = adjustLightness(
    mixRgb(blackRef, mixRgb(bg, subAlt, 0.5), 0.22),
    0.09,
    0.16
  );

  // Special-case Neutral Glass for ultra-refined monochrome studio feel
  const isNeutral = theme.name === NEUTRAL_GLASS_THEME.name;
  const finalLightSquare = isNeutral ? ([122, 130, 144] as RGB) : lightSquareRgb;
  const finalDarkSquare = isNeutral ? ([62, 68, 79] as RGB) : darkSquareRgb;
  const finalBorder = isNeutral ? ([30, 33, 39] as RGB) : borderRgb;
  const finalWhitePiece = isNeutral ? ([236, 238, 242] as RGB) : whitePieceRgb;
  const finalBlackPiece = isNeutral ? ([21, 23, 29] as RGB) : blackPieceRgb;

  // Board highlights tuned to read crisply against BOTH light and dark squares
  const selectedRgb = ensureContrastAgainst(main, finalLightSquare, finalDarkSquare, 0.18);
  const lastMoveRgb = mixRgb(main, theme.isLight ? finalLightSquare : finalDarkSquare, 0.28);
  const legalRgb = ensureContrastAgainst(
    mixRgb(main, theme.isLight ? blackRef : whiteRef, 0.2),
    finalLightSquare,
    finalDarkSquare,
    0.16
  );
  const checkRgb = ensureContrastAgainst(error, finalLightSquare, finalDarkSquare, 0.14);

  // Studio 3-point lighting subtly harmonized with active theme
  const ambientRgb = theme.isLight
    ? mixRgb(whiteRef, bg, 0.22)
    : mixRgb([155, 162, 178], main, 0.14);
  const keyRgb = theme.isLight
    ? mixRgb([255, 251, 245], main, 0.06)
    : mixRgb([246, 248, 255], text, 0.12);
  const rimRgb = mixRgb(main, theme.isLight ? whiteRef : [210, 220, 240], theme.isLight ? 0.35 : 0.28);

  return {
    lightSquare: rgbToHex(finalLightSquare),
    darkSquare: rgbToHex(finalDarkSquare),
    borderColor: rgbToHex(finalBorder),
    whitePiece: rgbToHex(finalWhitePiece),
    blackPiece: rgbToHex(finalBlackPiece),
    whitePieceRoughness: theme.isLight ? 0.30 : 0.26,
    blackPieceRoughness: theme.isLight ? 0.25 : 0.22,
    highlightLastMove: rgbToHex(lastMoveRgb),
    highlightSelected: rgbToHex(selectedRgb),
    highlightLegal: rgbToHex(legalRgb),
    highlightCheck: rgbToHex(checkRgb),
    background: rgbToHex(bg),
    ambientLight: rgbToHex(ambientRgb),
    keyLight: rgbToHex(keyRgb),
    rimLight: rgbToHex(rimRgb),
    fogColor: rgbToHex(bg),
  };
}

// ---------------------------------------------------------------------------
// SSR-Safe LocalStorage Persistence
// ---------------------------------------------------------------------------

function canUseStorage(): boolean {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

export function loadSavedThemeName(): string {
  if (!canUseStorage()) return NEUTRAL_GLASS_THEME.name;
  try {
    const saved = window.localStorage.getItem(STORAGE_THEME_KEY);
    if (saved && THEME_BY_NAME.has(saved)) return saved;
  } catch {
    // Ignore storage access errors (private browsing / restricted context)
  }
  return NEUTRAL_GLASS_THEME.name;
}

export function saveThemeVarsSnapshot(theme: ThemeDefinition): void {
  if (!canUseStorage()) return;
  try {
    const snapshot: ThemeVarsSnapshot = {
      name: theme.name,
      isLight: Boolean(theme.isLight),
      bgColor: theme.bgColor,
      subAltColor: theme.subAltColor,
      mainColor: theme.mainColor,
      subColor: theme.subColor,
      textColor: theme.textColor,
      errorColor: theme.errorColor,
      caretColor: theme.caretColor ?? theme.mainColor,
    };
    window.localStorage.setItem(STORAGE_THEME_VARS_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota/access errors
  }
}

export function saveThemeName(name: string): void {
  if (!canUseStorage()) return;
  try {
    const validName = THEME_BY_NAME.has(name) ? name : NEUTRAL_GLASS_THEME.name;
    window.localStorage.setItem(STORAGE_THEME_KEY, validName);
    saveThemeVarsSnapshot(getThemeByName(validName));
  } catch {
    // Ignore storage quota/access errors
  }
}

export function loadFavoriteThemes(): Set<string> {
  if (!canUseStorage()) return new Set<string>();
  try {
    const raw = window.localStorage.getItem(STORAGE_FAVORITES_KEY);
    if (!raw) return new Set<string>();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set<string>();
    const set = new Set<string>();
    for (const item of parsed) {
      if (typeof item === "string" && THEME_BY_NAME.has(item)) {
        set.add(item);
      }
    }
    return set;
  } catch {
    return new Set<string>();
  }
}

export function toggleFavoriteTheme(name: string): Set<string> {
  const favorites = loadFavoriteThemes();
  if (favorites.has(name)) {
    favorites.delete(name);
  } else if (THEME_BY_NAME.has(name)) {
    favorites.add(name);
  }
  if (canUseStorage()) {
    try {
      window.localStorage.setItem(STORAGE_FAVORITES_KEY, JSON.stringify([...favorites]));
    } catch {
      // Ignore storage quota/access errors
    }
  }
  return favorites;
}
