import { Chess, type Move } from "chess.js";
import type { BotDifficulty, PieceType, Square } from "@/types/chess";

export interface BotMoveResult {
  from: Square;
  to: Square;
  promotion?: PieceType;
  san: string;
  score: number;
  depthReached: number;
  nodes: number;
  elapsedMs: number;
}

const INF = 1_000_000;
const MATE_SCORE = 100_000;

const MATERIAL: Record<PieceType, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20_000,
};

// Standard piece-square tables from White's perspective (index 0 = a8, 63 = h1)
const PST_PAWN = [
   0,  0,  0,  0,  0,  0,  0,  0,
  50, 50, 50, 50, 50, 50, 50, 50,
  10, 10, 20, 30, 30, 20, 10, 10,
   5,  5, 10, 25, 25, 10,  5,  5,
   0,  0,  0, 20, 20,  0,  0,  0,
   5, -5,-10,  0,  0,-10, -5,  5,
   5, 10, 10,-20,-20, 10, 10,  5,
   0,  0,  0,  0,  0,  0,  0,  0,
];

const PST_KNIGHT = [
  -50,-40,-30,-30,-30,-30,-40,-50,
  -40,-20,  0,  0,  0,  0,-20,-40,
  -30,  0, 10, 15, 15, 10,  0,-30,
  -30,  5, 15, 20, 20, 15,  5,-30,
  -30,  0, 15, 20, 20, 15,  0,-30,
  -30,  5, 10, 15, 15, 10,  5,-30,
  -40,-20,  0,  5,  5,  0,-20,-40,
  -50,-40,-30,-30,-30,-30,-40,-50,
];

const PST_BISHOP = [
  -20,-10,-10,-10,-10,-10,-10,-20,
  -10,  0,  0,  0,  0,  0,  0,-10,
  -10,  0,  5, 10, 10,  5,  0,-10,
  -10,  5,  5, 10, 10,  5,  5,-10,
  -10,  0, 10, 10, 10, 10,  0,-10,
  -10, 10, 10, 10, 10, 10, 10,-10,
  -10,  5,  0,  0,  0,  0,  5,-10,
  -20,-10,-10,-10,-10,-10,-10,-20,
];

const PST_ROOK = [
   0,  0,  0,  0,  0,  0,  0,  0,
   5, 10, 10, 10, 10, 10, 10,  5,
  -5,  0,  0,  0,  0,  0,  0, -5,
  -5,  0,  0,  0,  0,  0,  0, -5,
  -5,  0,  0,  0,  0,  0,  0, -5,
  -5,  0,  0,  0,  0,  0,  0, -5,
  -5,  0,  0,  0,  0,  0,  0, -5,
   0,  0,  0,  5,  5,  0,  0,  0,
];

const PST_QUEEN = [
  -20,-10,-10, -5, -5,-10,-10,-20,
  -10,  0,  0,  0,  0,  0,  0,-10,
  -10,  0,  5,  5,  5,  5,  0,-10,
   -5,  0,  5,  5,  5,  5,  0, -5,
    0,  0,  5,  5,  5,  5,  0, -5,
  -10,  5,  5,  5,  5,  5,  0,-10,
  -10,  0,  5,  0,  0,  0,  0,-10,
  -20,-10,-10, -5, -5,-10,-10,-20,
];

const PST_KING_MID = [
  -30,-40,-40,-50,-50,-40,-40,-30,
  -30,-40,-40,-50,-50,-40,-40,-30,
  -30,-40,-40,-50,-50,-40,-40,-30,
  -30,-40,-40,-50,-50,-40,-40,-30,
  -20,-30,-30,-40,-40,-30,-30,-20,
  -10,-20,-20,-20,-20,-20,-20,-10,
   20, 20,  0,  0,  0,  0, 20, 20,
   20, 30, 10,  0,  0, 10, 30, 20,
];

const PST_KING_END = [
  -50,-40,-30,-20,-20,-30,-40,-50,
  -30,-20,-10,  0,  0,-10,-20,-30,
  -30,-10, 20, 30, 30, 20,-10,-30,
  -30,-10, 30, 40, 40, 30,-10,-30,
  -30,-10, 30, 40, 40, 30,-10,-30,
  -30,-10, 20, 30, 30, 20,-10,-30,
  -30,-30,  0,  0,  0,  0,-30,-30,
  -50,-30,-30,-30,-30,-30,-30,-50,
];

