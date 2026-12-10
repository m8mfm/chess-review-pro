import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSequence,
  withTiming,
  withSpring,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { Chess, Square } from 'chess.js';
import * as Haptics from 'expo-haptics';
import { EngineLineDisplay, FullGameReview, LABEL_META, MoveReview } from '../engine/evaluator';
import { BoardThemeId } from '../engine/boardThemes';
import { engineService } from '../services/engineService';
import { soundService } from '../services/soundService';
import { ChessBoard60fps } from '../components/ChessBoard60fps';
import { EvalBar } from '../components/EvalBar';
import { AdvantageGraph } from '../components/AdvantageGraph';
import { ReportModal } from '../components/ReportModal';
import { BlunderPuzzleItem } from './BlunderPuzzlesScreen';

interface ReviewScreenProps {
  review: FullGameReview;
  defaultFlipped?: boolean;
  themeId: BoardThemeId;
  onRetryMistakes: (puzzles: BlunderPuzzleItem[]) => void;
  onPlayFromHere: (fen: string, flipped: boolean) => void;
  onBack: () => void;
}

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function formatEvalText(cp: number, mate: number | null): string {
  if (mate !== null && mate !== undefined) {
    if (mate === 0) return 'M';
    return mate > 0 ? `+M${mate}` : `-M${Math.abs(mate)}`;
  }
  const pawns = cp / 100;
  const sign = pawns > 0 ? '+' : '';
  return `${sign}${pawns.toFixed(2)}`;
}

