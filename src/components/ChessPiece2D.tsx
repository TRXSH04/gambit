"use client";

import React from "react";
import type { PieceColor, PieceType } from "@/types/chess";

export interface ChessPiece2DProps {
  type: PieceType;
  color: PieceColor;
  className?: string;
}

const WHITE_FILL = "#f8f9fb";
const WHITE_STROKE = "#1c1f26";
const BLACK_FILL = "#20242c";
const BLACK_OUTLINE = "#111318";
const BLACK_DETAIL = "#d8dde6";

function renderPawn(isWhite: boolean) {
  if (isWhite) {
    return (
      <path
        d="M 22.5,9 C 20.29,9 18.5,10.79 18.5,13 C 18.5,13.89 18.79,14.71 19.28,15.38 C 17.33,16.5 16,18.59 16,21 C 16,23.03 16.94,24.84 18.41,26.03 C 15.41,27.09 11,31.58 11,39.5 L 34,39.5 C 34,31.58 29.59,27.09 26.59,26.03 C 28.06,24.84 29,23.03 29,21 C 29,18.59 27.67,16.5 25.72,15.38 C 26.21,14.71 26.5,13.89 26.5,13 C 26.5,10.79 24.71,9 22.5,9 z"
        fill={WHITE_FILL}
        stroke={WHITE_STROKE}
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    );
  }

  return (
    <g strokeLinecap="round" strokeLinejoin="round">
      <path
        d="M 22.5,9 C 20.29,9 18.5,10.79 18.5,13 C 18.5,13.89 18.79,14.71 19.28,15.38 C 17.33,16.5 16,18.59 16,21 C 16,23.03 16.94,24.84 18.41,26.03 C 15.41,27.09 11,31.58 11,39.5 L 34,39.5 C 34,31.58 29.59,27.09 26.59,26.03 C 28.06,24.84 29,23.03 29,21 C 29,18.59 27.67,16.5 25.72,15.38 C 26.21,14.71 26.5,13.89 26.5,13 C 26.5,10.79 24.71,9 22.5,9 z"
        fill={BLACK_FILL}
        stroke={BLACK_OUTLINE}
        strokeWidth={1.5}
      />
      <path
        d="M 18.6,26.1 C 21.1,25.25 23.9,25.25 26.4,26.1"
        fill="none"
        stroke={BLACK_DETAIL}
        strokeWidth={1.3}
      />
      <path
        d="M 13.6,36.8 L 31.4,36.8"
        fill="none"
        stroke={BLACK_DETAIL}
        strokeWidth={1.3}
      />
      <path
        d="M 20.2,11.6 A 3,3 0 0 1 24.8,11.6"
        fill="none"
        stroke={BLACK_DETAIL}
        strokeWidth={1.15}
        strokeOpacity={0.78}
      />
    </g>
  );
}

