/// <reference lib="webworker" />

import type { BotDifficulty } from "@/types/chess";
import { computeBestMove, type BotMoveResult } from "./botEngine";

export interface BotWorkerRequest {
  requestId: number;
  fen: string;
  difficulty: BotDifficulty;
}

export interface BotWorkerResponse {
  requestId: number;
  result: BotMoveResult | null;
  error?: string;
}

self.addEventListener("message", (event: MessageEvent<BotWorkerRequest>) => {
  const { requestId, fen, difficulty } = event.data;
  try {
    const result = computeBestMove(fen, difficulty);
    const response: BotWorkerResponse = { requestId, result };
    self.postMessage(response);
  } catch (err) {
    const response: BotWorkerResponse = {
      requestId,
      result: null,
      error: err instanceof Error ? err.message : "Bot search failed",
    };
    self.postMessage(response);
  }
});
