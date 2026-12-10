import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  ScrollView,
  Modal,
  ActivityIndicator,
  StyleSheet,
  Alert,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { FadeInDown, FadeIn } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import {
  ChessComGameSummary,
  fetchRecentChessComGames,
} from '../services/chesscomApi';
import { engineService } from '../services/engineService';
import { soundService } from '../services/soundService';
import { OexEngineInfo } from '../../modules/oex-chess-engine';
import { FullGameReview } from '../engine/evaluator';
import { BOARD_THEME_LIST, BoardThemeId } from '../engine/boardThemes';

export interface SavedReviewItem {
  id: string;
  savedAt: number;
  review: FullGameReview;
  flipped: boolean;
}

interface HomeScreenProps {
  savedReviews: SavedReviewItem[];
  blunderCount: number;
  themeId: BoardThemeId;
  analysisDepth: number;
  soundEnabled: boolean;
  onChangeTheme: (id: BoardThemeId) => void;
  onChangeDepth: (d: number) => void;
  onToggleSound: (val: boolean) => void;
  onAnalyzePgn: (pgn: string, flipped?: boolean) => void;
  onOpenSaved: (item: SavedReviewItem) => void;
  onDeleteSaved: (id: string) => void;
  onOpenBlunderPuzzles: () => void;
  onOpenOpenings: () => void;
  onStartPlayVsBot: (elo: number) => void;
}

const ELO_CHOICES = [800, 1100, 1400, 1700, 2000, 2400, 2800];
const DEPTH_CHOICES = [
  { d: 12, label: '12 (سريع)' },
  { d: 14, label: '14 (متوازن)' },
  { d: 16, label: '16 (دقيق)' },
  { d: 18, label: '18 (عميق)' },
];