function renderRook(isWhite: boolean) {
  if (isWhite) {
    return (
      <g
        fill={WHITE_FILL}
        stroke={WHITE_STROKE}
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M 9,39 L 36,39 L 36,36 L 9,36 L 9,39 z" strokeLinecap="butt" />
        <path d="M 12,36 L 12,32 L 33,32 L 33,36 L 12,36 z" strokeLinecap="butt" />
        <path
          d="M 11,14 L 11,9 L 15,9 L 15,11 L 20,11 L 20,9 L 25,9 L 25,11 L 30,11 L 30,9 L 34,9 L 34,14"
          strokeLinecap="butt"
        />
        <path d="M 34,14 L 31,17 L 14,17 L 11,14" />
        <path d="M 31,17 L 31,29.5 L 14,29.5 L 14,17" strokeLinecap="butt" strokeLinejoin="miter" />
        <path d="M 31,29.5 L 32.5,32 L 12.5,32 L 14,29.5" />
        <path d="M 11,14 L 34,14" fill="none" strokeLinejoin="miter" />
      </g>
    );
  }

  return (
    <g strokeLinecap="round" strokeLinejoin="round">
      <g fill={BLACK_FILL} stroke={BLACK_OUTLINE} strokeWidth={1.5}>
        <path d="M 9,39 L 36,39 L 36,36 L 9,36 L 9,39 z" strokeLinecap="butt" />
        <path d="M 12.5,32 L 14,29.5 L 31,29.5 L 32.5,32 L 12.5,32 z" strokeLinecap="butt" />
        <path d="M 12,36 L 12,32 L 33,32 L 33,36 L 12,36 z" strokeLinecap="butt" />
        <path d="M 14,29.5 L 14,16.5 L 31,16.5 L 31,29.5 L 14,29.5 z" strokeLinecap="butt" strokeLinejoin="miter" />
        <path d="M 14,16.5 L 11,14 L 34,14 L 31,16.5 L 14,16.5 z" strokeLinecap="butt" />
        <path
          d="M 11,14 L 11,9 L 15,9 L 15,11 L 20,11 L 20,9 L 25,9 L 25,11 L 30,11 L 30,9 L 34,9 L 34,14 L 11,14 z"
          strokeLinecap="butt"
        />
      </g>
      <g fill="none" stroke={BLACK_DETAIL} strokeWidth={1.3} strokeLinejoin="miter">
        <path d="M 12,35.5 L 33,35.5" />
        <path d="M 13,31.5 L 32,31.5" />
        <path d="M 14,29.5 L 31,29.5" />
        <path d="M 14,16.5 L 31,16.5" />
        <path d="M 11.5,14 L 33.5,14" />
      </g>
    </g>
  );
}

function renderKnight(isWhite: boolean) {
  if (isWhite) {
    return (
      <g
        stroke={WHITE_STROKE}
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path
          d="M 22,10 C 32.5,11 38.5,18 38,39 L 15,39 C 15,30 25,32.5 23,18"
          fill={WHITE_FILL}
        />
        <path
          d="M 24,18 C 24.38,20.91 18.45,25.37 16,27 C 13,29 13.18,31.34 11,31 C 9.958,30.06 12.41,27.96 11,28 C 10,28 11.19,29.23 10,30 C 9,30 5.997,31 6,26 C 6,24 12,14 12,14 C 12,14 13.89,12.1 14,10.5 C 13.27,9.506 13.5,8.5 13.5,7.5 C 14.5,6.5 16.5,10 16.5,10 L 18.5,10 C 18.5,10 19.28,8.008 21,7 C 22,7 22,10 22,10"
          fill={WHITE_FILL}
        />
        <circle cx={9} cy={25.5} r={0.55} fill={WHITE_STROKE} stroke="none" />
        <ellipse
          cx={14.7}
          cy={15.6}
          rx={0.65}
          ry={1.55}
          transform="rotate(30 14.7 15.6)"
          fill={WHITE_STROKE}
          stroke="none"
        />
      </g>
    );
  }

  return (
    <g strokeLinecap="round" strokeLinejoin="round">
      <g fill={BLACK_FILL} stroke={BLACK_OUTLINE} strokeWidth={1.5}>
        <path d="M 22,10 C 32.5,11 38.5,18 38,39 L 15,39 C 15,30 25,32.5 23,18" />
        <path d="M 24,18 C 24.38,20.91 18.45,25.37 16,27 C 13,29 13.18,31.34 11,31 C 9.958,30.06 12.41,27.96 11,28 C 10,28 11.19,29.23 10,30 C 9,30 5.997,31 6,26 C 6,24 12,14 12,14 C 12,14 13.89,12.1 14,10.5 C 13.27,9.506 13.5,8.5 13.5,7.5 C 14.5,6.5 16.5,10 16.5,10 L 18.5,10 C 18.5,10 19.28,8.008 21,7 C 22,7 22,10 22,10" />
      </g>
      <circle cx={9} cy={25.5} r={0.75} fill={BLACK_DETAIL} />
      <ellipse
        cx={14.7}
        cy={15.6}
        rx={0.75}
        ry={1.6}
        transform="rotate(30 14.7 15.6)"
        fill={BLACK_DETAIL}
      />
      <path
        d="M 24.4,11.6 C 28.6,12.8 32.2,16 34.3,21.2 C 35.8,25.2 36.4,31 36,37.4"
        fill="none"
        stroke={BLACK_DETAIL}
        strokeWidth={1.3}
      />
      <path
        d="M 16.8,37.4 L 35.6,37.4"
        fill="none"
        stroke={BLACK_DETAIL}
        strokeWidth={1.15}
        strokeOpacity={0.75}
      />
    </g>
  );
}