const PST: Record<PieceType, number[]> = {
  p: PST_PAWN,
  n: PST_KNIGHT,
  b: PST_BISHOP,
  r: PST_ROOK,
  q: PST_QUEEN,
  k: PST_KING_MID,
};

function evaluateBoard(chess: Chess): number {
  const board = chess.board();
  let whiteMat = 0;
  let blackMat = 0;
  let whiteBishops = 0;
  let blackBishops = 0;
  let score = 0;

  for (let r = 0; r < 8; r++) {
    const row = board[r];
    for (let c = 0; c < 8; c++) {
      const piece = row[c];
      if (!piece) continue;
      const type = piece.type as PieceType;
      if (type !== "k") {
        if (piece.color === "w") whiteMat += MATERIAL[type];
        else blackMat += MATERIAL[type];
      }
      if (type === "b") {
        if (piece.color === "w") whiteBishops += 1;
        else blackBishops += 1;
      }
    }
  }

  const isEndgame = whiteMat + blackMat <= 2600;

  for (let r = 0; r < 8; r++) {
    const row = board[r];
    for (let c = 0; c < 8; c++) {
      const piece = row[c];
      if (!piece) continue;
      const type = piece.type as PieceType;
      const idx = piece.color === "w" ? r * 8 + c : (7 - r) * 8 + c;
      const table = type === "k" && isEndgame ? PST_KING_END : PST[type];
      const val = MATERIAL[type] + table[idx];
      score += piece.color === "w" ? val : -val;
    }
  }

  // Bishop pair bonus
  if (whiteBishops >= 2) score += 30;
  if (blackBishops >= 2) score -= 30;

  return chess.turn() === "w" ? score : -score;
}

function moveOrderScore(move: Move): number {
  let score = 0;
  if (move.captured) {
    // MVV-LVA: prioritize high-value victim captured by low-value attacker
    const victimVal = MATERIAL[move.captured as PieceType];
    const attackerVal = MATERIAL[move.piece as PieceType];
    score += 10_000 + victimVal * 10 - attackerVal;
  }
  if (move.promotion) {
    score += 8_000 + MATERIAL[move.promotion as PieceType];
  }
  if (move.san.includes("#")) {
    score += 100_000;
  } else if (move.san.includes("+")) {
    score += 300;
  }
  if (move.flags.includes("k") || move.flags.includes("q")) {
    score += 120;
  }
  return score;
}

interface SearchContext {
  nodes: number;
  deadline: number;
  aborted: boolean;
}

function quiescence(
  chess: Chess,
  alpha: number,
  beta: number,
  qDepth: number,
  ctx: SearchContext
): number {
  ctx.nodes += 1;
  if ((ctx.nodes & 511) === 0 && Date.now() >= ctx.deadline) {
    ctx.aborted = true;
    return 0;
  }

  const standPat = evaluateBoard(chess);
  if (standPat >= beta) return beta;
  if (standPat > alpha) alpha = standPat;
  if (qDepth <= 0) return alpha;

  const moves = chess
    .moves({ verbose: true })
    .filter((m) => m.captured !== undefined || m.promotion !== undefined);

  if (moves.length === 0) return alpha;
  moves.sort((a, b) => moveOrderScore(b) - moveOrderScore(a));

  for (const move of moves) {
    chess.move(move);
    const score = -quiescence(chess, -beta, -alpha, qDepth - 1, ctx);
    chess.undo();

    if (ctx.aborted) return 0;
    if (score >= beta) return beta;
    if (score > alpha) alpha = score;
  }

  return alpha;
}

