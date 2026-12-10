import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Image, Text, StyleSheet } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withSequence,
  withTiming,
  withRepeat,
  runOnJS,
  SharedValue,
} from 'react-native-reanimated';
import Svg, { Line, Polygon, Defs, Marker } from 'react-native-svg';
import { Chess, Square } from 'chess.js';
import * as Haptics from 'expo-haptics';
import { BOARD_IMAGE, PIECE_IMAGES, PieceKey } from '../engine/assets';
import { BOARD_THEMES, BoardThemeId } from '../engine/boardThemes';
import { LABEL_META, MoveLabel } from '../engine/evaluator';

export interface ArrowSpec {
  from: Square;
  to: Square;
  color?: string;
}

interface ChessBoard60fpsProps {
  fen: string;
  size: number;
  flipped?: boolean;
  themeId?: BoardThemeId;
  lastMove?: { from: Square; to: Square } | null;
  moveLabel?: MoveLabel | null;
  arrow?: ArrowSpec | null;
  secondaryArrow?: ArrowSpec | null;
  interactive?: boolean;
  onUserMove?: (from: Square, to: Square) => void;
}

interface TrackedPiece {
  id: string;
  key: PieceKey;
  square: Square;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'] as const;

function sqToCoords(sq: Square, sqSize: number, flipped: boolean): { x: number; y: number } {
  const fileIdx = FILES.indexOf(sq[0] as any);
  const rankIdx = RANKS.indexOf(sq[1] as any);
  const col = flipped ? 7 - fileIdx : fileIdx;
  const row = flipped ? 7 - rankIdx : rankIdx;
  return { x: col * sqSize, y: row * sqSize };
}

function sqDistance(a: Square, b: Square): number {
  const af = FILES.indexOf(a[0] as any);
  const ar = RANKS.indexOf(a[1] as any);
  const bf = FILES.indexOf(b[0] as any);
  const br = RANKS.indexOf(b[1] as any);
  return Math.hypot(af - bf, ar - br);
}

function coordsToSquare(x: number, y: number, sqSize: number, flipped: boolean): Square | null {
  const col = Math.floor(x / sqSize);
  const row = Math.floor(y / sqSize);
  if (col < 0 || col > 7 || row < 0 || row > 7) return null;
  const file = flipped ? FILES[7 - col] : FILES[col];
  const rank = flipped ? RANKS[7 - row] : RANKS[row];
  return `${file}${rank}` as Square;
}

interface AnimatedPieceProps {
  pieceKey: PieceKey;
  square: Square;
  sqSize: number;
  flipped: boolean;
  isSelected: boolean;
  draggedSq: SharedValue<string | null>;
  dragX: SharedValue<number>;
  dragY: SharedValue<number>;
}

const AnimatedPiece: React.FC<AnimatedPieceProps> = ({
  pieceKey,
  square,
  sqSize,
  flipped,
  isSelected,
  draggedSq,
  dragX,
  dragY,
}) => {
  const target = sqToCoords(square, sqSize, flipped);
  const tx = useSharedValue(target.x);
  const ty = useSharedValue(target.y);
  const sc = useSharedValue(0.85);
  const op = useSharedValue(0);

  useEffect(() => {
    op.value = withTiming(1, { duration: 140 });
  }, []);

  useEffect(() => {
    tx.value = withSpring(target.x, { damping: 21, stiffness: 290, mass: 0.62 });
    ty.value = withSpring(target.y, { damping: 21, stiffness: 290, mass: 0.62 });
  }, [target.x, target.y]);

  useEffect(() => {
    sc.value = withSpring(isSelected ? 1.15 : 1.0, { damping: 16, stiffness: 320 });
  }, [isSelected]);

  const animStyle = useAnimatedStyle(() => {
    const isDragging = draggedSq.value === square;
    return {
      opacity: op.value,
      transform: [
        { translateX: isDragging ? dragX.value : tx.value },
        { translateY: isDragging ? dragY.value : ty.value },
        { scale: isDragging ? 1.18 : sc.value },
      ],
      zIndex: isDragging ? 95 : isSelected ? 50 : 10,
    };
  });

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.pieceWrap,
        { width: sqSize, height: sqSize },
        animStyle,
      ]}
    >
      <Image
        source={PIECE_IMAGES[pieceKey]}
        style={{ width: sqSize * 0.92, height: sqSize * 0.92 }}
        resizeMode="contain"
      />
    </Animated.View>
  );
};

