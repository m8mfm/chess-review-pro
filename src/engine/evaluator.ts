import { Chess, Move, PieceSymbol, Color, Square } from 'chess.js';
import { lookupOpeningByFen } from './openings';

export type MoveLabel =
  | 'Book'
  | 'Forced'
  | 'Brilliant'
  | 'Great'
  | 'Best'
  | 'Excellent'
  | 'Good'
  | 'Inaccuracy'
  | 'Mistake'
  | 'Miss'
  | 'Blunder';

export interface PvLine {
  move: string; // UCI e.g. e2e4
  pvMoves?: string[];
  cp: number | null;
  mate: number | null;
}

export interface EngineLineDisplay {
  evalText: string;
  sanMoves: string[];
  uciMoves: string[];
}

export interface PositionEval {
  terminal: boolean;
  checkmate: boolean;
  legalCount: number;
  pvs: PvLine[];
  turn: Color;
}

export interface MoveReview {
  ply: number;
  moveNumber: number;
  side: Color;
  san: string;
  uci: string;
  from: Square;
  to: Square;
  fenBefore: string;
  fenAfter: string;
  label: MoveLabel;
  accuracy: number;
  deltaEp: number;
  evalWhiteCp: number;
  evalWhiteMate: number | null;
  bestMoveUci: string;
  bestMoveSan: string;
  bestFrom: Square;
  bestTo: Square;
  phase: 'opening' | 'middlegame' | 'endgame';
  coachComment: string;
  topLines?: EngineLineDisplay[];
}

export interface SideSummary {
  username: string;
  elo: number;
  accuracy: number;
  estimatedRating: number;
  phases: {
    opening: number | null;
    middlegame: number | null;
    endgame: number | null;
  };
  counts: Record<MoveLabel, number>;
}

export interface FullGameReview {
  opening: string;
  result: string;
  white: SideSummary;
  black: SideSummary;
  moves: MoveReview[];
  engineName: string;
}

// Calibrated V4.2 Parameters (empirically fit across 19+ games, Elo 900 -> 3485)
export const CALIBRATED_V42 = {
  slope: 0.00332,
  acc_b: 0.0347,
  acc_pow: 1.45,
  cp_blend: 1.164,
  harm_w: 0.094,
  vol_w: 0.529,
  book_w: 0.207,
  rating_c0: 784.2,
  rating_c_elo: 0.541,
  rating_c_acc: 38.5, // softened slope calibrated with blind test
  rating_c_opp: 4.5,
  rating_cap_offset: 740.2,
  rating_cap_soft: 414.0,
};

const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

export function scoreToCp(cp: number | null, mate: number | null): number {
  if (mate !== null && mate !== undefined) {
    return mate > 0
      ? 10000 - Math.min(Math.abs(mate), 50) * 100
      : -10000 + Math.min(Math.abs(mate), 50) * 100;
  }
  return cp ?? 0;
}

export function cpToEp(cp: number | null, mate: number | null): number {
  if (mate !== null && mate !== undefined) {
    if (mate > 0) return Math.max(0.96, 1.0 - 0.002 * Math.min(mate, 20));
    return Math.min(0.04, 0.002 * Math.min(Math.abs(mate), 20));
  }
  const c = Math.max(-2500, Math.min(2500, cp ?? 0));
  return 1.0 / (1.0 + Math.exp(-CALIBRATED_V42.slope * c));
}

function nonPawnMaterial(chess: Chess): number {
  let total = 0;
  const board = chess.board();
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (p && p.type !== 'p' && p.type !== 'k') {
        total += PIECE_VALUES[p.type];
      }
    }
  }
  return total;
}