function renderBishop(isWhite: boolean) {
  const fill = isWhite ? WHITE_FILL : BLACK_FILL;
  const outline = isWhite ? WHITE_STROKE : BLACK_OUTLINE;
  const detail = isWhite ? WHITE_STROKE : BLACK_DETAIL;

  return (
    <g strokeLinecap="round" strokeLinejoin="round">
      <g fill={fill} stroke={outline} strokeWidth={1.5}>
        <path
          d="M 9,36 C 12.39,35.03 19.11,36.43 22.5,34 C 25.89,36.43 32.61,35.03 36,36 C 36,36 37.65,36.54 39,38 C 38.32,38.97 37.35,38.99 36,38.5 C 32.61,37.53 25.89,38.96 22.5,37.5 C 19.11,38.96 12.39,37.53 9,38.5 C 7.646,38.99 6.677,38.97 6,38 C 7.354,36.06 9,36 9,36 z"
          strokeLinecap="butt"
        />
        <path
          d="M 15,32 C 17.5,34.5 27.5,34.5 30,32 C 30.5,30.5 30,30 30,30 C 30,27.5 27.5,26 27.5,26 C 33,24.5 33.5,14.5 22.5,10.5 C 11.5,14.5 12,24.5 17.5,26 C 17.5,26 15,27.5 15,30 C 15,30 14.5,30.5 15,32 z"
          strokeLinecap="butt"
        />
        <circle cx={22.5} cy={8} r={2.5} />
      </g>
      <path
        d="M 17.5,26 L 27.5,26 M 15,30 L 30,30 M 22.5,15.5 L 22.5,20.5 M 20,18 L 25,18"
        fill="none"
        stroke={detail}
        strokeWidth={isWhite ? 1.5 : 1.3}
        strokeLinejoin="miter"
      />
    </g>
  );
}

function renderQueen(isWhite: boolean) {
  const fill = isWhite ? WHITE_FILL : BLACK_FILL;
  const outline = isWhite ? WHITE_STROKE : BLACK_OUTLINE;
  const detail = isWhite ? WHITE_STROKE : BLACK_DETAIL;

  return (
    <g strokeLinecap="round" strokeLinejoin="round">
      <g fill={fill} stroke={outline} strokeWidth={1.5}>
        <circle cx={6} cy={12} r={2.1} />
        <circle cx={14} cy={9} r={2.1} />
        <circle cx={22.5} cy={8} r={2.1} />
        <circle cx={31} cy={9} r={2.1} />
        <circle cx={39} cy={12} r={2.1} />
        <path
          d="M 9,26 C 17.5,24.5 30,24.5 36,26 L 38.5,13.5 L 31,25 L 30.7,10.9 L 25.5,24.5 L 22.5,10 L 19.5,24.5 L 14.3,10.9 L 14,25 L 6.5,13.5 L 9,26 z"
          strokeLinecap="butt"
        />
        <path
          d="M 9,26 C 9,28 10.5,28 11.5,30 C 12.5,31.5 12.5,31 12,33.5 C 10.5,34.5 10.5,36 10.5,36 C 9,37.5 11,38.5 11,38.5 C 17.5,39.5 27.5,39.5 34,38.5 C 34,38.5 35.5,37.5 34,36 C 34,36 34.5,34.5 33,33.5 C 32.5,31 32.5,31.5 33.5,30 C 34.5,28 36,28 36,26 C 27.5,24.5 17.5,24.5 9,26 z"
          strokeLinecap="butt"
        />
      </g>
      <g fill="none" stroke={detail} strokeWidth={isWhite ? 1.5 : 1.3}>
        <path d="M 11.5,30 C 15,29 30,29 33.5,30" />
        <path d="M 12,33.5 C 18,32.5 27,32.5 33,33.5" />
        {!isWhite && (
          <>
            <path d="M 9.6,26.2 C 17.5,24.8 27.5,24.8 35.4,26.2" />
            <path d="M 10.8,36.2 C 17,35.2 28,35.2 34.2,36.2" />
          </>
        )}
      </g>
    </g>
  );
}

