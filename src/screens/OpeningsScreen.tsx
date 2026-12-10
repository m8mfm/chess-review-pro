import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { Chess, Square } from 'chess.js';
import * as Haptics from 'expo-haptics';
import {
  CURATED_OPENINGS,
  CuratedOpeningLesson,
  EcoSearchItem,
  LEVEL_META,
  OpeningLevel,
  searchEcoOpenings,
} from '../engine/openingsCatalog';
import { BoardThemeId } from '../engine/boardThemes';
import { ChessBoard60fps } from '../components/ChessBoard60fps';
import { soundService } from '../services/soundService';

interface OpeningsScreenProps {
  themeId: BoardThemeId;
  onPlayFromFen: (fen: string, title: string, flipped: boolean) => void;
  onBack: () => void;
}

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export const OpeningsScreen: React.FC<OpeningsScreenProps> = ({
  themeId,
  onPlayFromFen,
  onBack,
}) => {
  const { width, height } = useWindowDimensions();
  const isLandscape = width >= 720 && width > height;

  const [tab, setTab] = useState<'learn' | 'search'>('learn');
  const [selectedLevel, setSelectedLevel] = useState<OpeningLevel>('beginner');
  const [searchQuery, setSearchQuery] = useState('');

  // Active lesson or searched ECO position
  const [activeLesson, setActiveLesson] = useState<CuratedOpeningLesson | null>(null);
  const [activeEco, setActiveEco] = useState<EcoSearchItem | null>(null);
  const [stepIdx, setStepIdx] = useState(0);
  const [drillMode, setDrillMode] = useState(false);
  const [drillStatus, setDrillStatus] = useState<string>('');

  const filteredLessons = useMemo(
    () => CURATED_OPENINGS.filter((o) => o.level === selectedLevel),
    [selectedLevel]
  );

  const searchResults = useMemo(
    () => (tab === 'search' ? searchEcoOpenings(searchQuery, 60) : []),
    [tab, searchQuery]
  );

  // Compute FEN + lastMove for active lesson step
  const lessonState = useMemo(() => {
    if (!activeLesson) return { fen: START_FEN, lastMove: null as { from: Square; to: Square } | null };
    const c = new Chess();
    let last: { from: Square; to: Square } | null = null;
    for (let i = 0; i < Math.min(stepIdx, activeLesson.moves.length); i++) {
      const m = c.move(activeLesson.moves[i]);
      if (m) last = { from: m.from, to: m.to };
    }
    return { fen: c.fen(), lastMove: last };
  }, [activeLesson, stepIdx]);

  const openLesson = (lesson: CuratedOpeningLesson) => {
    setActiveEco(null);
    setActiveLesson(lesson);
    setStepIdx(0);
    setDrillMode(false);
    setDrillStatus('');
    Haptics.selectionAsync().catch(() => {});
  };

  const openEco = (item: EcoSearchItem) => {
    setActiveLesson(null);
    setActiveEco(item);
    setDrillMode(false);
    Haptics.selectionAsync().catch(() => {});
  };

  const stepLesson = (nextStep: number) => {
    if (!activeLesson) return;
    const clamped = Math.max(0, Math.min(activeLesson.moves.length, nextStep));
    setStepIdx(clamped);
    if (clamped > stepIdx) {
      soundService.playForSan(activeLesson.moves[clamped - 1]);
    } else {
      soundService.play('move');
    }
  };

  const startDrill = () => {
    if (!activeLesson) return;
    setDrillMode(true);
    if (activeLesson.side === 'b') {
      // Auto-play White's first move
      setStepIdx(1);
      setDrillStatus(`دورك بالأسود! العب الرد الصحيح بعد ${activeLesson.moves[0]}`);
      soundService.playForSan(activeLesson.moves[0]);
    } else {
      setStepIdx(0);
      setDrillStatus('دورك بالأبيض! ابدأ النقلة الأولى في الافتتاحية.');
    }
  };

  const handleDrillMove = (from: Square, to: Square) => {
    if (!activeLesson || !drillMode) return;
    if (stepIdx >= activeLesson.moves.length) return;
    const expectedSan = activeLesson.moves[stepIdx];
    const c = new Chess(lessonState.fen);
    try {
      const played = c.move({ from, to, promotion: 'q' });
      if (!played) return;
      if (played.san === expectedSan) {
        soundService.playForSan(played.san, 'Brilliant');
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        const nextIdx = stepIdx + 1;
        if (nextIdx >= activeLesson.moves.length) {
          setStepIdx(nextIdx);
          setDrillStatus('ممتاز! أتقنت خط الافتتاحية بالكامل.');
          return;
        }
        // Auto-reply opponent's book move after 380ms
        setStepIdx(nextIdx);
        setDrillStatus(`صح! (${played.san}) — الخصم يرد...`);
        setTimeout(() => {
          const replySan = activeLesson.moves[nextIdx];
          setStepIdx(nextIdx + 1);
          soundService.playForSan(replySan);
          if (nextIdx + 1 >= activeLesson.moves.length) {
            setDrillStatus('ممتاز! أتقنت خط الافتتاحية بالكامل.');
          } else {
            setDrillStatus(`رد الخصم بـ ${replySan} — شو نقلتك التالية؟`);
          }
        }, 380);
      } else {
        soundService.play('blunder');
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
        setDrillStatus(`ليست النقلة المقصودة (${played.san}). حاول مرة أخرى أو اضغط تلميح.`);
      }
    } catch {}
  };

  const boardSize = isLandscape
    ? Math.min(height - 140, width * 0.46, 480)
    : Math.min(width - 28, 380);

  // Active detail view (Lesson or ECO Search item)
  if (activeLesson || activeEco) {
    const fen = activeLesson ? lessonState.fen : `${activeEco!.epd} 0 1`;
    const flipped = activeLesson ? activeLesson.side === 'b' : false;
    const title = activeLesson ? activeLesson.nameAr : activeEco!.name;
    const subtitle = activeLesson
      ? `${activeLesson.eco} • ${activeLesson.nameEn} • ${activeLesson.eloRange}`
      : `ECO ${activeEco!.eco}`;

    // Hint arrow in drill mode
    let hintArrow: { from: Square; to: Square; color: string } | null = null;
    if (activeLesson && !drillMode && stepIdx < activeLesson.moves.length) {
      const c = new Chess(fen);
      const m = c.move(activeLesson.moves[stepIdx]);
      if (m) hintArrow = { from: m.from, to: m.to, color: 'rgba(129, 182, 76, 0.85)' };
    }

    const detailPanel = (
      <ScrollView contentContainerStyle={styles.detailScroll}>
        <View style={styles.detailCard}>
          <Text style={styles.detailTitle}>{title}</Text>
          <Text style={styles.detailSub}>{subtitle}</Text>

          {activeLesson && (
            <>
              <View style={styles.infoBox}>
                <Text style={styles.infoBoxLabel}>الفكرة والخطة الأساسية:</Text>
                <Text style={styles.infoBoxText}>{activeLesson.planAr}</Text>
              </View>
              <View style={[styles.infoBox, { borderColor: '#E58F2A' }]}>
                <Text style={[styles.infoBoxLabel, { color: '#E58F2A' }]}>انتبه لهذا الفخ:</Text>
                <Text style={styles.infoBoxText}>{activeLesson.trapAr}</Text>
              </View>

              {drillMode && (
                <View style={[styles.infoBox, { borderColor: '#26C2A3', backgroundColor: '#1F2A28' }]}>
                  <Text style={[styles.infoBoxLabel, { color: '#26C2A3' }]}>وضع التدريب التفاعلي:</Text>
                  <Text style={styles.infoBoxText}>{drillStatus}</Text>
                </View>
              )}

              {/* Move Chips */}
              <View style={styles.movesWrap}>
                {activeLesson.moves.map((san, idx) => (
                  <Pressable
                    key={idx}
                    onPress={() => {
                      setDrillMode(false);
                      stepLesson(idx + 1);
                    }}
                    style={[
                      styles.stepChip,
                      stepIdx === idx + 1 && styles.stepChipActive,
                      drillMode && idx >= stepIdx && { opacity: 0.25 },
                    ]}
                  >
                    <Text style={styles.stepChipText}>
                      {idx % 2 === 0 ? `${Math.floor(idx / 2) + 1}. ` : ''}
                      {drillMode && idx >= stepIdx ? '???' : san}
                    </Text>
                  </Pressable>
                ))}
              </View>

              {/* Controls */}
              <View style={styles.controlsRow}>
                <Pressable
                  onPress={() => {
                    setDrillMode(false);
                    stepLesson(stepIdx - 1);
                  }}
                  style={styles.ctrlBtn}
                >
                  <Ionicons name="chevron-back" size={20} color="#FFFFFF" />
                </Pressable>
                <Pressable
                  onPress={() => {
                    setDrillMode(false);
                    stepLesson(stepIdx + 1);
                  }}
                  style={[styles.ctrlBtn, { flex: 1, backgroundColor: '#81B64C' }]}
                >
                  <Text style={styles.ctrlBtnText}>النقلة التالية</Text>
                  <Ionicons name="chevron-forward" size={18} color="#FFFFFF" />
                </Pressable>
                <Pressable
                  onPress={startDrill}
                  style={[styles.ctrlBtn, { backgroundColor: '#26C2A3', paddingHorizontal: 14 }]}
                >
                  <Ionicons name="fitness-outline" size={18} color="#FFFFFF" />
                  <Text style={styles.ctrlBtnText}>تدرّب</Text>
                </Pressable>
              </View>
            </>
          )}

          <Pressable
            onPress={() => onPlayFromFen(fen, title, flipped)}
            style={styles.playVsBtn}
          >
            <Ionicons name="game-controller-outline" size={18} color="#FFFFFF" />
            <Text style={styles.playVsBtnText}>العب من هالوضعية ضد Stockfish</Text>
          </Pressable>
        </View>
      </ScrollView>
    );

    return (
      <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <Pressable
            onPress={() => {
              setActiveLesson(null);
              setActiveEco(null);
            }}
            style={styles.iconBtn}
            hitSlop={10}
          >
            <Ionicons name="arrow-back" size={24} color="#FFFFFF" />
          </Pressable>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {title}
          </Text>
          <View style={{ width: 32 }} />
        </View>

        {isLandscape ? (
          <View style={styles.landscapeWrap}>
            <View style={styles.boardWrap}>
              <ChessBoard60fps
                fen={fen}
                size={boardSize}
                flipped={flipped}
                themeId={themeId}
                lastMove={activeLesson ? lessonState.lastMove : null}
                arrow={hintArrow}
                interactive={drillMode}
                onUserMove={handleDrillMove}
              />
            </View>
            <View style={{ flex: 1 }}>{detailPanel}</View>
          </View>
        ) : (
          <ScrollView contentContainerStyle={{ padding: 14, gap: 12 }}>
            <View style={styles.boardWrap}>
              <ChessBoard60fps
                fen={fen}
                size={boardSize}
                flipped={flipped}
                themeId={themeId}
                lastMove={activeLesson ? lessonState.lastMove : null}
                arrow={hintArrow}
                interactive={drillMode}
                onUserMove={handleDrillMove}
              />
            </View>
            {detailPanel}
          </ScrollView>
        )}
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable onPress={onBack} style={styles.iconBtn} hitSlop={10}>
          <Ionicons name="arrow-back" size={24} color="#FFFFFF" />
        </Pressable>
        <Text style={styles.headerTitle}>أكاديمية وموسوعة الافتتاحيات</Text>
        <View style={{ width: 32 }} />
      </View>

      {/* Mode Switch Tabs */}
      <View style={styles.tabBar}>
        <Pressable
          onPress={() => setTab('learn')}
          style={[styles.tabBtn, tab === 'learn' && styles.tabBtnActive]}
        >
          <Ionicons name="school-outline" size={16} color={tab === 'learn' ? '#FFFFFF' : '#9E9B95'} />
          <Text style={[styles.tabText, tab === 'learn' && styles.tabTextActive]}>
            تعلّم حسب المستوى
          </Text>
        </Pressable>
        <Pressable
          onPress={() => setTab('search')}
          style={[styles.tabBtn, tab === 'search' && styles.tabBtnActive]}
        >
          <Ionicons name="search-outline" size={16} color={tab === 'search' ? '#FFFFFF' : '#9E9B95'} />
          <Text style={[styles.tabText, tab === 'search' && styles.tabTextActive]}>
            بحث في 3,865 افتتاحية
          </Text>
        </Pressable>
      </View>

      {tab === 'learn' ? (
        <ScrollView contentContainerStyle={styles.scrollContent}>
          {/* Level Selector Pills */}
          <View style={styles.levelRow}>
            {(['beginner', 'intermediate', 'advanced', 'master'] as OpeningLevel[]).map((lvl) => {
              const meta = LEVEL_META[lvl];
              const active = selectedLevel === lvl;
              return (
                <Pressable
                  key={lvl}
                  onPress={() => setSelectedLevel(lvl)}
                  style={[
                    styles.levelPill,
                    active && { backgroundColor: meta.color, borderColor: meta.color },
                  ]}
                >
                  <Text style={[styles.levelTitle, active && { color: '#FFFFFF' }]}>
                    {meta.titleAr}
                  </Text>
                  <Text style={[styles.levelElo, active && { color: '#F0F0F0' }]}>
                    {meta.elo}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.lessonGrid}>
            {filteredLessons.map((lesson, idx) => (
              <Animated.View
                key={lesson.id}
                entering={FadeInDown.duration(220).delay(idx * 40)}
                style={[styles.lessonCard, isLandscape && { width: '48.5%' }]}
              >
                <Pressable onPress={() => openLesson(lesson)} style={{ gap: 6 }}>
                  <View style={styles.lessonTopRow}>
                    <View
                      style={[
                        styles.ecoPill,
                        { backgroundColor: LEVEL_META[lesson.level].color },
                      ]}
                    >
                      <Text style={styles.ecoPillText}>{lesson.eco}</Text>
                    </View>
                    <Text style={styles.sideTag}>
                      {lesson.side === 'w' ? 'للأبيض ♔' : 'للأسود ♚'}
                    </Text>
                  </View>
                  <Text style={styles.lessonNameAr}>{lesson.nameAr}</Text>
                  <Text style={styles.lessonNameEn}>{lesson.nameEn}</Text>
                  <Text style={styles.lessonPlan} numberOfLines={2}>
                    {lesson.planAr}
                  </Text>
                </Pressable>
              </Animated.View>
            ))}
          </View>
        </ScrollView>
      ) : (
        <View style={{ flex: 1, padding: 14, gap: 10 }}>
          <View style={styles.searchBox}>
            <Ionicons name="search" size={18} color="#9E9B95" />
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="ابحث بالاسم أو كود ECO (مثل Sicilian, C50, Caro-Kann)..."
              placeholderTextColor="#7A7874"
              style={styles.searchInput}
              autoCapitalize="none"
            />
          </View>
          <ScrollView contentContainerStyle={{ gap: 8 }}>
            {searchResults.map((item, idx) => (
              <Pressable
                key={`${item.eco}_${idx}`}
                onPress={() => openEco(item)}
                style={styles.ecoRow}
              >
                <View style={styles.ecoCodeBadge}>
                  <Text style={styles.ecoCodeText}>{item.eco}</Text>
                </View>
                <Text style={styles.ecoRowName} numberOfLines={1}>
                  {item.name}
                </Text>
                <Ionicons name="chevron-forward" size={18} color="#9E9B95" />
              </Pressable>
            ))}
          </ScrollView>
        </View>
      )}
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
  tabBar: {
    flexDirection: 'row',
    backgroundColor: '#262421',
    margin: 12,
    borderRadius: 10,
    padding: 4,
    gap: 4,
  },
  tabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 8,
  },
  tabBtnActive: { backgroundColor: '#81B64C' },
  tabText: { color: '#9E9B95', fontSize: 13, fontWeight: '700' },
  tabTextActive: { color: '#FFFFFF' },
  scrollContent: { paddingHorizontal: 14, paddingBottom: 24, gap: 14 },
  levelRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  levelPill: {
    flex: 1,
    minWidth: 78,
    backgroundColor: '#2B2926',
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 6,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#3D3B37',
  },
  levelTitle: { color: '#E5E5E5', fontSize: 13, fontWeight: '800' },
  levelElo: { color: '#9E9B95', fontSize: 10, fontWeight: '600', marginTop: 2 },
  lessonGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  lessonCard: {
    width: '100%',
    backgroundColor: '#262421',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#35332F',
  },
  lessonTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  ecoPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  ecoPillText: { color: '#FFFFFF', fontSize: 11, fontWeight: '900' },
  sideTag: { color: '#C7C5C0', fontSize: 12, fontWeight: '700' },
  lessonNameAr: { color: '#FFFFFF', fontSize: 16, fontWeight: '800', marginTop: 2 },
  lessonNameEn: { color: '#9E9B95', fontSize: 12, fontWeight: '600' },
  lessonPlan: { color: '#D4D2CD', fontSize: 12, lineHeight: 18, marginTop: 4 },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#262421',
    borderRadius: 10,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: '#3D3B37',
    gap: 8,
  },
  searchInput: { flex: 1, color: '#FFFFFF', paddingVertical: 10, fontSize: 14 },
  ecoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#262421',
    padding: 11,
    borderRadius: 9,
    gap: 10,
  },
  ecoCodeBadge: {
    backgroundColor: '#3B3935',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  ecoCodeText: { color: '#81B64C', fontSize: 12, fontWeight: '800' },
  ecoRowName: { flex: 1, color: '#F0F0F0', fontSize: 13, fontWeight: '600' },
  landscapeWrap: { flex: 1, flexDirection: 'row', padding: 14, gap: 16 },
  boardWrap: { alignItems: 'center', justifyContent: 'center' },
  detailScroll: { gap: 12, paddingBottom: 20 },
  detailCard: {
    backgroundColor: '#262421',
    borderRadius: 12,
    padding: 14,
    gap: 10,
    borderWidth: 1,
    borderColor: '#363430',
  },
  detailTitle: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
  detailSub: { color: '#81B64C', fontSize: 12, fontWeight: '700' },
  infoBox: {
    backgroundColor: '#1E1D1A',
    borderRadius: 8,
    padding: 10,
    borderLeftWidth: 3,
    borderColor: '#81B64C',
    gap: 4,
  },
  infoBoxLabel: { color: '#81B64C', fontSize: 12, fontWeight: '800' },
  infoBoxText: { color: '#E5E5E5', fontSize: 13, lineHeight: 19 },
  movesWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  stepChip: {
    backgroundColor: '#302E2B',
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 6,
  },
  stepChipActive: { backgroundColor: '#81B64C' },
  stepChipText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  controlsRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
  ctrlBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#3B3935',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  ctrlBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  playVsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#363430',
    borderWidth: 1,
    borderColor: '#81B64C',
    borderRadius: 9,
    paddingVertical: 11,
    marginTop: 4,
  },
  playVsBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
});