function getAttackersCount(chess: Chess, targetSq: Square, attackerColor: Color): { count: number; minVal: number } {
  // Use a cloned board flipping turn to attackerColor to inspect legal captures onto targetSq
  const fenParts = chess.fen().split(' ');
  fenParts[1] = attackerColor;
  fenParts[3] = '-'; // clear en passant to avoid invalid fen on turn flip
  try {
    const probe = new Chess(fenParts.join(' '));
    const caps = probe.moves({ verbose: true }).filter((m) => m.to === targetSq);
    if (caps.length === 0) return { count: 0, minVal: 99 };
    let minVal = 99;
    for (const m of caps) {
      const v = PIECE_VALUES[m.piece];
      if (v < minVal) minVal = v;
    }
    return { count: caps.length, minVal };
  } catch {
    return { count: 0, minVal: 99 };
  }
}

function isGenuineSacrifice(boardBefore: Chess, moveObj: Move, boardAfter: Chess): boolean {
  const color = boardBefore.turn();
  const opp: Color = color === 'w' ? 'b' : 'w';
  const capturedVal = moveObj.captured ? PIECE_VALUES[moveObj.captured] : 0;

  // 1. Active sacrifice on destination square
  const movedPiece = boardAfter.get(moveObj.to);
  if (movedPiece && PIECE_VALUES[movedPiece.type] >= 3) {
    const mVal = PIECE_VALUES[movedPiece.type];
    const att = getAttackersCount(boardAfter, moveObj.to, opp);
    const dfn = getAttackersCount(boardAfter, moveObj.to, color);
    if (att.count > 0) {
      if (
        (dfn.count === 0 && mVal > capturedVal) ||
        (att.minVal < mVal && mVal > capturedVal) ||
        (att.count > dfn.count && mVal > capturedVal)
      ) {
        return true;
      }
    }
  }

  // 2. Passive/Counter-sacrifice: another non-pawn piece left hanging en prise
  const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const ranks = ['1', '2', '3', '4', '5', '6', '7', '8'];
  for (const r of ranks) {
    for (const f of files) {
      const sq = `${f}${r}` as Square;
      if (sq === moveObj.to) continue;
      const p = boardAfter.get(sq);
      if (!p || p.color !== color || PIECE_VALUES[p.type] < 3) continue;
      const pVal = PIECE_VALUES[p.type];
      const att = getAttackersCount(boardAfter, sq, opp);
      if (att.count === 0) continue;
      const dfn = getAttackersCount(boardAfter, sq, color);
      if ((dfn.count === 0 && pVal > capturedVal) || (att.minVal < pVal && pVal > capturedVal)) {
        return true;
      }
    }
  }

  return false;
}

export function aggregateAccuracy(scores: Array<{ acc: number; w: number }>): number {
  if (scores.length === 0) return 100.0;
  const wSum = scores.reduce((s, x) => s + x.w, 0);
  const wMean = scores.reduce((s, x) => s + x.acc * x.w, 0) / Math.max(wSum, 1e-9);
  const eps = 4.0;
  const hMeanRaw = scores.length / scores.reduce((s, x) => s + 1.0 / (x.acc + eps), 0) - eps;
  const hMean = Math.max(0.0, Math.min(100.0, hMeanRaw));
  const hw = CALIBRATED_V42.harm_w;
  return Math.round(((1.0 - hw) * wMean + hw * hMean) * 10) / 10;
}

export function estimateGameRating(
  pAcc: number,
  oAcc: number,
  avgElo: number,
  resultForSide: number,
  mistakes: number,
  blunders: number,
  openingAcc: number | null
): number {
  const p = CALIBRATED_V42;
  let raw =
    p.rating_c0 +
    p.rating_c_elo * avgElo +
    p.rating_c_acc * (pAcc - 75.0) +
    p.rating_c_opp * (oAcc - 75.0);

  if (resultForSide === 0.0) {
    if (openingAcc !== null && openingAcc < 62.0 && mistakes + blunders >= 3) {
      raw -= 550.0 + (mistakes + blunders - 3) * 100.0;
    } else if (mistakes + blunders * 2 >= 5 && pAcc < 74.0) {
      raw -= 250.0;
    }
  }

  const ceiling = avgElo + p.rating_cap_offset;
  const cs = p.rating_cap_soft;
  if (raw > ceiling - cs) {
    const excess = raw - (ceiling - cs);
    raw = ceiling - cs + cs * Math.tanh(excess / Math.max(1.0, cs));
  }
  const clamped = Math.max(100, Math.min(3200, raw));
  return Math.round(clamped / 50) * 50;
}

