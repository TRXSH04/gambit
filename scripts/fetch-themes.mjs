import fs from "node:fs";
import path from "node:path";

const MONKEYTYPE_THEMES_TS_URL =
  "https://raw.githubusercontent.com/monkeytypegame/monkeytype/master/frontend/src/ts/constants/themes.ts";
const MONKEYTYPE_THEMES_LIST_URL =
  "https://raw.githubusercontent.com/monkeytypegame/monkeytype/master/frontend/static/themes/_list.json";
const MONKEYTYPE_THEME_CSS_BASE =
  "https://raw.githubusercontent.com/monkeytypegame/monkeytype/master/frontend/static/themes";

const NEUTRAL_GLASS = {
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

function formatLabel(name) {
  return name
    .split("_")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function normalizeHex(raw) {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(trimmed)) return trimmed;
  if (/^#[0-9a-f]{3}$/.test(trimmed)) {
    const [, r, g, b] = trimmed;
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  if (/^#[0-9a-f]{8}$/.test(trimmed)) {
    return trimmed.slice(0, 7);
  }
  return null;
}

function getRelativeLuminance(hex) {
  const clean = normalizeHex(hex);
  if (!clean) return 0;
  const r8 = parseInt(clean.slice(1, 3), 16) / 255;
  const g8 = parseInt(clean.slice(3, 5), 16) / 255;
  const b8 = parseInt(clean.slice(5, 7), 16) / 255;

  const toLinear = (c) =>
    c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);

  return 0.2126 * toLinear(r8) + 0.7152 * toLinear(g8) + 0.0722 * toLinear(b8);
}

function computeIsLight(bgHex) {
  return getRelativeLuminance(bgHex) > 0.35;
}

function parseThemesTs(source) {
  const map = new Map();
  // Match theme object blocks: `name: { ... }` or `"name": { ... }`
  const blockRegex = /["']?([a-zA-Z0-9_]+)["']?\s*:\s*\{([^{}]+)\}/g;
  const pickField = (body, keys) => {
    for (const key of keys) {
      const m = new RegExp(`\\b${key}\\s*:\\s*["']([^"']+)["']`).exec(body);
      if (m) {
        const hex = normalizeHex(m[1]);
        if (hex) return hex;
      }
    }
    return null;
  };

  let match;
  while ((match = blockRegex.exec(source)) !== null) {
    const [, rawName, body] = match;
    const name = rawName.trim();
    if (!name || name === "neutral_glass") continue;

    const bgColor = pickField(body, ["bg", "bgColor"]);
    const mainColor = pickField(body, ["main", "mainColor"]);
    const subColor = pickField(body, ["sub", "subColor"]);
    const subAltColor = pickField(body, ["subAlt", "subAltColor"]);
    const textColor = pickField(body, ["text", "textColor"]);
    const errorColor = pickField(body, ["error", "errorColor"]) ?? "#ca4754";
    const caretColor = pickField(body, ["caret", "caretColor"]) ?? mainColor;

    if (!bgColor || !mainColor || !subColor || !subAltColor || !textColor) {
      continue;
    }

    map.set(name, {
      name,
      label: formatLabel(name),
      bgColor,
      subAltColor,
      mainColor,
      subColor,
      textColor,
      errorColor,
      caretColor: caretColor ?? mainColor,
      isLight: computeIsLight(bgColor),
    });
  }

  return map;
}

function parseThemeCss(cssText) {
  const vars = {};
  const re = /--([a-z-]+)\s*:\s*([^;}\n]+)/gi;
  let m;
  while ((m = re.exec(cssText)) !== null) {
    const key = m[1].trim().toLowerCase();
    const val = normalizeHex(m[2]);
    if (val && !(key in vars)) vars[key] = val;
  }
  return vars;
}

async function fetchMissingFromCss(existingMap) {
  const listRes = await fetch(MONKEYTYPE_THEMES_LIST_URL);
  if (!listRes.ok) return { added: 0, totalList: 0 };

  const list = await listRes.json();
  if (!Array.isArray(list)) return { added: 0, totalList: 0 };

  const missing = list
    .map((entry) => (typeof entry === "string" ? entry : entry?.name))
    .filter((name) => typeof name === "string" && name && name !== "neutral_glass" && !existingMap.has(name));

  let added = 0;
  const BATCH_SIZE = 12;
  for (let i = 0; i < missing.length; i += BATCH_SIZE) {
    const batch = missing.slice(i, i + BATCH_SIZE);
    await Promise.all(
      batch.map(async (name) => {
        try {
          const cssRes = await fetch(`${MONKEYTYPE_THEME_CSS_BASE}/${encodeURIComponent(name)}.css`);
          if (!cssRes.ok) return;
          const cssText = await cssRes.text();
          const vars = parseThemeCss(cssText);

          const bgColor = vars["bg-color"];
          const mainColor = vars["main-color"];
          const subColor = vars["sub-color"];
          const subAltColor = vars["sub-alt-color"];
          const textColor = vars["text-color"];
          if (!bgColor || !mainColor || !subColor || !subAltColor || !textColor) return;

          existingMap.set(name, {
            name,
            label: formatLabel(name),
            bgColor,
            subAltColor,
            mainColor,
            subColor,
            textColor,
            errorColor: vars["error-color"] ?? "#ca4754",
            caretColor: vars["caret-color"] ?? mainColor,
            isLight: computeIsLight(bgColor),
          });
          added += 1;
        } catch {
          // Ignore individual CSS fetch failures
        }
      })
    );
  }

  return { added, totalList: list.length };
}

async function fetchCaretOverrides(themeMap) {
  // Check _list.json entries for any theme metadata; themes.ts already contains
  // the core palette and official CSS files define exact --caret-color values.
  // Keep this fast and resilient by fetching CSS only for themes missing caret
  // or to verify caretColor strictly when requested via --with-caret-css.
  if (!process.argv.includes("--with-caret-css")) return 0;

  let updated = 0;
  const names = [...themeMap.keys()];
  const BATCH_SIZE = 16;
  for (let i = 0; i < names.length; i += BATCH_SIZE) {
    const batch = names.slice(i, i + BATCH_SIZE);
    await Promise.all(
      batch.map(async (name) => {
        try {
          const cssRes = await fetch(`${MONKEYTYPE_THEME_CSS_BASE}/${encodeURIComponent(name)}.css`);
          if (!cssRes.ok) return;
          const vars = parseThemeCss(await cssRes.text());
          const entry = themeMap.get(name);
          if (!entry) return;
          if (vars["caret-color"]) {
            entry.caretColor = vars["caret-color"];
            updated += 1;
          }
        } catch {
          // Keep fallback caretColor
        }
      })
    );
  }
  return updated;
}

async function main() {
  const themeMap = new Map();

  // 1. Primary source: official themes.ts constants
  const tsRes = await fetch(MONKEYTYPE_THEMES_TS_URL);
  if (tsRes.ok) {
    const tsSource = await tsRes.text();
    const parsed = parseThemesTs(tsSource);
    for (const [k, v] of parsed) themeMap.set(k, v);
  } else {
    console.warn(`Warning: failed to fetch themes.ts (${tsRes.status}), falling back to CSS files.`);
  }

  // 2. Backfill any themes present in _list.json + static/themes/*.css
  const { added, totalList } = await fetchMissingFromCss(themeMap);

  // 3. Optional exact CSS caretColor hydration
  const caretUpdated = await fetchCaretOverrides(themeMap);

  // Fallback check: try fetching all themes directly from _list.json if themes.ts yielded too few
  if (themeMap.size < 100) {
    throw new Error(`Expected 150+ Monkeytype themes, got only ${themeMap.size}`);
  }

  const sorted = [...themeMap.values()].sort((a, b) => a.label.localeCompare(b.label));
  const themes = [NEUTRAL_GLASS, ...sorted];

  // Validate every single theme entry has valid 6-digit hex colors
  const hexRe = /^#[0-9a-f]{6}$/;
  const colorFields = [
    "bgColor",
    "subAltColor",
    "mainColor",
    "subColor",
    "textColor",
    "errorColor",
    "caretColor",
  ];
  for (const theme of themes) {
    for (const field of colorFields) {
      if (!hexRe.test(theme[field])) {
        throw new Error(`Invalid hex for ${theme.name}.${field}: ${theme[field]}`);
      }
    }
    if (typeof theme.isLight !== "boolean") {
      throw new Error(`Invalid isLight boolean for ${theme.name}`);
    }
  }

  const outDir = path.join(process.cwd(), "src", "themes");
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, "monkeytypeThemes.json");
  fs.writeFileSync(outPath, JSON.stringify(themes, null, 2) + "\n", "utf-8");

  const lightCount = themes.filter((t) => t.isLight).length;
  const darkCount = themes.length - lightCount;
  console.log(
    `Saved ${themes.length} themes (1 Neutral Glass + ${sorted.length} Monkeytype; ` +
      `${darkCount} dark, ${lightCount} light; _list.json=${totalList}, cssBackfilled=${added}, caretUpdated=${caretUpdated}) ` +
      `-> src/themes/monkeytypeThemes.json`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
