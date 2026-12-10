import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Chess, Square } from 'chess.js';
import * as Haptics from 'expo-haptics';
import { BoardThemeId } from '../engine/boardThemes';
import { ChessBoard60fps } from '../components/ChessBoard60fps';
import { EvalBar } from '../components/EvalBar';
import { engineService } from '../services/engineService';
import { soundService } from '../services/soundService';

interface PlayVsEngineScreenProps {
  initialFen: string;
  title?: string;
  initialElo: number;
  userPlaysBlack?: boolean;
  themeId: BoardThemeId;
  onBack: () => void;
}

const ELO_PRESETS = [800, 1100, 1400, 1700, 2000, 2400, 2800];

export const PlayVsEngineScreen: React.FC<PlayVsEngineScreenProps> = ({
  initialFen,
  title = 'العب ضد Stockfish',
  initialElo,
  userPlaysBlack = false,
  themeId,
  onBack,
}) => {
  const { width, height } = useWindowDimensions();
  const isLandscape = width >= 720 && width > height;

  const [fenHistory, setFenHistory] = useState<string[]>([initialFen]);
  const [lastMove, setLastMove] = useState<{ from: Square; to: Square } | null>(null);
  const [elo, setElo] = useState<number>(initialElo);
  const [flipped, setFlipped] = useState<boolean>(userPlaysBlack);
  const [thinking, setThinking] = useState<boolean>(false);
  const [evalWhiteCp, setEvalWhiteCp] = useState<number>(0);
  const [evalWhiteMate, setEvalWhiteMate] = useState<number | null>(null);
  const [hintArrow, setHintArrow] = useState<{ from: Square; to: Square; color: string } | null>(null);
  const [statusText, setStatusText] = useState<string>('دورك للعب');

  const currentFen = fenHistory[fenHistory.length - 1];
  const userColor = flipped ? 'b' : 'w';

  const triggerEngineMove = async (fen: string) => {
    const chess = new Chess(fen);
    if (chess.isGameOver()) {
      updateStatus(chess);
      return;
    }
    setThinking(true);
    setStatusText(`Stockfish (${elo} Elo) يفكّر...`);
    try {
      const uci = await engineService.playBotMove(fen, elo);
      if (uci && uci.length >= 4) {
        const mv = chess.move({
          from: uci.slice(0, 2) as Square,
          to: uci.slice(2, 4) as Square,
          promotion: (uci[4] as any) || 'q',
        });
        if (mv) {
          const nextFen = chess.fen();
          setFenHistory((prev) => [...prev, nextFen]);
          setLastMove({ from: mv.from, to: mv.to });
          soundService.playForSan(mv.san);
          updateStatus(chess);
          refreshEval(nextFen);
        }
      }
    } finally {
      setThinking(false);
    }
  };

  const refreshEval = async (fen: string) => {
    try {
      const res = await engineService.evaluatePosition(fen, 10, 1);
      if (res.pvs.length > 0) {
        const p0 = res.pvs[0];
        const sign = fen.split(' ')[1] === 'w' ? 1 : -1;
        setEvalWhiteCp((p0.cp ?? 0) * sign);
        setEvalWhiteMate(p0.mate !== null ? p0.mate * sign : null);
      }
    } catch {}
  };

  const updateStatus = (chess: Chess) => {
    if (chess.isCheckmate()) {
      setStatusText(chess.turn() === userColor ? 'كش مات! فاز المحرك' : 'كش مات! فزت على المحرك');
    } else if (chess.isDraw()) {
      setStatusText('انتهت المباراة بالتعادل');
    } else if (chess.turn() === userColor) {
      setStatusText('دورك للعب');
    } else {
      setStatusText(`دور Stockfish (${elo})`);
    }
  };

  // If it's the bot's turn initially, let it move
  useEffect(() => {
    const c = new Chess(currentFen);
    if (!c.isGameOver() && c.turn() !== userColor && !thinking) {
      triggerEngineMove(currentFen);
    }
  }, []);

  const handleUserMove = async (from: Square, to: Square) => {
    if (thinking) return;
    const chess = new Chess(currentFen);
    if (chess.isGameOver() || chess.turn() !== userColor) return;
    try {
      const mv = chess.move({ from, to, promotion: 'q' });
      if (!mv) return;
      const nextFen = chess.fen();
      setHintArrow(null);
      setFenHistory((prev) => [...prev, nextFen]);
      setLastMove({ from: mv.from, to: mv.to });
      soundService.playForSan(mv.san);
      if (chess.isGameOver()) {
        updateStatus(chess);
        return;
      }
      await triggerEngineMove(nextFen);
    } catch {}
  };

  const handleUndo = () => {
    if (thinking || fenHistory.length <= 1) return;
    const stepsBack = fenHistory.length >= 3 ? 2 : 1;
    const nextHist = fenHistory.slice(0, fenHistory.length - stepsBack);
    setFenHistory(nextHist);
    setLastMove(null);
    setHintArrow(null);
    setStatusText('تم التراجع — دورك للعب');
    soundService.play('move');
  };

  const handleHint = async () => {
    if (thinking) return;
    const res = await engineService.evaluatePosition(currentFen, 12, 1);
    const uci = res.pvs[0]?.move;
    if (uci && uci.length >= 4) {
      setHintArrow({
        from: uci.slice(0, 2) as Square,
        to: uci.slice(2, 4) as Square,
        color: 'rgba(129, 182, 76, 0.9)',
      });
      Haptics.selectionAsync().catch(() => {});
    }
  };

  const boardSize = isLandscape
    ? Math.min(height - 120, width * 0.52, 520)
    : Math.min(width - 42, height * 0.54, 440);

  const controlsPanel = (
    <View style={styles.panel}>
      <View style={styles.statusCard}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          {thinking ? (
            <ActivityIndicator size="small" color="#81B64C" />
          ) : (
            <Ionicons name="hardware-chip" size={20} color="#81B64C" />
          )}
          <Text style={styles.statusText}>{statusText}</Text>
        </View>
        <Text style={styles.engineSub}>{engineService.getEngineName()}</Text>
      </View>

      <View style={styles.eloBox}>
        <Text style={styles.eloTitle}>قوة المحرك: {elo === 2800 ? '2800+ Max' : `${elo} Elo`}</Text>
        <View style={styles.eloGrid}>
          {ELO_PRESETS.map((preset) => (
            <Pressable
              key={preset}
              onPress={() => setElo(preset)}
              style={[styles.eloChip, elo === preset && styles.eloChipActive]}
            >
              <Text style={[styles.eloChipText, elo === preset && { color: '#FFFFFF' }]}>
                {preset}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      <View style={styles.actionsRow}>
        <Pressable onPress={handleUndo} style={styles.actionBtn}>
          <Ionicons name="arrow-undo-outline" size={20} color="#E5E5E5" />
          <Text style={styles.actionText}>تراجع</Text>
        </Pressable>
        <Pressable onPress={handleHint} style={styles.actionBtn}>
          <Ionicons name="bulb-outline" size={20} color="#81B64C" />
          <Text style={styles.actionText}>تلميح</Text>
        </Pressable>
        <Pressable onPress={() => setFlipped((f) => !f)} style={styles.actionBtn}>
          <Ionicons name="swap-vertical" size={20} color="#E5E5E5" />
          <Text style={styles.actionText}>اقلب الرقعة</Text>
        </Pressable>
        <Pressable
          onPress={() => {
            setFenHistory([initialFen]);
            setLastMove(null);
            setHintArrow(null);
            setStatusText('إعادة من البداية');
          }}
          style={styles.actionBtn}
        >
          <Ionicons name="refresh" size={20} color="#E5E5E5" />
          <Text style={styles.actionText}>إعادة</Text>
        </Pressable>
      </View>
    </View>
  );

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable onPress={onBack} style={styles.iconBtn} hitSlop={10}>
          <Ionicons name="arrow-back" size={24} color="#FFFFFF" />
        </Pressable>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {title}
        </Text>
        <View style={{ width: 32 }} />
      </View>

      <View style={isLandscape ? styles.landscapeBody : styles.portraitBody}>
        <View style={styles.boardRow}>
          <EvalBar
            evalWhiteCp={evalWhiteCp}
            evalWhiteMate={evalWhiteMate}
            height={boardSize}
            flipped={flipped}
          />
          <View style={{ width: 6 }} />
          <ChessBoard60fps
            fen={currentFen}
            size={boardSize}
            flipped={flipped}
            themeId={themeId}
            lastMove={lastMove}
            arrow={hintArrow}
            interactive={!thinking}
            onUserMove={handleUserMove}
          />
        </View>
        {controlsPanel}
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#1F1E1C' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: '#262421',
  },
  headerTitle: { color: '#FFFFFF', fontSize: 17, fontWeight: '800', flex: 1, textAlign: 'center' },
  iconBtn: { padding: 4 },
  portraitBody: { flex: 1, padding: 12, gap: 12, justifyContent: 'space-between' },
  landscapeBody: { flex: 1, flexDirection: 'row', padding: 14, gap: 16, alignItems: 'center' },
  boardRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  panel: { flex: 1, gap: 12 },
  statusCard: {
    backgroundColor: '#262421',
    borderRadius: 12,
    padding: 14,
    gap: 4,
    borderWidth: 1,
    borderColor: '#363430',
  },
  statusText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  engineSub: { color: '#9E9B95', fontSize: 12, fontWeight: '600' },
  eloBox: {
    backgroundColor: '#262421',
    borderRadius: 12,
    padding: 12,
    gap: 8,
    borderWidth: 1,
    borderColor: '#363430',
  },
  eloTitle: { color: '#D4D2CD', fontSize: 13, fontWeight: '700' },
  eloGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  eloChip: {
    backgroundColor: '#302E2B',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
  },
  eloChipActive: { backgroundColor: '#81B64C' },
  eloChipText: { color: '#C7C5C0', fontSize: 12, fontWeight: '800' },
  actionsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: '#262421',
    borderRadius: 12,
    padding: 10,
    gap: 6,
  },
  actionBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: '#302E2B',
    gap: 4,
  },
  actionText: { color: '#E5E5E5', fontSize: 11, fontWeight: '700' },
});
