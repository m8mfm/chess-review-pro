import React, { useState } from 'react';
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Chess, Square } from 'chess.js';
import * as Haptics from 'expo-haptics';
import { BoardThemeId } from '../engine/boardThemes';
import { ChessBoard60fps } from '../components/ChessBoard60fps';
import { soundService } from '../services/soundService';

export interface BlunderPuzzleItem {
  id: string;
  fenBefore: string;
  playedSan: string;
  bestMoveUci: string;
  bestMoveSan: string;
  bestFrom: Square;
  bestTo: Square;
  side: 'w' | 'b';
  label: string;
  opening?: string;
}

interface BlunderPuzzlesScreenProps {
  puzzles: BlunderPuzzleItem[];
  title?: string;
  themeId: BoardThemeId;
  onMarkSolved?: (id: string) => void;
  onBack: () => void;
}

export const BlunderPuzzlesScreen: React.FC<BlunderPuzzlesScreenProps> = ({
  puzzles,
  title = 'تدريب أخطائك الشخصية',
  themeId,
  onMarkSolved,
  onBack,
}) => {
  const { width, height } = useWindowDimensions();
  const isLandscape = width >= 720 && width > height;

  const [idx, setIdx] = useState(0);
  const [solved, setSolved] = useState(false);
  const [streak, setStreak] = useState(0);
  const [showHint, setShowHint] = useState(false);
  const [feedback, setFeedback] = useState<string>('');
  const [displayFen, setDisplayFen] = useState<string | null>(null);
  const [lastMove, setLastMove] = useState<{ from: Square; to: Square } | null>(null);

  if (puzzles.length === 0) {
    return (
      <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <Pressable onPress={onBack} style={styles.iconBtn}>
            <Ionicons name="arrow-back" size={24} color="#FFFFFF" />
          </Pressable>
          <Text style={styles.headerTitle}>{title}</Text>
          <View style={{ width: 32 }} />
        </View>
        <View style={styles.emptyBox}>
          <Ionicons name="trophy-outline" size={46} color="#81B64C" />
          <Text style={styles.emptyTitle}>ما في أخطاء معلّقة حالياً!</Text>
          <Text style={styles.emptySub}>
            حلّل أي مباراة جديدة ورح تنحفظ أخطاءك القاتلة هون تلقائياً لتتدرب عليها.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  const current = puzzles[Math.min(idx, puzzles.length - 1)];
  const activeFen = displayFen ?? current.fenBefore;
  const flipped = current.side === 'b';

  const goNext = () => {
    const nextIdx = (idx + 1) % puzzles.length;
    setIdx(nextIdx);
    setSolved(false);
    setShowHint(false);
    setFeedback('');
    setDisplayFen(null);
    setLastMove(null);
  };

  const handleMove = (from: Square, to: Square) => {
    if (solved) return;
    const chess = new Chess(current.fenBefore);
    try {
      const mv = chess.move({ from, to, promotion: 'q' });
      if (!mv) return;
      const isRight =
        (from === current.bestFrom && to === current.bestTo) ||
        mv.san === current.bestMoveSan;

      if (isRight) {
        setDisplayFen(chess.fen());
        setLastMove({ from, to });
        setSolved(true);
        setStreak((s) => s + 1);
        setFeedback(`ممتاز! ${current.bestMoveSan} هي النقلة الصح بدل ${current.playedSan}.`);
        soundService.play('brilliant');
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        onMarkSolved?.(current.id);
      } else {
        setStreak(0);
        setFeedback(`نقلة ${mv.san} ليست الأفضل. حاول تلاقي الأقوى أو اضغط تلميح.`);
        soundService.play('blunder');
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      }
    } catch {}
  };

  const revealSolution = () => {
    const chess = new Chess(current.fenBefore);
    try {
      const mv = chess.move({
        from: current.bestFrom,
        to: current.bestTo,
        promotion: 'q',
      });
      if (mv) {
        setDisplayFen(chess.fen());
        setLastMove({ from: mv.from, to: mv.to });
        setSolved(true);
        setStreak(0);
        setFeedback(`الحل الصحيح كان ${current.bestMoveSan}.`);
        soundService.playForSan(mv.san);
      }
    } catch {}
  };

  const boardSize = isLandscape
    ? Math.min(height - 130, width * 0.5, 500)
    : Math.min(width - 28, 420);

  const infoPanel = (
    <View style={styles.panel}>
      <View style={styles.card}>
        <View style={styles.topMetaRow}>
          <Text style={styles.progressText}>
            لغز {idx + 1} من {puzzles.length}
          </Text>
          <View style={styles.streakBadge}>
            <Ionicons name="flame" size={14} color="#FFFFFF" />
            <Text style={styles.streakText}>سلسلة: {streak}</Text>
          </View>
        </View>
        <Text style={styles.promptTitle}>
          بالمباراة لعبت {current.playedSan} ({current.label})
        </Text>
        <Text style={styles.promptSub}>
          دورك بـ {current.side === 'w' ? 'الأبيض ♔' : 'الأسود ♚'} — لاقي النقلة الصح على الرقعة!
        </Text>

        {feedback ? (
          <View
            style={[
              styles.feedbackBox,
              { borderColor: solved ? '#81B64C' : '#FA412D' },
            ]}
          >
            <Text style={styles.feedbackText}>{feedback}</Text>
          </View>
        ) : null}

        <View style={styles.btnRow}>
          {!solved ? (
            <>
              <Pressable
                onPress={() => setShowHint(true)}
                style={styles.secondaryBtn}
              >
                <Ionicons name="bulb-outline" size={18} color="#81B64C" />
                <Text style={styles.secondaryBtnText}>تلميح</Text>
              </Pressable>
              <Pressable onPress={revealSolution} style={styles.secondaryBtn}>
                <Ionicons name="eye-outline" size={18} color="#E58F2A" />
                <Text style={styles.secondaryBtnText}>كشف الحل</Text>
              </Pressable>
            </>
          ) : (
            <Pressable onPress={goNext} style={styles.primaryBtn}>
              <Text style={styles.primaryBtnText}>اللغز التالي</Text>
              <Ionicons name="chevron-forward" size={18} color="#FFFFFF" />
            </Pressable>
          )}
        </View>
      </View>
    </View>
  );

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable onPress={onBack} style={styles.iconBtn} hitSlop={10}>
          <Ionicons name="arrow-back" size={24} color="#FFFFFF" />
        </Pressable>
        <Text style={styles.headerTitle}>{title}</Text>
        <View style={{ width: 32 }} />
      </View>

      <View style={isLandscape ? styles.landscapeBody : styles.portraitBody}>
        <View style={{ alignItems: 'center', justifyContent: 'center' }}>
          <ChessBoard60fps
            fen={activeFen}
            size={boardSize}
            flipped={flipped}
            themeId={themeId}
            lastMove={lastMove}
            moveLabel={solved ? 'Best' : null}
            arrow={
              showHint && !solved
                ? {
                    from: current.bestFrom,
                    to: current.bestTo,
                    color: 'rgba(129, 182, 76, 0.85)',
                  }
                : null
            }
            interactive={!solved}
            onUserMove={handleMove}
          />
        </View>
        {infoPanel}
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
  headerTitle: { color: '#FFFFFF', fontSize: 17, fontWeight: '800' },
  iconBtn: { padding: 4 },
  portraitBody: { flex: 1, padding: 14, gap: 14 },
  landscapeBody: { flex: 1, flexDirection: 'row', padding: 16, gap: 16, alignItems: 'center' },
  panel: { flex: 1 },
  card: {
    backgroundColor: '#262421',
    borderRadius: 14,
    padding: 16,
    gap: 10,
    borderWidth: 1,
    borderColor: '#363430',
  },
  topMetaRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  progressText: { color: '#9E9B95', fontSize: 12, fontWeight: '700' },
  streakBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#E58F2A',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 12,
  },
  streakText: { color: '#FFFFFF', fontSize: 11, fontWeight: '900' },
  promptTitle: { color: '#FFFFFF', fontSize: 17, fontWeight: '800' },
  promptSub: { color: '#D4D2CD', fontSize: 13, lineHeight: 19 },
  feedbackBox: {
    backgroundColor: '#1E1D1A',
    borderRadius: 8,
    padding: 10,
    borderLeftWidth: 3,
  },
  feedbackText: { color: '#FFFFFF', fontSize: 13, fontWeight: '600', lineHeight: 19 },
  btnRow: { flexDirection: 'row', gap: 10, marginTop: 6 },
  secondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#302E2B',
    paddingVertical: 11,
    borderRadius: 9,
  },
  secondaryBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  primaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#81B64C',
    paddingVertical: 12,
    borderRadius: 9,
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  emptyBox: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 30, gap: 10 },
  emptyTitle: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
  emptySub: { color: '#9E9B95', fontSize: 14, textAlign: 'center', lineHeight: 21 },
});
