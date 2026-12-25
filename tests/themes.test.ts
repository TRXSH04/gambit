import { describe, expect, it } from "vitest";
import {
  ALL_THEMES,
  NEUTRAL_GLASS_THEME,
  deriveBoard3DPalette,
  getThemeByName,
  searchThemes,
} from "@/themes/themeEngine";

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

describe("themes dataset and engine", () => {
  it("bundles 180+ themes with Neutral Glass at index 0 using exact spec hexes", () => {
    expect(ALL_THEMES.length).toBeGreaterThanOrEqual(180);

    const first = ALL_THEMES[0];
    expect(first.name).toBe("neutral_glass");
    expect(first.label).toBe("Neutral Glass");
    expect(first.bgColor.toLowerCase()).toBe("#131416");
    expect(first.subAltColor.toLowerCase()).toBe("#1c1e22");
    expect(first.mainColor.toLowerCase()).toBe("#d4d7de");
    expect(first.subColor.toLowerCase()).toBe("#7c828d");
    expect(first.textColor.toLowerCase()).toBe("#eceef2");
    expect(first.errorColor.toLowerCase()).toBe("#cf6679");
    expect(first.isLight).toBe(false);

    expect(NEUTRAL_GLASS_THEME.bgColor.toLowerCase()).toBe("#131416");
    expect(getThemeByName("neutral_glass").label).toBe("Neutral Glass");
    expect(getThemeByName("nonexistent_theme_xyz").name).toBe("neutral_glass");
  });

  it("has unique names and valid 6-digit hex colors across every theme", () => {
    const names = new Set<string>();
    for (const theme of ALL_THEMES) {
      expect(names.has(theme.name)).toBe(false);
      names.add(theme.name);

      expect(theme.bgColor).toMatch(HEX_RE);
      expect(theme.subAltColor).toMatch(HEX_RE);
      expect(theme.mainColor).toMatch(HEX_RE);
      expect(theme.subColor).toMatch(HEX_RE);
      expect(theme.textColor).toMatch(HEX_RE);
      expect(theme.errorColor).toMatch(HEX_RE);
      if (theme.caretColor !== undefined) {
        expect(theme.caretColor).toMatch(HEX_RE);
      }
      expect(typeof theme.isLight).toBe("boolean");
    }

    const darkCount = ALL_THEMES.filter((t) => !t.isLight).length;
    const lightCount = ALL_THEMES.filter((t) => t.isLight).length;
    expect(darkCount).toBeGreaterThan(80);
    expect(lightCount).toBeGreaterThan(30);
  });

  it("searches all themes in well under 16ms across filters", () => {
    const favs = new Set(["neutral_glass", ALL_THEMES[1].name]);
    const queries = ["", "dark", "nord", "drac", "cat", "serika", "carbon", "zqx"];

    const t0 = performance.now();
    for (const q of queries) {
      for (const filter of ["all", "dark", "light", "favorites"] as const) {
        const results = searchThemes(q, filter, favs);
        expect(Array.isArray(results)).toBe(true);
      }
    }
    const avgMs = (performance.now() - t0) / (queries.length * 4);
    expect(avgMs).toBeLessThan(16);

    const favResults = searchThemes("", "favorites", favs);
    expect(favResults).toHaveLength(2);
    expect(searchThemes("Neutral Glass", "all", favs)[0].name).toBe("neutral_glass");
  });

  it("derives valid, distinct Board3DPalette hex colors for every theme", () => {
    for (const theme of ALL_THEMES) {
      const p = deriveBoard3DPalette(theme);
      for (const key of [
        "lightSquare",
        "darkSquare",
        "borderColor",
        "whitePiece",
        "blackPiece",
        "highlightLastMove",
        "highlightSelected",
        "highlightLegal",
        "highlightCheck",
        "background",
        "ambientLight",
        "keyLight",
        "rimLight",
        "fogColor",
      ] as const) {
        expect(p[key], `${theme.name}.${key}`).toMatch(HEX_RE);
      }
      expect(p.lightSquare.toLowerCase()).not.toBe(p.darkSquare.toLowerCase());
      expect(p.whitePiece.toLowerCase()).not.toBe(p.blackPiece.toLowerCase());
      expect(Number.isFinite(p.whitePieceRoughness)).toBe(true);
      expect(Number.isFinite(p.blackPieceRoughness)).toBe(true);
    }
  });
});
