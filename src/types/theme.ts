export interface ThemeDefinition {
  name: string;
  label: string;
  bgColor: string;
  mainColor: string;
  subColor: string;
  subAltColor: string;
  textColor: string;
  errorColor: string;
  caretColor?: string;
  isLight: boolean;
}

export interface Board3DPalette {
  lightSquare: string;
  darkSquare: string;
  borderColor: string;
  whitePiece: string;
  blackPiece: string;
  whitePieceRoughness: number;
  blackPieceRoughness: number;
  highlightLastMove: string;
  highlightSelected: string;
  highlightLegal: string;
  highlightCheck: string;
  background: string;
  ambientLight: string;
  keyLight: string;
  rimLight: string;
  fogColor: string;
}

export type ThemeFilter = "all" | "dark" | "light" | "favorites";
