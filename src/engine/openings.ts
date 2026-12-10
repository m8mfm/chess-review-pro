import openingsRaw from './openingsData.json';

const OPENINGS_MAP = openingsRaw as Record<string, [string, string]>;

/**
 * Convert a FEN string into EPD (first 4 space-separated fields, matching Lichess chess-openings).
 */
export function fenToEpd(fen: string): string {
  const parts = fen.split(' ');
  return parts.slice(0, 4).join(' ');
}

export function lookupOpeningByFen(fen: string): { eco: string; name: string } | null {
  const epd = fenToEpd(fen);
  const hit = OPENINGS_MAP[epd];
  if (!hit) return null;
  return { eco: hit[0], name: hit[1] };
}
