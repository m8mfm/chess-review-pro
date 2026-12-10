import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet, LayoutChangeEvent } from 'react-native';
import Svg, { Path, Line, Circle, Defs, LinearGradient, Stop } from 'react-native-svg';
import { MoveReview } from '../engine/evaluator';

interface AdvantageGraphProps {
  moves: MoveReview[];
  currentPly: number;
  onSelectPly: (ply: number) => void;
  height?: number;
}

function clampEval(cp: number, mate: number | null): number {
  if (mate !== null && mate !== undefined) {
    return mate >= 0 ? 1 : -1;
  }
  return Math.max(-1, Math.min(1, cp / 650));
}

export const AdvantageGraph: React.FC<AdvantageGraphProps> = ({
  moves,
  currentPly,
  onSelectPly,
  height = 84,
}) => {
  const [graphW, setGraphW] = useState(280);

  const onLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 20) setGraphW(w);
  };

  if (moves.length === 0) return null;

  const padY = 8;
  const usableH = height - padY * 2;
  const midY = padY + usableH / 2;

  const points: Array<{ x: number; y: number; ply: number; label: string }> = [
    { x: 0, y: midY, ply: 0, label: 'Start' },
  ];

  const total = moves.length;
  moves.forEach((m, i) => {
    const x = ((i + 1) / total) * graphW;
    const norm = clampEval(m.evalWhiteCp, m.evalWhiteMate);
    const y = midY - norm * (usableH / 2);
    points.push({ x, y, ply: i + 1, label: m.label });
  });

  const linePath = points
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(' ');

  const areaPath = `${linePath} L ${graphW.toFixed(1)} ${midY.toFixed(1)} L 0 ${midY.toFixed(1)} Z`;

  const activePt = points[Math.min(currentPly, points.length - 1)] || points[0];

  const handlePress = (evt: any) => {
    const tapX = evt.nativeEvent.locationX;
    const ratio = Math.max(0, Math.min(1, tapX / Math.max(1, graphW)));
    const targetPly = Math.round(ratio * total);
    onSelectPly(targetPly);
  };

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>Advantage Graph</Text>
        <Text style={styles.sub}>Move {Math.ceil(currentPly / 2)} / {Math.ceil(total / 2)}</Text>
      </View>
      <Pressable onPress={handlePress} onLayout={onLayout} style={{ height, width: '100%' }}>
        <Svg width={graphW} height={height}>
          <Defs>
            <LinearGradient id="advFill" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.34" />
              <Stop offset="0.5" stopColor="#81B64C" stopOpacity="0.12" />
              <Stop offset="1" stopColor="#141311" stopOpacity="0.45" />
            </LinearGradient>
          </Defs>

          {/* Center zero line */}
          <Line
            x1={0}
            y1={midY}
            x2={graphW}
            y2={midY}
            stroke="#4A4843"
            strokeWidth={1}
            strokeDasharray="3,3"
          />

          {/* Filled curve */}
          <Path d={areaPath} fill="url(#advFill)" />

          {/* Evaluation line */}
          <Path d={linePath} fill="none" stroke="#E5E5E0" strokeWidth={2} />

          {/* Key move markers */}
          {points.map((pt) => {
            if (pt.label === 'Blunder') {
              return <Circle key={pt.ply} cx={pt.x} cy={pt.y} r={3.2} fill="#FA412D" />;
            }
            if (pt.label === 'Brilliant') {
              return <Circle key={pt.ply} cx={pt.x} cy={pt.y} r={3.8} fill="#26C2A3" />;
            }
            return null;
          })}

          {/* Current ply vertical cursor */}
          <Line
            x1={activePt.x}
            y1={2}
            x2={activePt.x}
            y2={height - 2}
            stroke="#81B64C"
            strokeWidth={1.6}
          />
          <Circle
            cx={activePt.x}
            cy={activePt.y}
            r={4.5}
            fill="#81B64C"
            stroke="#FFFFFF"
            strokeWidth={1.5}
          />
        </Svg>
      </Pressable>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#262421',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: '#363430',
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  title: {
    color: '#D4D2CD',
    fontSize: 12,
    fontWeight: '700',
  },
  sub: {
    color: '#8B8983',
    fontSize: 11,
    fontWeight: '600',
  },
});