function buildCoachComment(label: MoveLabel, san: string, bestSan: string, openingName: string): string {
  switch (label) {
    case 'Book':
      return openingName ? `Book move (${openingName})` : `${san} is a known book move.`;
    case 'Forced':
      return `${san} is the only legal move in this position.`;
    case 'Brilliant':
      return `${san} is brilliant! A decisive tactical sacrifice that keeps a winning edge.`;
    case 'Great':
      return `${san} is a great move — the only strong continuation in a critical spot.`;
    case 'Best':
      return `${san} is the top engine choice.`;
    case 'Excellent':
      return `${san} is an excellent move, almost as strong as ${bestSan}.`;
    case 'Good':
      return `${san} is a solid move, though ${bestSan} was slightly sharper.`;
    case 'Inaccuracy':
      return `${san} is a slight inaccuracy. ${bestSan} kept better control.`;
    case 'Mistake':
      return `${san} is a mistake that gives away clear advantage. Better was ${bestSan}.`;
    case 'Miss':
      return `${san} missed a big tactical chance! ${bestSan} punished your opponent.`;
    case 'Blunder':
      return `${san} is a blunder! ${bestSan} was needed to stay in the game.`;
  }
}

export const LABEL_META: Record<MoveLabel, { symbol: string; color: string; bg: string }> = {
  Brilliant: { symbol: '!!', color: '#FFFFFF', bg: '#26C2A3' },
  Great: { symbol: '!', color: '#FFFFFF', bg: '#749BBF' },
  Best: { symbol: '★', color: '#FFFFFF', bg: '#81B64C' },
  Excellent: { symbol: '👍', color: '#FFFFFF', bg: '#96BC4B' },
  Good: { symbol: '✓', color: '#FFFFFF', bg: '#95AF8A' },
  Book: { symbol: '📖', color: '#FFFFFF', bg: '#A88B65' },
  Forced: { symbol: '→', color: '#FFFFFF', bg: '#7C7A77' },
  Inaccuracy: { symbol: '?!', color: '#FFFFFF', bg: '#F7C631' },
  Mistake: { symbol: '?', color: '#FFFFFF', bg: '#E58F2A' },
  Miss: { symbol: '×', color: '#FFFFFF', bg: '#EE5D43' },
  Blunder: { symbol: '??', color: '#FFFFFF', bg: '#FA412D' },
};