function renderKing(isWhite: boolean) {
  const fill = isWhite ? WHITE_FILL : BLACK_FILL;
  const outline = isWhite ? WHITE_STROKE : BLACK_OUTLINE;
  const detail = isWhite ? WHITE_STROKE : BLACK_DETAIL;

  return (
    <g strokeLinecap="round" strokeLinejoin="round">
      <path
        d="M 22.5,11.63 L 22.5,6"
        fill="none"
        stroke={outline}
        strokeWidth={1.6}
        strokeLinejoin="miter"
      />
      <path
        d="M 20,8 L 25,8"
        fill="none"
        stroke={outline}
        strokeWidth={1.6}
        strokeLinejoin="miter"
      />
      <path
        d="M 22.5,25 C 22.5,25 27,17.5 25.5,14.5 C 25.5,14.5 24.5,12 22.5,12 C 20.5,12 19.5,14.5 19.5,14.5 C 18,17.5 22.5,25 22.5,25"
        fill={fill}
        stroke={outline}
        strokeWidth={1.5}
        strokeLinecap="butt"
        strokeLinejoin="miter"
      />
      <path
        d="M 11.5,37 C 17,40.5 27,40.5 32.5,37 L 32.5,30 C 32.5,30 41.5,25.5 38.5,19.5 C 34.5,13 25,16 22.5,23.5 L 22.5,27 L 22.5,23.5 C 19,16 9.5,13 6.5,19.5 C 3.5,25.5 11.5,29.5 11.5,29.5 L 11.5,37 z"
        fill={fill}
        stroke={outline}
        strokeWidth={1.5}
      />
      <g fill="none" stroke={detail} strokeWidth={isWhite ? 1.5 : 1.3}>
        <path d="M 11.5,30 C 17,27 27,27 32.5,30" />
        <path d="M 11.5,33.5 C 17,30.5 27,30.5 32.5,33.5" />
        <path d="M 11.5,37 C 17,34 27,34 32.5,37" />
        {!isWhite && (
          <path d="M 32,29.5 C 32,29.5 40.5,25.5 38.03,19.85 C 34.15,14 25,18 22.5,24.5 L 22.5,26.6 L 22.5,24.5 C 20,18 9.91,14 7,19.85 C 4.5,25.5 11.85,28.85 11.85,28.85" />
        )}
      </g>
    </g>
  );
}

const ChessPiece2DInner: React.FC<ChessPiece2DProps> = ({
  type,
  color,
  className,
}) => {
  const isWhite = color === "w";

  let pieceContent: React.ReactNode;
  switch (type) {
    case "p":
      pieceContent = renderPawn(isWhite);
      break;
    case "r":
      pieceContent = renderRook(isWhite);
      break;
    case "n":
      pieceContent = renderKnight(isWhite);
      break;
    case "b":
      pieceContent = renderBishop(isWhite);
      break;
    case "q":
      pieceContent = renderQueen(isWhite);
      break;
    case "k":
      pieceContent = renderKing(isWhite);
      break;
  }

  const hasExplicitSize = className ? /\b(?:w-|h-|size-)/.test(className) : false;
  const wrapperClass = [
    "pointer-events-none block select-none",
    hasExplicitSize ? "" : "h-full w-full",
    className ?? "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <span draggable={false} className={wrapperClass} aria-hidden="true">
      <svg
        viewBox="0 0 45 45"
        aria-hidden="true"
        style={{
          filter: isWhite
            ? "drop-shadow(0 1.5px 1.5px rgba(0,0,0,0.28))"
            : "drop-shadow(0 1.5px 1.5px rgba(0,0,0,0.32))",
        }}
        className="pointer-events-none block h-full w-full select-none"
      >
        {pieceContent}
      </svg>
    </span>
  );
};

export const ChessPiece2D: React.FC<ChessPiece2DProps> =
  React.memo(ChessPiece2DInner);
ChessPiece2D.displayName = "ChessPiece2D";

export default ChessPiece2D;
