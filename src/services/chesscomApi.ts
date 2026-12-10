export interface ChessComGameSummary {
  url: string;
  pgn: string;
  endTime: number;
  timeClass: string;
  timeControl: string;
  white: { username: string; rating: number; result: string };
  black: { username: string; rating: number; result: string };
  officialAccuracies?: { white: number; black: number };
}

export async function fetchRecentChessComGames(username: string, limit = 20): Promise<ChessComGameSummary[]> {
  const cleanUser = username.trim().toLowerCase();
  if (!cleanUser) throw new Error('أدخل اسم حساب Chess.com');

  const archResp = await fetch(`https://api.chess.com/pub/player/${encodeURIComponent(cleanUser)}/games/archives`);
  if (!archResp.ok) throw new Error('لم يتم العثور على الحساب في Chess.com');
  const archData = await archResp.json();
  const archives: string[] = archData.archives || [];
  if (archives.length === 0) return [];

  const collected: ChessComGameSummary[] = [];
  for (let i = archives.length - 1; i >= 0 && collected.length < limit; i--) {
    const resp = await fetch(archives[i]);
    if (!resp.ok) continue;
    const data = await resp.json();
    const games: any[] = (data.games || []).slice().reverse();
    for (const g of games) {
      if (g.rules !== 'chess' || !g.pgn) continue;
      collected.push({
        url: g.url,
        pgn: g.pgn,
        endTime: g.end_time || 0,
        timeClass: g.time_class || 'rapid',
        timeControl: g.time_control || '',
        white: {
          username: g.white?.username || 'White',
          rating: g.white?.rating || 1000,
          result: g.white?.result || '',
        },
        black: {
          username: g.black?.username || 'Black',
          rating: g.black?.rating || 1000,
          result: g.black?.result || '',
        },
        officialAccuracies: g.accuracies,
      });
      if (collected.length >= limit) break;
    }
  }
  return collected;
}