function negamax(
  chess: Chess,
  depth: number,
  ply: number,
  alpha: number,
  beta: number,
  qDepth: number,
  ctx: SearchContext
): number {
  ctx.nodes += 1;
  if ((ctx.nodes & 511) === 0 && Date.now() >= ctx.deadline) {
    ctx.aborted = true;
    return 0;
  }

  if (chess.isCheckmate()) {
    return -MATE_SCORE + ply;
  }
  if (
    chess.isStalemate() ||
    chess.isDraw() ||
    chess.isThreefoldRepetition() ||
    chess.isInsufficientMaterial()
  ) {
    return 0;
  }

  if (depth <= 0) {
    return qDepth > 0
      ? quiescence(chess, alpha, beta, qDepth, ctx)
      : evaluateBoard(chess);
  }

  const moves = chess.moves({ verbose: true });
  if (moves.length === 0) return 0;
  moves.sort((a, b) => moveOrderScore(b) - moveOrderScore(a));

  let best = -INF;
  for (const move of moves) {
    chess.move(move);
    const score = -negamax(chess, depth - 1, ply + 1, -beta, -alpha, qDepth, ctx);
    chess.undo();

    if (ctx.aborted) return 0;
    if (score > best) best = score;
    if (score > alpha) alpha = score;
    if (alpha >= beta) break;
  }

  return best;
}

export function computeBestMove(
  fen: string,
  difficulty: BotDifficulty
): BotMoveResult | null {
  const startedAt = Date.now();
  const chess = new Chess(fen);
  const rootMoves = chess.moves({ verbose: true });
  if (rootMoves.length === 0) return null;

  if (rootMoves.length === 1) {
    const only = rootMoves[0];
    return {
      from: only.from as Square,
      to: only.to as Square,
      promotion: only.promotion as PieceType | undefined,
      san: only.san,
      score: 0,
      depthReached: 1,
      nodes: 1,
      elapsedMs: Date.now() - startedAt,
    };
  }

  const config =
    difficulty === "easy"
      ? { maxDepth: 1, qDepth: 0, budgetMs: 80, noiseCp: 160 }
      : difficulty === "medium"
      ? { maxDepth: 3, qDepth: 1, budgetMs: 180, noiseCp: 24 }
      : { maxDepth: 4, qDepth: 2, budgetMs: 350, noiseCp: 0 };

  const ctx: SearchContext = {
    nodes: 0,
    deadline: startedAt + config.budgetMs,
    aborted: false,
  };

  rootMoves.sort((a, b) => moveOrderScore(b) - moveOrderScore(a));

  let bestMove: Move = rootMoves[0];
  let bestScore = -INF;
  let depthReached = 0;

  for (let depth = 1; depth <= config.maxDepth; depth++) {
    let alpha = -INF;
    const beta = INF;
    const scored: { move: Move; score: number }[] = [];

    for (const move of rootMoves) {
      chess.move(move);
      const score = -negamax(
        chess,
        depth - 1,
        1,
        -beta,
        -alpha,
        config.qDepth,
        ctx
      );
      chess.undo();

      if (ctx.aborted) break;
      scored.push({ move, score });
      if (score > alpha) alpha = score;
    }

    if (ctx.aborted && depth > 1) {
      break;
    }

    if (scored.length > 0) {
      scored.sort((a, b) => b.score - a.score);
      // Re-order root moves from previous iteration for sharper alpha-beta cutoffs
      rootMoves.length = 0;
      for (const s of scored) rootMoves.push(s.move);

      if (difficulty === "easy" && depth === config.maxDepth) {
        // Controlled natural imprecision: pick weighted among top 4 moves
        const top = scored.slice(0, Math.min(4, scored.length));
        const maxS = top[0].score;
        const candidates = top.filter((c) => maxS - c.score <= 220);
        const pick =
          Math.random() < 0.55 || candidates.length === 1
            ? candidates[0]
            : candidates[Math.floor(Math.random() * candidates.length)];
        bestMove = pick.move;
        bestScore = pick.score;
      } else if (config.noiseCp > 0 && depth === config.maxDepth) {
        const bestS = scored[0].score;
        const near = scored.filter((c) => bestS - c.score <= config.noiseCp);
        const pick = near[Math.floor(Math.random() * near.length)];
        bestMove = pick.move;
        bestScore = pick.score;
      } else {
        bestMove = scored[0].move;
        bestScore = scored[0].score;
      }
      depthReached = depth;
    }

    if (bestScore >= MATE_SCORE - 20) break;
    if (Date.now() >= ctx.deadline) break;
  }

  return {
    from: bestMove.from as Square,
    to: bestMove.to as Square,
    promotion: bestMove.promotion as PieceType | undefined,
    san: bestMove.san,
    score: bestScore,
    depthReached,
    nodes: ctx.nodes,
    elapsedMs: Date.now() - startedAt,
  };
}