export async function reviewPgnGame(
  pgnText: string,
  evaluateFn: (fen: string, depth: number, multipv: number) => Promise<{ pvs: PvLine[]; engine: string }>,
  onProgress?: (done: number, total: number) => void,
  baseDepth = 13
): Promise<FullGameReview> {
  const chess = new Chess();
  chess.loadPgn(pgnText);
  const headers = chess.header();
  const whiteName = headers.White || 'White';
  const blackName = headers.Black || 'Black';
  const whiteElo = parseInt(headers.WhiteElo || '1000', 10) || 1000;
  const blackElo = parseInt(headers.BlackElo || '1000', 10) || 1000;
  const result = headers.Result || '*';
  const wRes = result === '1-0' ? 1.0 : result === '0-1' ? 0.0 : 0.5;
  const bRes = 1.0 - wRes;

  const verboseMoves = chess.history({ verbose: true });
  const totalPlies = verboseMoves.length;

  // Detect book moves flexibly
  const replay = new Chess();
  const inBook: boolean[] = [];
  let outStreak = 0;
  let detectedOpening = '';
  for (const mv of verboseMoves) {
    replay.move(mv);
    const op = lookupOpeningByFen(replay.fen());
    if (op && outStreak <= 1) {
      detectedOpening = `${op.eco} ${op.name}`;
      inBook.push(true);
      outStreak = 0;
    } else {
      inBook.push(false);
      outStreak++;
    }
  }

  // Evaluate each unique board position ONCE
  const posEvals: PositionEval[] = [];
  const evalBoard = new Chess();
  let engineNameUsed = 'Engine';

  for (let idx = 0; idx <= totalPlies; idx++) {
    onProgress?.(idx, totalPlies);
    const legalMoves = evalBoard.moves();
    const legalCount = legalMoves.length;
    if (evalBoard.isGameOver() || legalCount === 0) {
      posEvals.push({
        terminal: true,
        checkmate: evalBoard.isCheckmate(),
        legalCount,
        pvs: [],
        turn: evalBoard.turn(),
      });
    } else {
      const res = await evaluateFn(evalBoard.fen(), baseDepth, Math.min(3, legalCount));
      engineNameUsed = res.engine || engineNameUsed;
      posEvals.push({
        terminal: false,
        checkmate: false,
        legalCount,
        pvs: res.pvs,
        turn: evalBoard.turn(),
      });
    }
    if (idx < totalPlies) {
      evalBoard.move(verboseMoves[idx]);
    }
  }

  const emptyCounts = (): Record<MoveLabel, number> => ({
    Book: 0,
    Forced: 0,
    Brilliant: 0,
    Great: 0,
    Best: 0,
    Excellent: 0,
    Good: 0,
    Inaccuracy: 0,
    Mistake: 0,
    Miss: 0,
    Blunder: 0,
  });

  const counts = { w: emptyCounts(), b: emptyCounts() };
  const sideScores = { w: [] as Array<{ acc: number; w: number }>, b: [] as Array<{ acc: number; w: number }> };
  const phaseScores = {
    w: { opening: [] as Array<{ acc: number; w: number }>, middlegame: [] as Array<{ acc: number; w: number }>, endgame: [] as Array<{ acc: number; w: number }> },
    b: { opening: [] as Array<{ acc: number; w: number }>, middlegame: [] as Array<{ acc: number; w: number }>, endgame: [] as Array<{ acc: number; w: number }> },
  };

  const moveReviews: MoveReview[] = [];
  const walk = new Chess();
  let prevOppDrop = 0.0;

  for (let i = 0; i < totalPlies; i++) {
    const mv = verboseMoves[i];
    const side = mv.color;
    const fenBefore = walk.fen();
    const npm = nonPawnMaterial(walk);
    const phase: 'opening' | 'middlegame' | 'endgame' =
      inBook[i] || (i < 16 && npm >= 48) ? 'opening' : npm <= 24 ? 'endgame' : 'middlegame';

    const bInfo = posEvals[i];
    const aInfo = posEvals[i + 1];
    const uci = `${mv.from}${mv.to}${mv.promotion || ''}`;

    const boardBefore = new Chess(fenBefore);
    walk.move(mv);
    const fenAfter = walk.fen();

    const p0 = bInfo.pvs[0];
    const epBest = p0 ? cpToEp(p0.cp, p0.mate) : 0.5;
    const cpBest = p0 ? Math.max(-1200, Math.min(1200, scoreToCp(p0.cp, p0.mate))) : 0;
    const bestUci = p0 ? p0.move : uci;

    let bestSan = mv.san;
    let bestFrom = mv.from;
    let bestTo = mv.to;
    if (bestUci && bestUci.length >= 4) {
      bestFrom = bestUci.slice(0, 2) as Square;
      bestTo = bestUci.slice(2, 4) as Square;
      try {
        const tmp = new Chess(fenBefore);
        const bm = tmp.move({
          from: bestFrom,
          to: bestTo,
          promotion: bestUci.length > 4 ? (bestUci[4] as PieceSymbol) : undefined,
        });
        if (bm) bestSan = bm.san;
      } catch {
        bestSan = bestUci;
      }
    }

    let epAfter = epBest;
    let cpAfter = cpBest;
    if (aInfo.terminal) {
      epAfter = aInfo.checkmate ? 1.0 : 0.5;
      cpAfter = aInfo.checkmate ? 1200 : 0;
    } else if (aInfo.pvs.length > 0) {
      const q0 = aInfo.pvs[0];
      epAfter = 1.0 - cpToEp(q0.cp, q0.mate);
      cpAfter = -Math.max(-1200, Math.min(1200, scoreToCp(q0.cp, q0.mate)));
    }

    const deltaEp = uci === bestUci ? 0.0 : Math.max(0.0, epBest - epAfter);
    const deltaCp = uci === bestUci ? 0.0 : Math.max(0.0, cpBest - cpAfter);

    let sharp = 0.0;
    if (bInfo.pvs.length >= 2) {
      const p1 = bInfo.pvs[1];
      sharp = Math.max(0.0, epBest - cpToEp(p1.cp, p1.mate));
    }

    let label: MoveLabel;
    let acc: number;
    let weight: number;

    if (inBook[i] && deltaEp <= 0.04) {
      label = 'Book';
      acc = 100.0;
      weight = CALIBRATED_V42.book_w;
    } else if (bInfo.legalCount === 1) {
      label = 'Forced';
      acc = 100.0;
      weight = 0.2;
    } else {
      const effDrop = deltaEp * 100.0 + CALIBRATED_V42.cp_blend * (Math.min(deltaCp, 600.0) / 100.0);
      acc = Math.max(0.0, Math.min(100.0, 100.0 * Math.exp(-CALIBRATED_V42.acc_b * Math.pow(effDrop, CALIBRATED_V42.acc_pow))));
      weight = 1.0 + CALIBRATED_V42.vol_w * sharp;

      // V4.2 Brilliant detector (accepted OR declined decisive sacrifice)
      let isBrilliant = false;
      if (deltaEp <= 0.020 && Math.abs(cpBest) < 1200 && epAfter >= 0.65) {
        if (isGenuineSacrifice(boardBefore, mv, walk)) {
          let acceptedInTopLine = false;
          if (aInfo.pvs.length > 0) {
            const oppBestUci = aInfo.pvs[0].move;
            if (oppBestUci && oppBestUci.length >= 4) {
              const oppTo = oppBestUci.slice(2, 4) as Square;
              const sacPiece = walk.get(oppTo);
              const myCapVal = mv.captured ? PIECE_VALUES[mv.captured] : 0;
              const sacVal = sacPiece ? PIECE_VALUES[sacPiece.type] : 0;
              if (sacVal >= 3 && sacVal > myCapVal) {
                acceptedInTopLine = true;
              }
            }
          }
          if (acceptedInTopLine || (sharp >= 0.14 && deltaEp <= 0.005)) {
            isBrilliant = true;
          }
        }
      }

      if (isBrilliant) label = 'Brilliant';
      else if (deltaEp === 0.0 && sharp >= 0.14) label = 'Great';
      else if (prevOppDrop >= 0.15 && deltaEp >= 0.10) label = 'Miss';
      else if (deltaEp === 0.0) label = 'Best';
      else if (deltaEp <= 0.02) label = 'Excellent';
      else if (deltaEp <= 0.05) label = 'Good';
      else if (deltaEp <= 0.10) label = 'Inaccuracy';
      else if (deltaEp <= 0.20) label = 'Mistake';
      else label = 'Blunder';
    }

    prevOppDrop = deltaEp;
    sideScores[side].push({ acc, w: weight });
    phaseScores[side][phase].push({ acc, w: weight });
    counts[side][label]++;

    // White POV eval after move
    let evalWhiteCp = 0;
    let evalWhiteMate: number | null = null;
    if (aInfo.terminal) {
      if (aInfo.checkmate) {
        evalWhiteMate = side === 'w' ? 0 : -0;
        evalWhiteCp = side === 'w' ? 10000 : -10000;
      }
    } else if (aInfo.pvs.length > 0) {
      const q0 = aInfo.pvs[0];
      const sign = aInfo.turn === 'w' ? 1 : -1;
      evalWhiteCp = (q0.cp ?? 0) * sign;
      evalWhiteMate = q0.mate !== null ? q0.mate * sign : null;
    }

    // Build top 3 MultiPV lines for the position AFTER this move (next side to move)
    const topLines: EngineLineDisplay[] = [];
    if (!aInfo.terminal && aInfo.pvs.length > 0) {
      const signAfter = aInfo.turn === 'w' ? 1 : -1;
      for (const pv of aInfo.pvs.slice(0, 3)) {
        const uciArr = pv.pvMoves && pv.pvMoves.length > 0 ? pv.pvMoves : [pv.move];
        const sanArr: string[] = [];
        try {
          const tmp = new Chess(fenAfter);
          for (const u of uciArr) {
            if (!u || u.length < 4) break;
            const resMv = tmp.move({
              from: u.slice(0, 2) as Square,
              to: u.slice(2, 4) as Square,
              promotion: u.length === 5 ? (u[4] as PieceSymbol) : 'q',
            });
            if (!resMv) break;
            sanArr.push(resMv.san);
          }
        } catch {}
        let evalStr = '0.0';
        if (pv.mate !== null && pv.mate !== undefined) {
          const m = pv.mate * signAfter;
          evalStr = m > 0 ? `+M${m}` : `-M${Math.abs(m)}`;
        } else if (pv.cp !== null && pv.cp !== undefined) {
          const p = (pv.cp * signAfter) / 100;
          evalStr = `${p >= 0 ? '+' : ''}${p.toFixed(1)}`;
        }
        if (sanArr.length > 0) {
          topLines.push({ evalText: evalStr, sanMoves: sanArr, uciMoves: uciArr.slice(0, sanArr.length) });
        }
      }
    }

    moveReviews.push({
      ply: i + 1,
      moveNumber: Math.floor(i / 2) + 1,
      side,
      san: mv.san,
      uci,
      from: mv.from,
      to: mv.to,
      fenBefore,
      fenAfter,
      label,
      accuracy: Math.round(acc * 10) / 10,
      deltaEp: Math.round(deltaEp * 1000) / 1000,
      evalWhiteCp,
      evalWhiteMate,
      bestMoveUci: bestUci,
      bestMoveSan: bestSan,
      bestFrom,
      bestTo,
      phase,
      coachComment: buildCoachComment(label, mv.san, bestSan, detectedOpening),
      topLines,
    });
  }

  const wAcc = aggregateAccuracy(sideScores.w);
  const bAcc = aggregateAccuracy(sideScores.b);
  const wPhases = {
    opening: phaseScores.w.opening.length ? aggregateAccuracy(phaseScores.w.opening) : null,
    middlegame: phaseScores.w.middlegame.length ? aggregateAccuracy(phaseScores.w.middlegame) : null,
    endgame: phaseScores.w.endgame.length ? aggregateAccuracy(phaseScores.w.endgame) : null,
  };
  const bPhases = {
    opening: phaseScores.b.opening.length ? aggregateAccuracy(phaseScores.b.opening) : null,
    middlegame: phaseScores.b.middlegame.length ? aggregateAccuracy(phaseScores.b.middlegame) : null,
    endgame: phaseScores.b.endgame.length ? aggregateAccuracy(phaseScores.b.endgame) : null,
  };

  const avgElo = (whiteElo + blackElo) / 2.0;

  return {
    opening: detectedOpening || 'Unknown Opening',
    result,
    engineName: engineNameUsed,
    white: {
      username: whiteName,
      elo: whiteElo,
      accuracy: wAcc,
      estimatedRating: estimateGameRating(wAcc, bAcc, avgElo, wRes, counts.w.Mistake, counts.w.Blunder, wPhases.opening),
      phases: wPhases,
      counts: counts.w,
    },
    black: {
      username: blackName,
      elo: blackElo,
      accuracy: bAcc,
      estimatedRating: estimateGameRating(bAcc, wAcc, avgElo, bRes, counts.b.Mistake, counts.b.Blunder, bPhases.opening),
      phases: bPhases,
      counts: counts.b,
    },
    moves: moveReviews,
  };
}
