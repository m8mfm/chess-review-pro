import { EventSubscription, requireOptionalNativeModule } from 'expo-modules-core';

export interface OexEngineInfo {
  packageName: string;
  name: string;
  nativeDir: string;
}

export interface OexPvLine {
  multipv: number;
  move: string;
  pvMoves?: string[];
  cp: number | null;
  mate: number | null;
}

export interface OexEvalResult {
  pvs: OexPvLine[];
  engine: string;
}

interface OexNativeInterface {
  listEngines(): Promise<OexEngineInfo[]>;
  startEngine(packageName: string): Promise<{ ok: boolean; engineName: string }>;
  evaluatePosition(fen: string, depth: number, multipv: number): Promise<OexEvalResult>;
  playBestMove(fen: string, elo: number, moveTimeMs: number): Promise<{ move: string; engine: string }>;
  stopEngine(): Promise<boolean>;
  consumeInitialSharedPgn(): Promise<string | null>;
  addListener(eventName: string, listener: (event: { pgn: string }) => void): EventSubscription;
}

const NativeOex = requireOptionalNativeModule<OexNativeInterface>('OexChessEngine');

export const OexChessEngine = {
  isSupported(): boolean {
    return NativeOex != null;
  },
  async listEngines(): Promise<OexEngineInfo[]> {
    if (!NativeOex) return [];
    return NativeOex.listEngines();
  },
  async startEngine(packageName: string): Promise<{ ok: boolean; engineName: string }> {
    if (!NativeOex) throw new Error('OEX native module not available in this build');
    return NativeOex.startEngine(packageName);
  },
  async evaluatePosition(fen: string, depth: number, multipv: number): Promise<OexEvalResult> {
    if (!NativeOex) throw new Error('OEX native module not available in this build');
    return NativeOex.evaluatePosition(fen, depth, multipv);
  },
  async playBestMove(fen: string, elo: number, moveTimeMs = 600): Promise<{ move: string; engine: string }> {
    if (!NativeOex) throw new Error('OEX native module not available in this build');
    return NativeOex.playBestMove(fen, elo, moveTimeMs);
  },
  async stopEngine(): Promise<boolean> {
    if (!NativeOex) return true;
    return NativeOex.stopEngine();
  },
  async consumeInitialSharedPgn(): Promise<string | null> {
    if (!NativeOex) return null;
    try {
      return await NativeOex.consumeInitialSharedPgn();
    } catch {
      return null;
    }
  },
  addSharedPgnListener(callback: (pgn: string) => void): () => void {
    if (!NativeOex || typeof NativeOex.addListener !== 'function') {
      return () => {};
    }
    const sub = NativeOex.addListener('onSharedPgn', (ev) => {
      if (ev?.pgn) callback(ev.pgn);
    });
    return () => sub.remove();
  },
};
