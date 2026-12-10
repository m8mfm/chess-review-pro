import React from 'react';
import { Modal, View, Text, ScrollView, Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Polyline, Line, Rect } from 'react-native-svg';
import { FullGameReview, LABEL_META, MoveLabel } from '../engine/evaluator';

interface ReportModalProps {
  visible: boolean;
  review: FullGameReview;
  onClose: () => void;
}

const ROW_LABELS: Array<{ key: MoveLabel; title: string }> = [
  { key: 'Brilliant', title: 'Brilliant' },
  { key: 'Great', title: 'Great' },
  { key: 'Best', title: 'Best' },
  { key: 'Excellent', title: 'Excellent' },
  { key: 'Good', title: 'Good' },
  { key: 'Inaccuracy', title: 'Inaccuracy' },
  { key: 'Mistake', title: 'Mistake' },
  { key: 'Miss', title: 'Miss' },
  { key: 'Blunder', title: 'Blunder' },
];

export const ReportModal: React.FC<ReportModalProps> = ({ visible, review, onClose }) => {
  const { white, black, moves, opening } = review;

  const graphPoints = moves.map((m, idx) => {
    const x = (idx / Math.max(1, moves.length - 1)) * 300;
    const cp = Math.max(-800, Math.min(800, m.evalWhiteCp));
    const norm = 0.5 - (cp / 1600);
    const y = Math.max(4, Math.min(66, norm * 70));
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');

  return (
    <Modal visible={visible} animationType="slide" transparent={false} onRequestClose={onClose}>
      <View style={styles.root}>
        <View style={styles.header}>
          <Pressable onPress={onClose} style={styles.backBtn}>
            <Ionicons name="arrow-back" size={24} color="#E5E5E5" />
          </Pressable>
          <Text style={styles.headerTitle}>Game Review</Text>
          <View style={{ width: 32 }} />
        </View>

        <ScrollView contentContainerStyle={styles.scroll}>
          {/* Mini Eval Graph */}
          <View style={styles.graphCard}>
            <Svg width="100%" height={70} viewBox="0 0 300 70">
              <Rect x="0" y="0" width="300" height="70" fill="#21201D" rx="6" />
              <Line x1="0" y1="35" x2="300" y2="35" stroke="#45433E" strokeWidth="1" />
              {moves.length > 1 && (
                <Polyline fill="none" stroke="#F0F0F0" strokeWidth="2" points={graphPoints} />
              )}
            </Svg>
            <Text style={styles.openingText}>{opening}</Text>
          </View>

          {/* Players & Accuracy */}
          <View style={styles.playersRow}>
            <View style={styles.playerCol}>
              <Text style={styles.playerName} numberOfLines={1}>{white.username}</Text>
              <Text style={styles.playerElo}>{white.elo}</Text>
              <View style={styles.accBoxWhite}>
                <Text style={styles.accTextWhite}>{white.accuracy.toFixed(1)}</Text>
              </View>
            </View>
            <Text style={styles.midHeader}>Accuracy</Text>
            <View style={styles.playerCol}>
              <Text style={styles.playerName} numberOfLines={1}>{black.username}</Text>
              <Text style={styles.playerElo}>{black.elo}</Text>
              <View style={styles.accBoxBlack}>
                <Text style={styles.accTextBlack}>{black.accuracy.toFixed(1)}</Text>
              </View>
            </View>
          </View>

          {/* Move Classifications */}
          <View style={styles.tableCard}>
            {ROW_LABELS.map(({ key, title }) => {
              const meta = LABEL_META[key];
              return (
                <View key={key} style={styles.tableRow}>
                  <Text style={styles.rowTitle}>{title}</Text>
                  <Text style={[styles.countVal, { color: white.counts[key] > 0 ? meta.bg : '#7A7874' }]}>
                    {white.counts[key]}
                  </Text>
                  <View style={[styles.dotBadge, { backgroundColor: meta.bg }]}>
                    <Text style={styles.dotSymbol}>{meta.symbol}</Text>
                  </View>
                  <Text style={[styles.countVal, { color: black.counts[key] > 0 ? meta.bg : '#7A7874' }]}>
                    {black.counts[key]}
                  </Text>
                </View>
              );
            })}
          </View>

          {/* Phases & Game Rating */}
          <View style={styles.tableCard}>
            <View style={styles.phaseRow}>
              <Text style={styles.rowTitle}>Opening</Text>
              <Text style={styles.phaseVal}>{white.phases.opening !== null ? `${white.phases.opening}%` : '—'}</Text>
              <Text style={styles.phaseVal}>{black.phases.opening !== null ? `${black.phases.opening}%` : '—'}</Text>
            </View>
            <View style={styles.phaseRow}>
              <Text style={styles.rowTitle}>Middlegame</Text>
              <Text style={styles.phaseVal}>{white.phases.middlegame !== null ? `${white.phases.middlegame}%` : '—'}</Text>
              <Text style={styles.phaseVal}>{black.phases.middlegame !== null ? `${black.phases.middlegame}%` : '—'}</Text>
            </View>
            <View style={styles.phaseRow}>
              <Text style={styles.rowTitle}>Endgame</Text>
              <Text style={styles.phaseVal}>{white.phases.endgame !== null ? `${white.phases.endgame}%` : '—'}</Text>
              <Text style={styles.phaseVal}>{black.phases.endgame !== null ? `${black.phases.endgame}%` : '—'}</Text>
            </View>
          </View>

          {/* Game Rating */}
          <View style={styles.playersRow}>
            <Text style={styles.midHeader}>Game Rating</Text>
            <View style={styles.ratingBoxWhite}>
              <Text style={styles.accTextWhite}>{white.estimatedRating}</Text>
            </View>
            <View style={styles.ratingBoxBlack}>
              <Text style={styles.accTextBlack}>{black.estimatedRating}</Text>
            </View>
          </View>

          <Text style={styles.engineNote}>Analyzed with: {review.engineName}</Text>

          <Pressable onPress={onClose} style={styles.continueBtn}>
            <Text style={styles.continueText}>Continue Review</Text>
          </Pressable>
        </ScrollView>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#262421' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingTop: 46,
    paddingBottom: 12,
    backgroundColor: '#302E2B',
  },
  backBtn: { padding: 4 },
  headerTitle: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
  scroll: { padding: 16, paddingBottom: 40 },
  graphCard: { backgroundColor: '#302E2B', borderRadius: 10, padding: 10, marginBottom: 16 },
  openingText: { color: '#B3B1AD', fontSize: 12, marginTop: 8, textAlign: 'center', fontWeight: '600' },
  playersRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
    paddingHorizontal: 4,
  },
  playerCol: { alignItems: 'center', width: 105 },
  playerName: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  playerElo: { color: '#9E9C98', fontSize: 12, marginBottom: 6 },
  midHeader: { color: '#C7C5C1', fontSize: 14, fontWeight: '700' },
  accBoxWhite: { backgroundColor: '#FFFFFF', borderRadius: 8, paddingVertical: 8, paddingHorizontal: 20 },
  accBoxBlack: { backgroundColor: '#3C3A36', borderRadius: 8, paddingVertical: 8, paddingHorizontal: 20 },
  accTextWhite: { color: '#262421', fontSize: 18, fontWeight: '900' },
  accTextBlack: { color: '#FFFFFF', fontSize: 18, fontWeight: '900' },
  tableCard: { backgroundColor: '#302E2B', borderRadius: 10, paddingVertical: 6, paddingHorizontal: 14, marginBottom: 14 },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#3E3C38',
  },
  rowTitle: { flex: 1, color: '#D6D4D0', fontSize: 14, fontWeight: '600' },
  countVal: { width: 44, textAlign: 'center', fontSize: 16, fontWeight: '800' },
  dotBadge: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginHorizontal: 10 },
  dotSymbol: { color: '#FFFFFF', fontSize: 11, fontWeight: '900' },
  phaseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#3E3C38',
  },
  phaseVal: { width: 64, textAlign: 'center', color: '#E5E5E5', fontSize: 14, fontWeight: '700' },
  ratingBoxWhite: { backgroundColor: '#FFFFFF', borderRadius: 8, paddingVertical: 8, paddingHorizontal: 24 },
  ratingBoxBlack: { backgroundColor: '#3C3A36', borderRadius: 8, paddingVertical: 8, paddingHorizontal: 24 },
  engineNote: { color: '#8A8884', fontSize: 12, textAlign: 'center', marginBottom: 16 },
  continueBtn: {
    backgroundColor: '#81B64C',
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
    shadowColor: '#5D8B30',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.5,
    shadowRadius: 0,
  },
  continueText: { color: '#FFFFFF', fontSize: 17, fontWeight: '900' },
});