export const ChessBoard60fps: React.FC<ChessBoard60fpsProps> = ({
  fen,
  size,
  flipped = false,
  themeId = 'classic',
  lastMove = null,
  moveLabel = null,
  arrow = null,
  secondaryArrow = null,
  interactive = true,
  onUserMove,
}) => {
  const sqSize = size / 8;
  const theme = BOARD_THEMES[themeId] || BOARD_THEMES.classic;
  const [selectedSq, setSelectedSq] = useState<Square | null>(null);
  const badgeScale = useSharedValue(0.6);
  const brilliantPulse = useSharedValue(0);

  const draggedSq = useSharedValue<string | null>(null);
  const dragX = useSharedValue(0);
  const dragY = useSharedValue(0);

  const prevPiecesRef = useRef<TrackedPiece[]>([]);
  const nextIdCounterRef = useRef(1);

  useEffect(() => {
    setSelectedSq(null);
    draggedSq.value = null;
  }, [fen]);

  useEffect(() => {
    if (moveLabel) {
      badgeScale.value = withSequence(
        withTiming(1.28, { duration: 140 }),
        withSpring(1.0, { damping: 12, stiffness: 260 })
      );
      if (moveLabel === 'Brilliant') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        brilliantPulse.value = 0.2;
        brilliantPulse.value = withRepeat(
          withSequence(
            withTiming(0.7, { duration: 420 }),
            withTiming(0.25, { duration: 420 })
          ),
          3,
          true
        );
      } else {
        brilliantPulse.value = 0;
      }
    } else {
      brilliantPulse.value = 0;
    }
  }, [fen, moveLabel]);

  const badgeAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: badgeScale.value }],
  }));

  const brilliantGlowStyle = useAnimatedStyle(() => ({
    opacity: brilliantPulse.value,
  }));

  const chess = useMemo(() => new Chess(fen), [fen]);

  const legalTargets = useMemo(() => {
    if (!selectedSq) return new Set<Square>();
    const moves = chess.moves({ square: selectedSq, verbose: true });
    return new Set(moves.map((m) => m.to));
  }, [chess, selectedSq]);

  const pieces = useMemo(() => {
    const board = chess.board();
    const currentSlots: Array<{ key: PieceKey; square: Square }> = [];
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = board[r][c];
        if (p) {
          currentSlots.push({
            key: `${p.color}${p.type}` as PieceKey,
            square: `${FILES[c]}${RANKS[r]}` as Square,
          });
        }
      }
    }

    const oldList = prevPiecesRef.current;
    const usedOldIndices = new Set<number>();
    const assigned: Array<TrackedPiece | null> = new Array(currentSlots.length).fill(null);

    for (let i = 0; i < currentSlots.length; i++) {
      const slot = currentSlots[i];
      const matchIdx = oldList.findIndex(
        (old, idx) => !usedOldIndices.has(idx) && old.square === slot.square && old.key === slot.key
      );
      if (matchIdx !== -1) {
        usedOldIndices.add(matchIdx);
        assigned[i] = { id: oldList[matchIdx].id, key: slot.key, square: slot.square };
      }
    }

    if (lastMove) {
      const toIdx = currentSlots.findIndex((s, i) => !assigned[i] && s.square === lastMove.to);
      if (toIdx !== -1) {
        const fromOldIdx = oldList.findIndex(
          (old, idx) => !usedOldIndices.has(idx) && old.square === lastMove.from
        );
        if (fromOldIdx !== -1) {
          usedOldIndices.add(fromOldIdx);
          assigned[toIdx] = {
            id: oldList[fromOldIdx].id,
            key: currentSlots[toIdx].key,
            square: currentSlots[toIdx].square,
          };
        }
      }
    }

    for (let i = 0; i < currentSlots.length; i++) {
      if (assigned[i]) continue;
      const slot = currentSlots[i];
      let bestOldIdx = -1;
      let bestDist = Infinity;
      for (let idx = 0; idx < oldList.length; idx++) {
        if (usedOldIndices.has(idx)) continue;
        if (oldList[idx].key !== slot.key) continue;
        const d = sqDistance(oldList[idx].square, slot.square);
        if (d < bestDist) {
          bestDist = d;
          bestOldIdx = idx;
        }
      }
      if (bestOldIdx !== -1) {
        usedOldIndices.add(bestOldIdx);
        assigned[i] = { id: oldList[bestOldIdx].id, key: slot.key, square: slot.square };
      }
    }

    const result: TrackedPiece[] = currentSlots.map((slot, i) => {
      if (assigned[i]) return assigned[i]!;
      const newId = `p_${slot.key}_${nextIdCounterRef.current++}`;
      return { id: newId, key: slot.key, square: slot.square };
    });

    prevPiecesRef.current = result;
    return result;
  }, [chess, lastMove]);

  const handleSquarePress = (sq: Square) => {
    if (!interactive) return;
    if (selectedSq) {
      if (selectedSq === sq) {
        setSelectedSq(null);
        return;
      }
      if (legalTargets.has(sq)) {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        onUserMove?.(selectedSq, sq);
        setSelectedSq(null);
        return;
      }
    }
    const piece = chess.get(sq);
    if (piece && piece.color === chess.turn()) {
      Haptics.selectionAsync().catch(() => {});
      setSelectedSq(sq);
    } else {
      setSelectedSq(null);
    }
  };

  const startDrag = (x: number, y: number) => {
    if (!interactive) return;
    const sq = coordsToSquare(x, y, sqSize, flipped);
    if (!sq) return;
    const piece = chess.get(sq);
    if (piece && piece.color === chess.turn()) {
      draggedSq.value = sq;
      dragX.value = x - sqSize / 2;
      dragY.value = y - sqSize / 2;
      setSelectedSq(sq);
      Haptics.selectionAsync().catch(() => {});
    }
  };

  const finishDrag = (fromSq: string | null, x: number, y: number) => {
    draggedSq.value = null;
    if (!interactive || !fromSq) return;
    const toSq = coordsToSquare(x, y, sqSize, flipped);
    if (!toSq || toSq === fromSq) return;
    const legal = chess.moves({ square: fromSq as Square, verbose: true }).some((m) => m.to === toSq);
    if (legal) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      onUserMove?.(fromSq as Square, toSq);
      setSelectedSq(null);
    }
  };

  const panGesture = Gesture.Pan()
    .minDistance(6)
    .onStart((e) => {
      runOnJS(startDrag)(e.x, e.y);
    })
    .onUpdate((e) => {
      if (draggedSq.value) {
        dragX.value = e.x - sqSize / 2;
        dragY.value = e.y - sqSize / 2;
      }
    })
    .onEnd((e) => {
      const fromSq = draggedSq.value;
      runOnJS(finishDrag)(fromSq, e.x, e.y);
    });

  const tapGesture = Gesture.Tap().onEnd((e) => {
    const sq = coordsToSquare(e.x, e.y, sqSize, flipped);
    if (sq) {
      runOnJS(handleSquarePress)(sq);
    }
  });

  const composedGesture = Gesture.Race(panGesture, tapGesture);

  const renderSquares = () => {
    const items = [];
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const file = flipped ? FILES[7 - c] : FILES[c];
        const rank = flipped ? RANKS[7 - r] : RANKS[r];
        const sq = `${file}${rank}` as Square;
        const isLight = (r + c) % 2 === 0;
        const isLast = lastMove && (lastMove.from === sq || lastMove.to === sq);
        const isSel = selectedSq === sq;
        const isLegal = legalTargets.has(sq);
        const hasPiece = Boolean(chess.get(sq));
        const isBrilliantDest = moveLabel === 'Brilliant' && lastMove?.to === sq;

        items.push(
          <View
            key={sq}
            pointerEvents="none"
            style={[
              styles.square,
              {
                left: c * sqSize,
                top: r * sqSize,
                width: sqSize,
                height: sqSize,
                backgroundColor: theme.useBoardImage
                  ? 'transparent'
                  : isLight
                    ? theme.light
                    : theme.dark,
              },
            ]}
          >
            {(isLast || isSel) && (
              <View
                style={[
                  StyleSheet.absoluteFill,
                  {
                    backgroundColor: isBrilliantDest
                      ? 'rgba(38, 194, 163, 0.45)'
                      : theme.lastMoveTint,
                  },
                ]}
              />
            )}
            {isBrilliantDest && (
              <Animated.View
                style={[
                  StyleSheet.absoluteFill,
                  {
                    backgroundColor: '#26C2A3',
                    borderWidth: 2,
                    borderColor: '#A2F5E5',
                  },
                  brilliantGlowStyle,
                ]}
              />
            )}
            {c === 0 && (
              <Text style={[styles.coordRank, { color: isLight ? theme.dark : theme.light }]}>
                {rank}
              </Text>
            )}
            {r === 7 && (
              <Text style={[styles.coordFile, { color: isLight ? theme.dark : theme.light }]}>
                {file}
              </Text>
            )}
            {isLegal && !hasPiece && (
              <View
                style={[
                  styles.legalDot,
                  { width: sqSize * 0.3, height: sqSize * 0.3, borderRadius: sqSize * 0.15 },
                ]}
              />
            )}
            {isLegal && hasPiece && (
              <View
                style={[
                  styles.legalRing,
                  {
                    width: sqSize * 0.88,
                    height: sqSize * 0.88,
                    borderRadius: sqSize * 0.44,
                    borderWidth: Math.max(3, sqSize * 0.08),
                  },
                ]}
              />
            )}
          </View>
        );
      }
    }
    return items;
  };

  const renderArrows = () => {
    const list: Array<{ spec: ArrowSpec; id: string }> = [];
    if (arrow) list.push({ spec: arrow, id: 'arrow_primary' });
    if (secondaryArrow) list.push({ spec: secondaryArrow, id: 'arrow_secondary' });
    if (list.length === 0) return null;

    return (
      <Svg width={size} height={size} style={StyleSheet.absoluteFill} pointerEvents="none">
        <Defs>
          {list.map(({ spec, id }) => (
            <Marker key={id} id={id} markerWidth="4" markerHeight="4" refX="2.5" refY="2" orient="auto">
              <Polygon points="0 0, 4 2, 0 4" fill={spec.color || 'rgba(129, 182, 76, 0.9)'} />
            </Marker>
          ))}
        </Defs>
        {list.map(({ spec, id }) => {
          const f = sqToCoords(spec.from, sqSize, flipped);
          const t = sqToCoords(spec.to, sqSize, flipped);
          const x1 = f.x + sqSize / 2;
          const y1 = f.y + sqSize / 2;
          const x2 = t.x + sqSize / 2;
          const y2 = t.y + sqSize / 2;
          const dx = x2 - x1;
          const dy = y2 - y1;
          const len = Math.hypot(dx, dy);
          if (len < 1) return null;
          const ux = dx / len;
          const uy = dy / len;
          const headLen = sqSize * 0.32;
          const ex = x2 - ux * (headLen * 0.55);
          const ey = y2 - uy * (headLen * 0.55);
          const color = spec.color || 'rgba(129, 182, 76, 0.9)';
          return (
            <Line
              key={id}
              x1={x1}
              y1={y1}
              x2={ex}
              y2={ey}
              stroke={color}
              strokeWidth={sqSize * 0.16}
              strokeLinecap="round"
              markerEnd={`url(#${id})`}
            />
          );
        })}
      </Svg>
    );
  };

  const renderBadge = () => {
    if (!lastMove || !moveLabel) return null;
    const meta = LABEL_META[moveLabel];
    const pos = sqToCoords(lastMove.to, sqSize, flipped);
    const bSize = Math.max(18, sqSize * 0.42);
    return (
      <Animated.View
        pointerEvents="none"
        style={[
          styles.badge,
          {
            width: bSize,
            height: bSize,
            borderRadius: bSize / 2,
            backgroundColor: meta.bg,
            left: Math.min(size - bSize - 1, pos.x + sqSize - bSize * 0.78),
            top: Math.max(1, pos.y - bSize * 0.15),
          },
          badgeAnimStyle,
        ]}
      >
        <Text style={[styles.badgeText, { fontSize: bSize * 0.52, color: meta.color }]}>
          {meta.symbol}
        </Text>
      </Animated.View>
    );
  };

  return (
    <GestureDetector gesture={composedGesture}>
      <View style={[styles.board, { width: size, height: size }]}>
        {theme.useBoardImage && (
          <Image
            source={BOARD_IMAGE}
            style={{ width: size, height: size, position: 'absolute' }}
            resizeMode="cover"
          />
        )}
        {renderSquares()}
        {pieces.map((p) => (
          <AnimatedPiece
            key={p.id}
            pieceKey={p.key}
            square={p.square}
            sqSize={sqSize}
            flipped={flipped}
            isSelected={selectedSq === p.square}
            draggedSq={draggedSq}
            dragX={dragX}
            dragY={dragY}
          />
        ))}
        {renderArrows()}
        {renderBadge()}
      </View>
    </GestureDetector>
  );
};

const styles = StyleSheet.create({
  board: {
    position: 'relative',
    borderRadius: 6,
    overflow: 'hidden',
  },
  square: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pieceWrap: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  coordRank: {
    position: 'absolute',
    top: 2,
    left: 2,
    fontSize: 9,
    fontWeight: '700',
  },
  coordFile: {
    position: 'absolute',
    bottom: 1,
    right: 2,
    fontSize: 9,
    fontWeight: '700',
  },
  legalDot: {
    backgroundColor: 'rgba(0, 0, 0, 0.22)',
  },
  legalRing: {
    borderColor: 'rgba(0, 0, 0, 0.22)',
  },
  badge: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 80,
    elevation: 5,
    shadowColor: '#000',
    shadowOpacity: 0.4,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
  },
  badgeText: {
    fontWeight: '900',
    includeFontPadding: false,
  },
});