export const HomeScreen: React.FC<HomeScreenProps> = ({
  savedReviews,
  blunderCount,
  themeId,
  analysisDepth,
  soundEnabled,
  onChangeTheme,
  onChangeDepth,
  onToggleSound,
  onAnalyzePgn,
  onOpenSaved,
  onDeleteSaved,
  onOpenBlunderPuzzles,
  onOpenOpenings,
  onStartPlayVsBot,
}) => {
  const { width, height } = useWindowDimensions();
  const isTabletLandscape = width >= 760 && width > height;

  const [username, setUsername] = useState('ghost_ff_ofcl');
  const [games, setGames] = useState<ChessComGameSummary[]>([]);
  const [loadingGames, setLoadingGames] = useState(false);

  const [oexConnected, setOexConnected] = useState(false);
  const [engineLabel, setEngineLabel] = useState('Checking OEX...');
  const [activePackage, setActivePackage] = useState<string | null>(null);
  const [availableEngines, setAvailableEngines] = useState<OexEngineInfo[]>([]);
  const [scanningOex, setScanningOex] = useState(false);

  const [engineModalVisible, setEngineModalVisible] = useState(false);
  const [settingsModalVisible, setSettingsModalVisible] = useState(false);
  const [pgnModalVisible, setPgnModalVisible] = useState(false);
  const [pgnInput, setPgnInput] = useState('');
  const [botElo, setBotElo] = useState(1400);

  const scanEngine = async (preferredPackage?: string) => {
    setScanningOex(true);
    try {
      const detected = await engineService.detectOexEngines();
      setAvailableEngines(detected);
      const res = await engineService.connectOex(preferredPackage);
      setOexConnected(res.connected);
      setEngineLabel(res.engineName);
      if (res.connected) {
        const chosen = preferredPackage
          ? detected.find((e) => e.packageName === preferredPackage) || detected[0]
          : detected.find((e) => e.name.toLowerCase().includes('stockfish')) || detected[0];
        setActivePackage(chosen?.packageName ?? null);
      } else {
        setActivePackage(null);
      }
    } finally {
      setScanningOex(false);
    }
  };

  useEffect(() => {
    scanEngine();
  }, []);

  // Aggregate Opening Stats from saved reviews
  const openingStats = useMemo(() => {
    const map = new Map<string, { name: string; count: number; accSum: number }>();
    for (const item of savedReviews) {
      const opName = (item.review.opening || 'Unknown').split(':')[0].trim();
      const myAcc = item.flipped ? item.review.black.accuracy : item.review.white.accuracy;
      const prev = map.get(opName) || { name: opName, count: 0, accSum: 0 };
      prev.count += 1;
      prev.accSum += myAcc;
      map.set(opName, prev);
    }
    return Array.from(map.values())
      .map((v) => ({ name: v.name, count: v.count, avgAcc: v.accSum / v.count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 4);
  }, [savedReviews]);

  const handleSelectEngine = async (pkg: string) => {
    Haptics.selectionAsync().catch(() => {});
    await scanEngine(pkg);
    setEngineModalVisible(false);
  };

  const handleFetchGames = async () => {
    const clean = username.trim();
    if (!clean) {
      Alert.alert('تنبيه', 'أدخل اسم حساب Chess.com أولاً');
      return;
    }
    setLoadingGames(true);
    try {
      const list = await fetchRecentChessComGames(clean, 20);
      setGames(list);
      if (list.length === 0) {
        Alert.alert('لا توجد مباريات', 'لم يتم العثور على مباريات حديثة لهذا الحساب.');
      }
    } catch (err: any) {
      Alert.alert('خطأ', err?.message || 'تعذر جلب المباريات من Chess.com');
    } finally {
      setLoadingGames(false);
    }
  };

  const handleAnalyzeCustomPgn = () => {
    const clean = pgnInput.trim();
    if (!clean) {
      Alert.alert('تنبيه', 'الصق نص PGN أولاً');
      return;
    }
    setPgnModalVisible(false);
    setPgnInput('');
    onAnalyzePgn(clean, false);
  };

  const leftColumn = (
    <View style={{ flex: 1, gap: 14 }}>
      {/* Chess.com Username Importer */}
      <Animated.View entering={FadeInDown.duration(260)} style={styles.card}>
        <Text style={styles.sectionTitle}>استيراد من Chess.com</Text>
        <View style={styles.inputRow}>
          <TextInput
            value={username}
            onChangeText={setUsername}
            placeholder="Chess.com username"
            placeholderTextColor="#7A7874"
            autoCapitalize="none"
            autoCorrect={false}
            style={styles.input}
          />
          <Pressable
            onPress={handleFetchGames}
            disabled={loadingGames}
            style={styles.fetchBtn}
          >
            {loadingGames ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text style={styles.fetchBtnText}>جلب المباريات</Text>
            )}
          </Pressable>
        </View>

        {games.length > 0 && (
          <View style={styles.gamesList}>
            {games.map((g, idx) => {
              const userLower = username.trim().toLowerCase();
              const isWhite = g.white.username.toLowerCase() === userLower;
              const myRes = isWhite ? g.white.result : g.black.result;
              const won = myRes === 'win';
              const draw =
                myRes === 'agreed' ||
                myRes === 'stalemate' ||
                myRes === 'repetition' ||
                myRes === 'insufficient' ||
                myRes === 'timevsinsufficient';
              const badgeColor = won ? '#81B64C' : draw ? '#8B8983' : '#FA412D';
              const badgeChar = won ? 'W' : draw ? 'D' : 'L';

              return (
                <Animated.View
                  key={g.url || idx}
                  entering={FadeIn.duration(180).delay(Math.min(idx * 22, 220))}
                >
                  <Pressable
                    onPress={() => onAnalyzePgn(g.pgn, !isWhite)}
                    style={styles.gameRow}
                  >
                    <View style={[styles.resBadge, { backgroundColor: badgeColor }]}>
                      <Text style={styles.resBadgeText}>{badgeChar}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.gamePlayers} numberOfLines={1}>
                        {g.white.username} ({g.white.rating}) vs {g.black.username} (
                        {g.black.rating})
                      </Text>
                      <Text style={styles.gameMeta}>
                        {g.timeClass.toUpperCase()} •{' '}
                        {new Date(g.endTime * 1000).toLocaleDateString()}
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color="#9E9B95" />
                  </Pressable>
                </Animated.View>
              );
            })}
          </View>
        )}
      </Animated.View>

      {/* Saved Reviews */}
      {savedReviews.length > 0 && (
        <Animated.View entering={FadeInDown.duration(280).delay(60)} style={styles.card}>
          <Text style={styles.sectionTitle}>المراجعات المحفوظة</Text>
          <View style={styles.gamesList}>
            {savedReviews.map((item) => (
              <View key={item.id} style={styles.savedRow}>
                <Pressable onPress={() => onOpenSaved(item)} style={{ flex: 1 }}>
                  <Text style={styles.gamePlayers} numberOfLines={1}>
                    {item.review.white.username} ({item.review.white.accuracy.toFixed(1)}%) vs{' '}
                    {item.review.black.username} ({item.review.black.accuracy.toFixed(1)}%)
                  </Text>
                  <Text style={styles.gameMeta} numberOfLines={1}>
                    {item.review.opening} • {item.review.engineName}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => onDeleteSaved(item.id)}
                  hitSlop={8}
                  style={{ padding: 4 }}
                >
                  <Ionicons name="trash-outline" size={18} color="#FA412D" />
                </Pressable>
              </View>
            ))}
          </View>
        </Animated.View>
      )}
    </View>
  );

  const rightColumn = (
    <View style={{ flex: 1, gap: 14 }}>
      {/* My Blunder Puzzles Card */}
      <Animated.View entering={FadeInDown.duration(260).delay(40)} style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Ionicons name="locate-outline" size={20} color="#FA412D" />
            <Text style={styles.sectionTitle}>بنك أخطائك الشخصية</Text>
          </View>
          <View style={styles.pillMuted}>
            <Text style={styles.pillMutedText}>My Blunder Puzzles</Text>
          </View>
        </View>
        <View style={styles.bentoActionRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.bigStat}>{blunderCount} أخطاء جاهزة للتدريب</Text>
            <Text style={styles.cardSub}>
              تدرّب على نفس الـ Blunders اللي وقعت فيها بمبارياتك الحقيقية.
            </Text>
          </View>
          <Pressable onPress={onOpenBlunderPuzzles} style={styles.greenPillBtn}>
            <Ionicons name="play" size={15} color="#FFFFFF" />
            <Text style={styles.greenPillText}>ابدأ التدريب</Text>
          </Pressable>
        </View>
      </Animated.View>

      {/* Openings Academy & 3,865 ECO Search Card */}
      <Animated.View entering={FadeInDown.duration(260).delay(80)} style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Ionicons name="book-outline" size={20} color="#26C2A3" />
            <Text style={styles.sectionTitle}>أكاديمية وموسوعة الافتتاحيات</Text>
          </View>
          <View style={styles.pillMuted}>
            <Text style={styles.pillMutedText}>3,865 ECO</Text>
          </View>
        </View>
        <Text style={styles.cardSub}>
          تعلّم أهم الافتتاحيات حسب مستواك (مبتدئ / متوسط / متقدم / ماستر) مع تدريب تفاعلي وبحث فوري.
        </Text>
        <Pressable
          onPress={onOpenOpenings}
          style={[styles.greenPillBtn, { backgroundColor: '#26C2A3', alignSelf: 'flex-start' }]}
        >
          <Ionicons name="school-outline" size={16} color="#FFFFFF" />
          <Text style={styles.greenPillText}>تصفّح وتعلّم الافتتاحيات</Text>
        </Pressable>
      </Animated.View>

      {/* Play vs Stockfish Card */}
      <Animated.View entering={FadeInDown.duration(260).delay(120)} style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Ionicons name="game-controller-outline" size={20} color="#E58F2A" />
            <Text style={styles.sectionTitle}>العب ضد Stockfish</Text>
          </View>
          <Text style={styles.eloValueTag}>{botElo === 2800 ? '2800+ Max' : `${botElo} Elo`}</Text>
        </View>
        <View style={styles.eloChipsRow}>
          {ELO_CHOICES.map((e) => (
            <Pressable
              key={e}
              onPress={() => setBotElo(e)}
              style={[styles.eloChip, botElo === e && styles.eloChipActive]}
            >
              <Text style={[styles.eloChipText, botElo === e && { color: '#FFFFFF' }]}>{e}</Text>
            </Pressable>
          ))}
        </View>
        <Pressable
          onPress={() => onStartPlayVsBot(botElo)}
          style={[styles.greenPillBtn, { backgroundColor: '#3B3935', borderWidth: 1, borderColor: '#81B64C' }]}
        >
          <Ionicons name="flash-outline" size={16} color="#81B64C" />
          <Text style={styles.greenPillText}>ابدأ مباراة ضد المحرك ({botElo})</Text>
        </Pressable>
      </Animated.View>

      {/* Opening Stats & Accuracy Card */}
      <Animated.View entering={FadeInDown.duration(260).delay(160)} style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Ionicons name="stats-chart-outline" size={19} color="#81B64C" />
            <Text style={styles.sectionTitle}>إحصائيات افتتاحياتك</Text>
          </View>
        </View>
        {openingStats.length === 0 ? (
          <Text style={styles.cardSub}>
            حلّل مبارياتك لتظهر هنا دقتك بكل افتتاحية وتكشف نقاط ضعفك تلقائياً.
          </Text>
        ) : (
          <View style={{ gap: 10 }}>
            {openingStats.map((st) => (
              <View key={st.name} style={{ gap: 4 }}>
                <View style={styles.cardHeaderRow}>
                  <Text style={styles.gamePlayers} numberOfLines={1}>
                    {st.name}
                  </Text>
                  <Text style={styles.accStatText}>
                    {st.avgAcc.toFixed(1)}% • {st.count} {st.count === 1 ? 'game' : 'games'}
                  </Text>
                </View>
                <View style={styles.statTrack}>
                  <View
                    style={[
                      styles.statFill,
                      { width: `${Math.min(100, Math.max(8, st.avgAcc))}%` },
                    ]}
                  />
                </View>
              </View>
            ))}
          </View>
        )}
      </Animated.View>
    </View>
  );

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      {/* Top Bar */}
      <View style={styles.header}>
        <View style={styles.brandGroup}>
          <Ionicons name="trophy" size={22} color="#81B64C" />
          <View>
            <Text style={styles.appTitle}>Chess Review Pro</Text>
            <Text style={styles.appSub}>V5.0 • Dream Edition</Text>
          </View>
        </View>

        {/* Center Engine Status Pill */}
        <Pressable
          onPress={() => {
            Haptics.selectionAsync().catch(() => {});
            setEngineModalVisible(true);
          }}
          style={[styles.enginePill, oexConnected && styles.enginePillConnected]}
        >
          <View
            style={[
              styles.statusDot,
              { backgroundColor: oexConnected ? '#FFFFFF' : '#E58F2A' },
            ]}
          />
          <Text style={styles.enginePillText} numberOfLines={1}>
            {engineLabel}
          </Text>
          <Ionicons name="chevron-down" size={14} color="#FFFFFF" />
        </Pressable>

        {/* Right Quick Controls */}
        <View style={styles.headerActions}>
          <Pressable
            onPress={() => setSettingsModalVisible(true)}
            style={styles.iconSquareBtn}
          >
            <Ionicons name="settings-outline" size={19} color="#FFFFFF" />
          </Pressable>
          <Pressable
            onPress={() => setPgnModalVisible(true)}
            style={styles.pgnHeaderBtn}
          >
            <Ionicons name="clipboard-outline" size={17} color="#FFFFFF" />
            <Text style={styles.pgnHeaderBtnText}>PGN</Text>
          </Pressable>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
      >
        {isTabletLandscape ? (
          <View style={styles.bentoRow}>
            {leftColumn}
            {rightColumn}
          </View>
        ) : (
          <View style={{ gap: 14 }}>
            {rightColumn}
            {leftColumn}
          </View>
        )}
      </ScrollView>

      {/* Choose Engine Modal */}
      <Modal
        visible={engineModalVisible}
        animationType="fade"
        transparent
        onRequestClose={() => setEngineModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalBox}>
            <View style={styles.cardHeaderRow}>
              <Text style={styles.modalTitle}>اختيار محرك الشطرنج (OEX)</Text>
              <Pressable
                onPress={() => scanEngine(activePackage ?? undefined)}
                disabled={scanningOex}
                style={styles.iconSquareBtn}
              >
                {scanningOex ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Ionicons name="refresh" size={18} color="#FFFFFF" />
                )}
              </Pressable>
            </View>

            {availableEngines.length === 0 ? (
              <View style={styles.emptyEngineBox}>
                <Ionicons name="alert-circle-outline" size={28} color="#E58F2A" />
                <Text style={styles.emptyEngineText}>
                  لم يتم العثور على محرك OEX مثبت. تأكد من تثبيت Stockfish 16 أو Stockfish 19 OEX من متجر Play ثم اضغط تحديث.
                </Text>
              </View>
            ) : (
              <View style={styles.gamesList}>
                {availableEngines.map((eng) => {
                  const isSelected = oexConnected && activePackage === eng.packageName;
                  return (
                    <Pressable
                      key={eng.packageName}
                      onPress={() => handleSelectEngine(eng.packageName)}
                      style={[styles.engineOptionRow, isSelected && styles.engineOptionActive]}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={styles.gamePlayers}>{eng.name}</Text>
                        <Text style={styles.gameMeta} numberOfLines={1}>
                          {eng.packageName}
                        </Text>
                      </View>
                      {isSelected ? (
                        <Ionicons name="checkmark-circle" size={22} color="#81B64C" />
                      ) : (
                        <Ionicons name="radio-button-off" size={20} color="#7A7874" />
                      )}
                    </Pressable>
                  );
                })}
              </View>
            )}

            <View style={styles.modalActions}>
              <Pressable onPress={() => setEngineModalVisible(false)} style={styles.cancelBtn}>
                <Text style={styles.cancelBtnText}>إغلاق</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Settings Modal (Theme, Depth, Sound) */}
      <Modal
        visible={settingsModalVisible}
        animationType="fade"
        transparent
        onRequestClose={() => setSettingsModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalBox}>
            <Text style={styles.modalTitle}>إعدادات التطبيق</Text>

            <Text style={styles.settingLabel}>ثيم الرقعة</Text>
            <View style={styles.eloChipsRow}>
              {BOARD_THEME_LIST.map((t) => (
                <Pressable
                  key={t.id}
                  onPress={() => onChangeTheme(t.id)}
                  style={[styles.themeChoice, themeId === t.id && styles.themeChoiceActive]}
                >
                  <View style={[styles.themeSwatch, { backgroundColor: t.dark }]} />
                  <Text style={styles.themeChoiceText}>{t.nameAr}</Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.settingLabel}>عمق تحليل المحرك (Depth)</Text>
            <View style={styles.eloChipsRow}>
              {DEPTH_CHOICES.map((dc) => (
                <Pressable
                  key={dc.d}
                  onPress={() => onChangeDepth(dc.d)}
                  style={[styles.eloChip, analysisDepth === dc.d && styles.eloChipActive]}
                >
                  <Text
                    style={[styles.eloChipText, analysisDepth === dc.d && { color: '#FFFFFF' }]}
                  >
                    {dc.label}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Pressable
              onPress={() => {
                const next = !soundEnabled;
                soundService.setEnabled(next);
                onToggleSound(next);
                if (next) soundService.play('move');
              }}
              style={styles.soundToggleRow}
            >
              <Text style={styles.gamePlayers}>أصوات الشطرنج الحقيقية</Text>
              <Ionicons
                name={soundEnabled ? 'volume-high' : 'volume-mute'}
                size={22}
                color={soundEnabled ? '#81B64C' : '#9E9B95'}
              />
            </Pressable>

            <View style={styles.modalActions}>
              <Pressable onPress={() => setSettingsModalVisible(false)} style={styles.analyzeBtn}>
                <Text style={styles.analyzeBtnText}>حفظ</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Paste PGN Modal */}
      <Modal
        visible={pgnModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setPgnModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalBox}>
            <Text style={styles.modalTitle}>لصق PGN للمراجعة</Text>
            <TextInput
              value={pgnInput}
              onChangeText={setPgnInput}
              multiline
              placeholder="[Site &quot;Chess.com&quot;]&#10;1. e4 e5 2. Nf3 Nc6 ..."
              placeholderTextColor="#7A7874"
              style={styles.pgnTextArea}
              textAlignVertical="top"
            />
            <View style={styles.modalActions}>
              <Pressable onPress={() => setPgnModalVisible(false)} style={styles.cancelBtn}>
                <Text style={styles.cancelBtnText}>إلغاء</Text>
              </Pressable>
              <Pressable onPress={handleAnalyzeCustomPgn} style={styles.analyzeBtn}>
                <Text style={styles.analyzeBtnText}>تحليل المباراة</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#1F1E1C' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#262421',
    paddingHorizontal: 14,
    paddingVertical: 11,
    gap: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#33312D',
  },
  brandGroup: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  appTitle: { color: '#FFFFFF', fontSize: 17, fontWeight: '800' },
  appSub: { color: '#81B64C', fontSize: 11, fontWeight: '700' },
  enginePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#3B3935',
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 20,
    maxWidth: 230,
  },
  enginePillConnected: { backgroundColor: '#69993B' },
  enginePillText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800', flexShrink: 1 },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  iconSquareBtn: { backgroundColor: '#3B3935', padding: 8, borderRadius: 8 },
  pgnHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#3B3935',
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 8,
  },
  pgnHeaderBtnText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  scroll: { padding: 14, paddingBottom: 26 },
  bentoRow: { flexDirection: 'row', gap: 14, alignItems: 'flex-start' },
  card: {
    backgroundColor: '#262421',
    borderRadius: 14,
    padding: 14,
    gap: 10,
    borderWidth: 1,
    borderColor: '#34322E',
  },
  cardHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  sectionTitle: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  pillMuted: { backgroundColor: '#35332F', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  pillMutedText: { color: '#B5B3AE', fontSize: 10, fontWeight: '700' },
  bentoActionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  bigStat: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  cardSub: { color: '#9E9B95', fontSize: 12, lineHeight: 17 },
  greenPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#81B64C',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
  },
  greenPillText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  eloValueTag: { color: '#81B64C', fontSize: 13, fontWeight: '800' },
  eloChipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  eloChip: { backgroundColor: '#302E2B', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  eloChipActive: { backgroundColor: '#81B64C' },
  eloChipText: { color: '#C7C5C0', fontSize: 12, fontWeight: '700' },
  accStatText: { color: '#81B64C', fontSize: 11, fontWeight: '700' },
  statTrack: { height: 7, backgroundColor: '#1E1D1A', borderRadius: 4, overflow: 'hidden' },
  statFill: { height: '100%', backgroundColor: '#81B64C', borderRadius: 4 },
  inputRow: { flexDirection: 'row', gap: 8 },
  input: {
    flex: 1,
    backgroundColor: '#1E1D1A',
    color: '#FFFFFF',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    borderWidth: 1,
    borderColor: '#3D3B37',
  },
  fetchBtn: {
    backgroundColor: '#81B64C',
    borderRadius: 8,
    paddingHorizontal: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  fetchBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  gamesList: { gap: 8, marginTop: 4 },
  gameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#302E2B',
    borderRadius: 9,
    padding: 10,
    gap: 10,
  },
  savedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#302E2B',
    borderRadius: 9,
    padding: 10,
    gap: 8,
  },
  resBadge: { width: 26, height: 26, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  resBadgeText: { color: '#FFFFFF', fontSize: 13, fontWeight: '900' },
  gamePlayers: { color: '#F0F0F0', fontSize: 13, fontWeight: '700' },
  gameMeta: { color: '#9E9B95', fontSize: 11, marginTop: 2 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.74)',
    justifyContent: 'center',
    padding: 16,
  },
  modalBox: {
    backgroundColor: '#262421',
    borderRadius: 14,
    padding: 16,
    gap: 12,
    maxWidth: 520,
    width: '100%',
    alignSelf: 'center',
  },
  modalTitle: { color: '#FFFFFF', fontSize: 17, fontWeight: '800' },
  settingLabel: { color: '#D4D2CD', fontSize: 13, fontWeight: '700', marginTop: 4 },
  themeChoice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#302E2B',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  themeChoiceActive: { borderColor: '#81B64C', backgroundColor: '#2E3528' },
  themeSwatch: { width: 14, height: 14, borderRadius: 3 },
  themeChoiceText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  soundToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#302E2B',
    padding: 12,
    borderRadius: 9,
  },
  emptyEngineBox: {
    backgroundColor: '#1E1D1A',
    borderRadius: 10,
    padding: 16,
    alignItems: 'center',
    gap: 8,
  },
  emptyEngineText: { color: '#D4D2CD', fontSize: 13, textAlign: 'center', lineHeight: 20 },
  engineOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#302E2B',
    borderRadius: 10,
    padding: 12,
    gap: 10,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  engineOptionActive: { borderColor: '#81B64C', backgroundColor: '#2E3528' },
  pgnTextArea: {
    backgroundColor: '#1E1D1A',
    color: '#FFFFFF',
    borderRadius: 8,
    padding: 12,
    minHeight: 160,
    maxHeight: 260,
    fontSize: 12,
    borderWidth: 1,
    borderColor: '#3D3B37',
  },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10 },
  cancelBtn: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 8, backgroundColor: '#3B3935' },
  cancelBtnText: { color: '#E5E5E5', fontWeight: '700' },
  analyzeBtn: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 8, backgroundColor: '#81B64C' },
  analyzeBtnText: { color: '#FFFFFF', fontWeight: '800' },
});
