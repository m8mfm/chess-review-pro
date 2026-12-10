import { Chess, PieceSymbol, Square } from 'chess.js';
import { OexChessEngine, OexEngineInfo } from '../../modules/oex-chess-engine';
import { PvLine } from '../engine/evaluator';

export type EngineMode = 'oex' | 'cloud_plus_local';

const PIECE_VALS: Record<PieceSymbol, number> = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };

function quickStaticEval(chess: Chess): number {
  if (chess.isCheckmate()) return -9999;
  if (chess.isDraw()) return 0;
  const turn = chess.turn();
  const board = chess.board();
  let score = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p) continue;
      let val = PIECE_VALS[p.type];
      if ((r === 3 || r === 4) && (c === 3 || c === 4)) val += 22;
      score += p.color === turn ? val : -val;
    }
  }
  return score;
}

function localFallbackEval(fen: string, multipv: number): { pvs: PvLine[]; engine: string } {
  const chess = new Chess(fen);
  const moves = chess.moves({ verbose: true });
  const scored: Array<{ uci: string; cp: number }> = [];

  for (const m of moves) {
    chess.move(m);
    const oppMoves = chess.moves({ verbose: true });
    let worstForMover = -quickStaticEval(chess);
    if (oppMoves.length > 0 && oppMoves.some((om) => om.captured)) {
      let bestOpp = -99999;
      for (const om of oppMoves.slice(0, 12)) {
        if (!om.captured && !chess.inCheck()) continue;
        chess.move(om);
        const s = -quickStaticEval(chess);
        if (s > bestOpp) bestOpp = s;
        chess.undo();
      }
      if (bestOpp > -99999) worstForMover = Math.min(worstForMover, -bestOpp);
    }
    chess.undo();
    scored.push({ uci: `${m.from}${m.to}${m.promotion || ''}`, cp: worstForMover });
  }

  scored.sort((a, b) => b.cp - a.cp);
  return {
    pvs: scored.slice(0, multipv).map((s) => ({
      move: s.uci,
      pvMoves: [s.uci],
      cp: s.cp,
      mate: null,
    })),
    engine: 'Built-in Fallback',
  };
}

class EngineService {
  private oexActive = false;
  private activeName = 'Lichess Cloud + Local Fallback';
  private defaultDepth = 14;

  setDefaultDepth(d: number) {
    this.defaultDepth = Math.max(10, Math.min(20, d));
  }

  getDefaultDepth(): number {
    return this.defaultDepth;
  }

  async detectOexEngines(): Promise<OexEngineInfo[]> {
    if (!OexChessEngine.isSupported()) return [];
    try {
      return await OexChessEngine.listEngines();
    } catch {
      return [];
    }
  }

  async connectOex(packageName?: string): Promise<{ connected: boolean; engineName: string }> {
    const list = await this.detectOexEngines();
    if (list.length === 0) {
      this.oexActive = false;
      this.activeName = 'Lichess Cloud + Local Fallback';
      return { connected: false, engineName: this.activeName };
    }
    const target = packageName
      ? list.find((e) => e.packageName === packageName) || list[0]
      : list.find((e) => e.name.toLowerCase().includes('stockfish')) || list[0];

    try {
      const res = await OexChessEngine.startEngine(target.packageName);
      this.oexActive = true;
      this.activeName = res.engineName || target.name;
      return { connected: true, engineName: this.activeName };
    } catch {
      this.oexActive = false;
      this.activeName = 'Lichess Cloud + Local Fallback';
      return { connected: false, engineName: this.activeName };
    }
  }

  getEngineName(): string {
    return this.activeName;
  }

  isOexConnected(): boolean {
    return this.oexActive;
  }

  async evaluatePosition(fen: string, depth?: number, multipv = 3): Promise<{ pvs: PvLine[]; engine: string }> {
    const d = depth ?? this.defaultDepth;
    if (this.oexActive) {
      try {
        const res = await OexChessEngine.evaluatePosition(fen, d, multipv);
        if (res.pvs && res.pvs.length > 0) {
          return { pvs: res.pvs, engine: res.engine };
        }
      } catch {
        this.oexActive = false;
      }
    }

    try {
      const url = `https://lichess.org/api/cloud-eval?fen=${encodeURIComponent(fen)}&multiPv=${multipv}`;
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 2200);
      const resp = await fetch(url, { signal: ctrl.signal });
      clearTimeout(timer);
      if (resp.ok) {
        const data = await resp.json();
        if (data.pvs && data.pvs.length > 0) {
          const turn = fen.split(' ')[1];
          const sign = turn === 'w' ? 1 : -1;
          const pvs: PvLine[] = data.pvs.slice(0, multipv).map((pv: any) => {
            const parts = (pv.moves || '').trim().split(/\s+/).filter(Boolean);
            return {
              move: parts[0] || '',
              pvMoves: parts.slice(0, 6),
              cp: pv.cp !== undefined ? pv.cp * sign : null,
              mate: pv.mate !== undefined ? pv.mate * sign : null,
            };
          });
          if (pvs[0].move) {
            return { pvs, engine: 'Lichess Cloud Stockfish' };
          }
        }
      }
    } catch {
      // Offline or uncached position
    }

    return localFallbackEval(fen, multipv);
  }

  async playBotMove(fen: string, elo: number): Promise<string | null> {
    if (this.oexActive) {
      try {
        const res = await OexChessEngine.playBestMove(fen, elo, 550);
        if (res.move && res.move.length >= 4 && res.move !== '(none)') {
          return res.move;
        }
      } catch {
        this.oexActive = false;
      }
    }
    const evalRes = await this.evaluatePosition(fen, 10, 3);
    if (evalRes.pvs.length === 0) return null;
    if (elo < 1100 && evalRes.pvs.length >= 3 && Math.random() < 0.45) {
      return evalRes.pvs[2].move;
    }
    if (elo < 1500 && evalRes.pvs.length >= 2 && Math.random() < 0.3) {
      return evalRes.pvs[1].move;
    }
    return evalRes.pvs[0].move;
  }

  /**
   * Find the opponent's most dangerous threat if they were allowed to move right now.
   */
  async findThreatArrow(fen: string): Promise<{ from: Square; to: Square } | null> {
    try {
      const chess = new Chess(fen);
      if (chess.inCheck() || chess.isGameOver()) return null;
      const parts = fen.split(' ');
      parts[1] = parts[1] === 'w' ? 'b' : 'w';
      parts[3] = '-'; // clear en passant for null move
      const nullFen = parts.join(' ');
      // Validate nullFen is legal (opponent king not in check)
      const test = new Chess(nullFen);
      if (test.isGameOver()) return null;
      const res = await this.evaluatePosition(nullFen, 11, 1);
      const uci = res.pvs[0]?.move;
      if (uci && uci.length >= 4) {
        return {
          from: uci.slice(0, 2) as Square,
          to: uci.slice(2, 4) as Square,
        };
      }
    } catch {
      // Null move illegal in this position
    }
    return null;
  }
}

export const engineService = new EngineService();