export const ReviewScreen: React.FC<ReviewScreenProps> = ({
  review,
  defaultFlipped = false,
  themeId,
  onRetryMistakes,
  onPlayFromHere,
  onBack,
}) => {
  const { width, height } = useWindowDimensions();
  const isLandscapeTablet = width >= 720 && width > height;

  const [plyIdx, setPlyIdx] = useState<number>(0);
  const [flipped, setFlipped] = useState<boolean>(defaultFlipped);
  const [showBestArrow, setShowBestArrow] = useState<boolean>(false);
  const [threatArrow, setThreatArrow] = useState<{ from: Square; to: Square } | null>(null);
  const [loadingThreat, setLoadingThreat] = useState<boolean>(false);
  const [showReport, setShowReport] = useState<boolean>(false);
  const [autoPlaying, setAutoPlaying] = useState<boolean>(false);

  // Sandbox / Play Line preview state
  const [sandboxFen, setSandboxFen] = useState<string | null>(null);
  const [sandboxLastMove, setSandboxLastMove] = useState<{ from: Square; to: Square } | null>(null);
  const [sandboxEval, setSandboxEval] = useState<{ cp: number; mate: number | null; best?: string } | null>(null);
  const [playingLine, setPlayingLine] = useState<boolean>(false);

  const stripRef = useRef<ScrollView>(null);
  const lineTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const bubblePop = useSharedValue(1);

  const currentMove: MoveReview | null = plyIdx > 0 ? review.moves[plyIdx - 1] : null;
  const activeFen = sandboxFen ?? (currentMove ? currentMove.fenAfter : START_FEN);
  const activeLastMove = sandboxFen
    ? sandboxLastMove
    : currentMove
      ? { from: currentMove.from, to: currentMove.to }
      : null;

  const activeEvalCp = sandboxEval ? sandboxEval.cp : currentMove ? currentMove.evalWhiteCp : 20;
  const activeEvalMate = sandboxEval ? sandboxEval.mate : currentMove ? currentMove.evalWhiteMate : null;

  const boardSize = isLandscapeTablet
    ? Math.min(height - 134, width * 0.49, 540)
    : Math.min(width - 40, height * 0.46, 430);

  const clearLineTimers = () => {
    lineTimersRef.current.forEach((t) => clearTimeout(t));
    lineTimersRef.current = [];
    setPlayingLine(false);
  };

  useEffect(() => {
    return () => clearLineTimers();
  }, []);

  useEffect(() => {
    if (plyIdx > 0 && stripRef.current) {
      const approxX = Math.max(0, (plyIdx - 2) * 76);
      stripRef.current.scrollTo({ x: approxX, animated: true });
    }
  }, [plyIdx]);

  useEffect(() => {
    bubblePop.value = withSequence(
      withTiming(0.97, { duration: 70 }),
      withSpring(1, { damping: 16, stiffness: 320 })
    );
  }, [plyIdx, sandboxFen]);

  // Auto-play cinema timer
  useEffect(() => {
    if (!autoPlaying) return;
    if (plyIdx >= review.moves.length) {
      setAutoPlaying(false);
      return;
    }
    const timer = setTimeout(() => {
      goToPly(plyIdx + 1, true);
    }, 850);
    return () => clearTimeout(timer);
  }, [autoPlaying, plyIdx]);

  const bubbleAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: bubblePop.value }],
  }));

  const exitSandbox = () => {
    clearLineTimers();
    setSandboxFen(null);
    setSandboxLastMove(null);
    setSandboxEval(null);
  };

  const goToPly = (nextIdx: number, fromAuto = false) => {
    if (!fromAuto) setAutoPlaying(false);
    const clamped = Math.max(0, Math.min(review.moves.length, nextIdx));
    exitSandbox();
    setPlyIdx(clamped);
    setShowBestArrow(false);
    setThreatArrow(null);
    Haptics.selectionAsync().catch(() => {});
    if (clamped > 0) {
      const mv = review.moves[clamped - 1];
      soundService.playForSan(mv.san, mv.label);
    } else {
      soundService.play('move');
    }
  };

  const handlePlayLine = (line?: EngineLineDisplay) => {
    setAutoPlaying(false);
    clearLineTimers();
    const chosenLine = line || currentMove?.topLines?.[0];
    if (!chosenLine || chosenLine.uciMoves.length === 0) {
      setShowBestArrow(true);
      return;
    }

    const baseFen = currentMove ? currentMove.fenAfter : START_FEN;
    const chess = new Chess(baseFen);
    setPlayingLine(true);

    chosenLine.uciMoves.forEach((uci, step) => {
      const t = setTimeout(() => {
        if (uci.length < 4) return;
        try {
          const mv = chess.move({
            from: uci.slice(0, 2) as Square,
            to: uci.slice(2, 4) as Square,
            promotion: (uci[4] as any) || 'q',
          });
          if (mv) {
            setSandboxFen(chess.fen());
            setSandboxLastMove({ from: mv.from, to: mv.to });
            soundService.playForSan(mv.san);
          }
        } catch {}
        if (step === chosenLine.uciMoves.length - 1) {
          setPlayingLine(false);
        }
      }, (step + 1) * 650);
      lineTimersRef.current.push(t);
    });
  };

  const handleToggleThreat = async () => {
    if (threatArrow) {
      setThreatArrow(null);
      return;
    }
    setLoadingThreat(true);
    try {
      const arrow = await engineService.findThreatArrow(activeFen);
      if (arrow) {
        setThreatArrow(arrow);
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      } else {
        Alert.alert('لا يوجد تهديد مباشر', 'الملك في كش أو لا يوجد تهديد قانوني فوري.');
      }
    } finally {
      setLoadingThreat(false);
    }
  };

  const handleOpenRetryMistakes = () => {
    setAutoPlaying(false);
    const userSide = flipped ? 'b' : 'w';
    const userMistakes: BlunderPuzzleItem[] = review.moves
      .filter(
        (m) =>
          m.side === userSide &&
          (m.label === 'Blunder' || m.label === 'Mistake' || m.label === 'Miss')
      )
      .map((m) => ({
        id: `retry_${m.ply}`,
        fenBefore: m.fenBefore,
        playedSan: m.san,
        bestMoveUci: m.bestMoveUci,
        bestMoveSan: m.bestMoveSan,
        bestFrom: m.bestFrom,
        bestTo: m.bestTo,
        side: m.side,
        label: m.label,
        opening: review.opening,
      }));

    if (userMistakes.length === 0) {
      Alert.alert('ممتاز!', 'لا توجد أخطاء (Mistake / Blunder) في هذه المباراة لإعادة محاولتها.');
      return;
    }
    onRetryMistakes(userMistakes);
  };

  const handleUserMove = async (from: Square, to: Square) => {
    setAutoPlaying(false);
    clearLineTimers();
    try {
      const chess = new Chess(activeFen);
      const mv = chess.move({ from, to, promotion: 'q' });
      if (!mv) return;
      const nextFen = chess.fen();
      setSandboxFen(nextFen);
      setSandboxLastMove({ from, to });
      setShowBestArrow(false);
      setThreatArrow(null);
      soundService.playForSan(mv.san);

      const res = await engineService.evaluatePosition(nextFen, 12, 1);
      if (res.pvs.length > 0) {
        const p0 = res.pvs[0];
        const sign = chess.turn() === 'w' ? 1 : -1;
        setSandboxEval({
          cp: (p0.cp ?? 0) * sign,
          mate: p0.mate !== null ? p0.mate * sign : null,
          best: p0.move,
        });
      }
    } catch {}
  };

  let boardArrow: { from: Square; to: Square; color?: string } | null = null;
  if (!sandboxFen && showBestArrow) {
    if (currentMove && currentMove.bestFrom && currentMove.bestTo) {
      boardArrow = { from: currentMove.bestFrom, to: currentMove.bestTo, color: 'rgba(129, 182, 76, 0.92)' };
    } else if (plyIdx < review.moves.length) {
      const nextMv = review.moves[plyIdx];
      boardArrow = { from: nextMv.bestFrom, to: nextMv.bestTo, color: 'rgba(129, 182, 76, 0.92)' };
    }
  } else if (sandboxFen && showBestArrow && sandboxEval?.best && sandboxEval.best.length >= 4) {
    boardArrow = {
      from: sandboxEval.best.slice(0, 2) as Square,
      to: sandboxEval.best.slice(2, 4) as Square,
      color: 'rgba(129, 182, 76, 0.92)',
    };
  }

  const labelMeta = currentMove ? LABEL_META[currentMove.label] : null;
  const evalText = formatEvalText(activeEvalCp, activeEvalMate);

  const coachSection = (
    <Animated.View style={[styles.coachRow, bubbleAnimStyle]}>
      <View style={styles.coachAvatar}>
        <Ionicons name="school" size={24} color="#81B64C" />
      </View>
      <View style={styles.speechBubble}>
        {sandboxFen ? (
          <View style={styles.sandboxInner}>
            <View style={{ flex: 1 }}>
              <Text style={styles.sandboxTitle}>
                {playingLine ? 'تشغيل تفرع المحرك...' : 'وضع التحليل الحر'}
              </Text>
              <Text style={styles.coachComment} numberOfLines={2}>
                جرّب أي تفرع بحرية أو اضغط رجوع للعودة للمباراة.
              </Text>
            </View>
            <View style={styles.bubbleRightCol}>
              <View style={styles.evalPill}>
                <Text style={styles.evalPillText}>{evalText}</Text>
              </View>
              <Pressable onPress={exitSandbox} style={styles.returnBtn}>
                <Text style={styles.returnBtnText}>رجوع</Text>
              </Pressable>
            </View>
          </View>
        ) : currentMove && labelMeta ? (
          <View style={styles.bubbleContent}>
            <View style={styles.bubbleTopRow}>
              <View style={[styles.labelBadge, { backgroundColor: labelMeta.bg }]}>
                <Text style={styles.labelBadgeText}>{labelMeta.symbol}</Text>
              </View>
              <Text style={styles.moveHeadline} numberOfLines={1}>
                {currentMove.san} — {currentMove.label}
              </Text>
              <View style={styles.evalPill}>
                <Text style={styles.evalPillText}>{evalText}</Text>
              </View>
            </View>
            <Text style={styles.coachComment} numberOfLines={2}>
              {currentMove.coachComment}
            </Text>
          </View>
        ) : (
          <View style={styles.bubbleContent}>
            <View style={styles.bubbleTopRow}>
              <Text style={styles.moveHeadline} numberOfLines={1}>
                {review.white.username} vs {review.black.username}
              </Text>
              <View style={styles.evalPill}>
                <Text style={styles.evalPillText}>0.00</Text>
              </View>
            </View>
            <Text style={styles.coachComment} numberOfLines={2}>
              {review.opening} • اضغط التالي لبدء المراجعة.
            </Text>
          </View>
        )}
      </View>
    </Animated.View>
  );

  const engineLinesCard =
    currentMove?.topLines && currentMove.topLines.length > 0 ? (
      <View style={styles.pvCard}>
        <View style={styles.pvHeader}>
          <View style={styles.pvDot} />
          <Text style={styles.pvHeaderTitle} numberOfLines={1}>
            {review.engineName} • أفضل الخطوط (اضغط لتشغيل التفرع)
          </Text>
        </View>
        {currentMove.topLines.map((line, i) => (
          <Pressable
            key={i}
            onPress={() => handlePlayLine(line)}
            style={styles.pvLineRow}
          >
            <View
              style={[
                styles.pvEvalBadge,
                i === 0 && { backgroundColor: '#81B64C' },
              ]}
            >
              <Text style={styles.pvEvalText}>{line.evalText}</Text>
            </View>
            <Text style={styles.pvMovesText} numberOfLines={1}>
              {line.sanMoves.join('  ')}
            </Text>
            <Ionicons name="play-circle-outline" size={16} color="#9E9B95" />
          </Pressable>
        ))}
      </View>
    ) : null;

  const boardColumn = (
    <View style={isLandscapeTablet ? { width: boardSize + 28 } : undefined}>
      <View style={styles.playerStrip}>
        <Text style={styles.playerStripName} numberOfLines={1}>
          {flipped ? review.white.username : review.black.username} (
          {flipped ? review.white.elo : review.black.elo})
        </Text>
        <Text style={styles.engineTag} numberOfLines={1}>
          {review.engineName}
        </Text>
      </View>

      <View style={styles.boardRow}>
        <EvalBar
          evalWhiteCp={activeEvalCp}
          evalWhiteMate={activeEvalMate}
          height={boardSize}
          flipped={flipped}
        />
        <View style={{ width: 6 }} />
        <ChessBoard60fps
          fen={activeFen}
          size={boardSize}
          flipped={flipped}
          themeId={themeId}
          lastMove={activeLastMove}
          moveLabel={!sandboxFen && currentMove ? currentMove.label : null}
          arrow={boardArrow}
          secondaryArrow={
            threatArrow
              ? { from: threatArrow.from, to: threatArrow.to, color: 'rgba(250, 65, 45, 0.88)' }
              : null
          }
          interactive={true}
          onUserMove={handleUserMove}
        />
      </View>

      <View style={styles.playerStrip}>
        <Text style={styles.playerStripName} numberOfLines={1}>
          {flipped ? review.black.username : review.white.username} (
          {flipped ? review.black.elo : review.white.elo})
        </Text>
        <Text style={styles.accuracyTag}>
          Acc: {(flipped ? review.black.accuracy : review.white.accuracy).toFixed(1)}%
        </Text>
      </View>
    </View>
  );

  const moveStrip = (
    <View style={styles.stripContainer}>
      <Pressable onPress={() => goToPly(0)} style={styles.stripNavArrow} hitSlop={8}>
        <Ionicons name="play-skip-back" size={16} color="#A8A6A1" />
      </Pressable>
      <ScrollView
        ref={stripRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.stripScroll}
      >
        {review.moves.map((m, i) => {
          const isActive = !sandboxFen && plyIdx === i + 1;
          const meta = LABEL_META[m.label];
          const showDot = m.label !== 'Good' && m.label !== 'Excellent';
          return (
            <Pressable
              key={m.ply}
              onPress={() => goToPly(i + 1)}
              style={[styles.moveChip, isActive && styles.moveChipActive]}
            >
              {m.side === 'w' && <Text style={styles.moveNum}>{m.moveNumber}.</Text>}
              {showDot && (
                <View style={[styles.tinyBadge, { backgroundColor: meta.bg }]}>
                  <Text style={styles.tinyBadgeText}>{meta.symbol}</Text>
                </View>
              )}
              <Text style={[styles.moveSan, isActive && styles.moveSanActive]}>{m.san}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      <Pressable
        onPress={() => goToPly(review.moves.length)}
        style={styles.stripNavArrow}
        hitSlop={8}
      >
        <Ionicons name="play-skip-forward" size={16} color="#A8A6A1" />
      </Pressable>
    </View>
  );

  const quickToolsRow = (
    <View style={styles.quickRow}>
      <Pressable onPress={() => handlePlayLine()} style={styles.quickBtn}>
        <Ionicons name="play" size={14} color="#81B64C" />
        <Text style={styles.quickBtnText}>Play Line</Text>
      </Pressable>
      <Pressable onPress={handleOpenRetryMistakes} style={styles.quickBtn}>
        <Ionicons name="refresh-circle-outline" size={15} color="#26C2A3" />
        <Text style={styles.quickBtnText}>Retry Mistakes</Text>
      </Pressable>
      <Pressable
        onPress={handleToggleThreat}
        disabled={loadingThreat}
        style={[styles.quickBtn, threatArrow && { borderColor: '#FA412D' }]}
      >
        <Ionicons name="warning-outline" size={14} color="#FA412D" />
        <Text style={styles.quickBtnText}>Threat</Text>
      </Pressable>
      <Pressable
        onPress={() => onPlayFromHere(activeFen, flipped)}
        style={styles.quickBtn}
      >
        <Ionicons name="game-controller-outline" size={14} color="#E58F2A" />
        <Text style={styles.quickBtnText}>Play Here</Text>
      </Pressable>
    </View>
  );

  const bottomControls = (
    <View style={styles.bottomBar}>
      <Pressable
        onPress={() => {
          setShowBestArrow((prev) => !prev);
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        }}
        style={[styles.actionBtn, showBestArrow && styles.actionBtnActive]}
      >
        <Ionicons
          name="eye-outline"
          size={19}
          color={showBestArrow ? '#81B64C' : '#C7C5C0'}
        />
        <Text style={[styles.actionLabel, showBestArrow && { color: '#81B64C' }]}>Best</Text>
      </Pressable>

      <Pressable
        onPress={() => setAutoPlaying((a) => !a)}
        style={[styles.actionBtn, autoPlaying && styles.actionBtnActive]}
      >
        <Ionicons
          name={autoPlaying ? 'pause-outline' : 'play-outline'}
          size={19}
          color={autoPlaying ? '#81B64C' : '#C7C5C0'}
        />
        <Text style={[styles.actionLabel, autoPlaying && { color: '#81B64C' }]}>Auto</Text>
      </Pressable>

      <Pressable onPress={() => setShowReport(true)} style={styles.actionBtn}>
        <Ionicons name="bar-chart-outline" size={19} color="#C7C5C0" />
        <Text style={styles.actionLabel}>Report</Text>
      </Pressable>

      <Pressable
        onPress={() => goToPly(plyIdx - 1)}
        style={[styles.navStepBtn, plyIdx === 0 && { opacity: 0.4 }]}
        disabled={plyIdx === 0}
      >
        <Ionicons name="chevron-back" size={22} color="#E5E5E5" />
      </Pressable>

      <Pressable
        onPress={() => goToPly(plyIdx + 1)}
        style={[styles.nextBtn, plyIdx >= review.moves.length && { opacity: 0.5 }]}
        disabled={plyIdx >= review.moves.length}
      >
        <Text style={styles.nextBtnText}>Next</Text>
        <Ionicons name="chevron-forward" size={18} color="#FFFFFF" />
      </Pressable>
    </View>
  );

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      {/* Top Header */}
      <View style={styles.header}>
        <Pressable onPress={onBack} style={styles.iconBtn} hitSlop={10}>
          <Ionicons name="arrow-back" size={24} color="#E5E5E5" />
        </Pressable>
        <Text style={styles.headerTitle} numberOfLines={1}>
          Game Review • {review.opening}
        </Text>
        <View style={styles.headerRight}>
          <Pressable onPress={() => setFlipped((f) => !f)} style={styles.iconBtn} hitSlop={10}>
            <Ionicons name="swap-vertical" size={22} color="#E5E5E5" />
          </Pressable>
          <Pressable onPress={() => setShowReport(true)} style={styles.iconBtn} hitSlop={10}>
            <Ionicons name="stats-chart" size={21} color="#E5E5E5" />
          </Pressable>
        </View>
      </View>

      {isLandscapeTablet ? (
        <View style={styles.landscapeBody}>
          <View style={styles.landscapeLeft}>{boardColumn}</View>
          <View style={styles.landscapeRight}>
            <ScrollView
              contentContainerStyle={{ gap: 8, paddingBottom: 6 }}
              showsVerticalScrollIndicator={false}
            >
              {coachSection}
              <AdvantageGraph
                moves={review.moves}
                currentPly={plyIdx}
                onSelectPly={(p) => goToPly(p)}
                height={80}
              />
              {engineLinesCard}
              {quickToolsRow}
            </ScrollView>
            {moveStrip}
            {bottomControls}
          </View>
        </View>
      ) : (
        <View style={styles.portraitBody}>
          <ScrollView contentContainerStyle={{ gap: 6, paddingBottom: 6 }}>
            {coachSection}
            {boardColumn}
            <View style={{ paddingHorizontal: 10 }}>
              <AdvantageGraph
                moves={review.moves}
                currentPly={plyIdx}
                onSelectPly={(p) => goToPly(p)}
                height={66}
              />
            </View>
            <View style={{ paddingHorizontal: 10 }}>{engineLinesCard}</View>
            <View style={{ paddingHorizontal: 10 }}>{quickToolsRow}</View>
          </ScrollView>
          {moveStrip}
          {bottomControls}
        </View>
      )}

      <ReportModal visible={showReport} review={review} onClose={() => setShowReport(false)} />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#1F1E1C' },
  portraitBody: { flex: 1 },
  landscapeBody: {
    flex: 1,
    flexDirection: 'row',
    paddingHorizontal: 14,
    paddingTop: 6,
    gap: 14,
  },
  landscapeLeft: { justifyContent: 'center', alignItems: 'center' },
  landscapeRight: { flex: 1, justifyContent: 'space-between', paddingBottom: 4, gap: 6 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: '#262421',
  },
  headerTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '800', flex: 1, marginHorizontal: 10 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  iconBtn: { padding: 4 },
  coachRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 4,
    paddingVertical: 4,
    gap: 10,
  },
  coachAvatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#262421',
    borderWidth: 2,
    borderColor: '#81B64C',
    alignItems: 'center',
    justifyContent: 'center',
  },
  speechBubble: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minHeight: 58,
    justifyContent: 'center',
  },
  bubbleContent: { gap: 3 },
  bubbleTopRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  labelBadge: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  labelBadgeText: { color: '#FFFFFF', fontSize: 11, fontWeight: '900' },
  moveHeadline: { flex: 1, color: '#1E1D1B', fontSize: 14, fontWeight: '800' },
  evalPill: {
    backgroundColor: '#EDECE9',
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  evalPillText: { color: '#262421', fontSize: 12, fontWeight: '800' },
  coachComment: { color: '#4B4945', fontSize: 12, lineHeight: 16, fontWeight: '500' },
  sandboxInner: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sandboxTitle: { color: '#26C2A3', fontSize: 13, fontWeight: '800', marginBottom: 2 },
  bubbleRightCol: { alignItems: 'flex-end', gap: 4 },
  returnBtn: {
    backgroundColor: '#81B64C',
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  returnBtnText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
  pvCard: {
    backgroundColor: '#262421',
    borderRadius: 10,
    padding: 10,
    gap: 6,
    borderWidth: 1,
    borderColor: '#363430',
  },
  pvHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  pvDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#81B64C' },
  pvHeaderTitle: { color: '#9E9B95', fontSize: 11, fontWeight: '700', flex: 1 },
  pvLineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#302E2B',
    borderRadius: 7,
    paddingHorizontal: 8,
    paddingVertical: 6,
    gap: 8,
  },
  pvEvalBadge: {
    backgroundColor: '#45433E',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 5,
    minWidth: 44,
    alignItems: 'center',
  },
  pvEvalText: { color: '#FFFFFF', fontSize: 11, fontWeight: '900' },
  pvMovesText: { color: '#E5E5E5', fontSize: 12, fontWeight: '600', flex: 1 },
  quickRow: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  quickBtn: {
    flex: 1,
    minWidth: 74,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: '#262421',
    borderWidth: 1,
    borderColor: '#3B3935',
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 6,
  },
  quickBtnText: { color: '#E5E5E5', fontSize: 11, fontWeight: '700' },
  playerStrip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  playerStripName: { color: '#E5E5E5', fontSize: 13, fontWeight: '700', maxWidth: '65%' },
  engineTag: { color: '#9E9B95', fontSize: 11, fontWeight: '600', maxWidth: '33%' },
  accuracyTag: { color: '#81B64C', fontSize: 12, fontWeight: '700' },
  boardRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  stripContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#262421',
    paddingVertical: 6,
    paddingHorizontal: 6,
    borderRadius: 8,
  },
  stripNavArrow: { paddingHorizontal: 6, paddingVertical: 4 },
  stripScroll: { alignItems: 'center', gap: 4, paddingHorizontal: 4 },
  moveChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 7,
    paddingVertical: 4,
    borderRadius: 6,
    gap: 4,
  },
  moveChipActive: { backgroundColor: '#45433E' },
  moveNum: { color: '#8B8983', fontSize: 12, fontWeight: '600' },
  tinyBadge: {
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tinyBadgeText: { color: '#FFFFFF', fontSize: 9, fontWeight: '900' },
  moveSan: { color: '#D4D2CD', fontSize: 13, fontWeight: '700' },
  moveSanActive: { color: '#FFFFFF' },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#262421',
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 6,
    borderRadius: 8,
  },
  actionBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
  },
  actionBtnActive: { backgroundColor: '#363430' },
  actionLabel: { color: '#C7C5C0', fontSize: 10, fontWeight: '600', marginTop: 2 },
  navStepBtn: {
    backgroundColor: '#383632',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nextBtn: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: '#81B64C',
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  nextBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
});
