import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  ActivityIndicator,
  StyleSheet,
  Alert,
} from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { StatusBar } from 'expo-status-bar';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { HomeScreen, SavedReviewItem } from './src/screens/HomeScreen';
import { ReviewScreen } from './src/screens/ReviewScreen';
import { OpeningsScreen } from './src/screens/OpeningsScreen';
import { PlayVsEngineScreen } from './src/screens/PlayVsEngineScreen';
import { BlunderPuzzleItem, BlunderPuzzlesScreen } from './src/screens/BlunderPuzzlesScreen';
import { FullGameReview, reviewPgnGame } from './src/engine/evaluator';
import { BoardThemeId } from './src/engine/boardThemes';
import { engineService } from './src/services/engineService';
import { soundService } from './src/services/soundService';
import { OexChessEngine } from './modules/oex-chess-engine';

const STORAGE_KEY = '@chess_review_saved_v1';
const PUZZLES_KEY = '@chess_review_puzzles_v2';
const SETTINGS_KEY = '@chess_review_settings_v2';
const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

type ActiveRoute =
  | { name: 'home' }
  | { name: 'review'; review: FullGameReview; flipped: boolean }
  | { name: 'openings' }
  | { name: 'play'; fen: string; title: string; elo: number; flipped: boolean; returnTo?: ActiveRoute }
  | { name: 'puzzles'; puzzles: BlunderPuzzleItem[]; title: string; isBank: boolean; returnTo?: ActiveRoute };

export default function App() {
  const [savedReviews, setSavedReviews] = useState<SavedReviewItem[]>([]);
  const [blunderBank, setBlunderBank] = useState<BlunderPuzzleItem[]>([]);
  const [route, setRoute] = useState<ActiveRoute>({ name: 'home' });

  const [themeId, setThemeId] = useState<BoardThemeId>('classic');
  const [analysisDepth, setAnalysisDepth] = useState<number>(14);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);

  const [analyzing, setAnalyzing] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 1 });

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) setSavedReviews(parsed);
        }
      })
      .catch(() => {});

    AsyncStorage.getItem(PUZZLES_KEY)
      .then((raw) => {
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) setBlunderBank(parsed);
        }
      })
      .catch(() => {});

    AsyncStorage.getItem(SETTINGS_KEY)
      .then((raw) => {
        if (raw) {
          const s = JSON.parse(raw);
          if (s.themeId) setThemeId(s.themeId);
          if (s.analysisDepth) {
            setAnalysisDepth(s.analysisDepth);
            engineService.setDefaultDepth(s.analysisDepth);
          }
          if (typeof s.soundEnabled === 'boolean') {
            setSoundEnabled(s.soundEnabled);
            soundService.setEnabled(s.soundEnabled);
          }
        }
      })
      .catch(() => {});
  }, []);

  const saveSettings = (next: { themeId?: BoardThemeId; analysisDepth?: number; soundEnabled?: boolean }) => {
    const merged = {
      themeId: next.themeId ?? themeId,
      analysisDepth: next.analysisDepth ?? analysisDepth,
      soundEnabled: next.soundEnabled ?? soundEnabled,
    };
    setThemeId(merged.themeId);
    setAnalysisDepth(merged.analysisDepth);
    setSoundEnabled(merged.soundEnabled);
    engineService.setDefaultDepth(merged.analysisDepth);
    soundService.setEnabled(merged.soundEnabled);
    AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(merged)).catch(() => {});
  };

  const persistSaved = async (list: SavedReviewItem[]) => {
    setSavedReviews(list);
    try {
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, 20)));
    } catch {}
  };

  const persistBlunderBank = (list: BlunderPuzzleItem[]) => {
    const trimmed = list.slice(0, 60);
    setBlunderBank(trimmed);
    AsyncStorage.setItem(PUZZLES_KEY, JSON.stringify(trimmed)).catch(() => {});
  };

  const handleAnalyzePgn = async (pgn: string, flipped?: boolean) => {
    setAnalyzing(true);
    setProgress({ done: 0, total: 1 });
    try {
      const shouldFlip =
        flipped !== undefined ? flipped : /\[Black\s+"ghost_ff_ofcl"\]/i.test(pgn);

      const result = await reviewPgnGame(
        pgn,
        (fen, depth, multipv) => engineService.evaluatePosition(fen, depth, multipv),
        (done, total) => setProgress({ done, total: Math.max(1, total) }),
        analysisDepth
      );

      const newItem: SavedReviewItem = {
        id: `${Date.now()}`,
        savedAt: Date.now(),
        review: result,
        flipped: shouldFlip,
      };
      setSavedReviews((prev) => {
        const next = [newItem, ...prev].slice(0, 20);
        AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => {});
        return next;
      });

      // Automatically harvest user's Blunders & Misses into personal Blunder Bank
      const userSide = shouldFlip ? 'b' : 'w';
      const newPuzzles: BlunderPuzzleItem[] = result.moves
        .filter((m) => m.side === userSide && (m.label === 'Blunder' || m.label === 'Miss'))
        .map((m) => ({
          id: `${Date.now()}_${m.ply}`,
          fenBefore: m.fenBefore,
          playedSan: m.san,
          bestMoveUci: m.bestMoveUci,
          bestMoveSan: m.bestMoveSan,
          bestFrom: m.bestFrom,
          bestTo: m.bestTo,
          side: m.side,
          label: m.label,
          opening: result.opening,
        }));
      if (newPuzzles.length > 0) {
        setBlunderBank((prev) => {
          const merged = [...newPuzzles, ...prev].slice(0, 60);
          AsyncStorage.setItem(PUZZLES_KEY, JSON.stringify(merged)).catch(() => {});
          return merged;
        });
      }

      setRoute({ name: 'review', review: result, flipped: shouldFlip });
    } catch (err: any) {
      Alert.alert('خطأ في التحليل', err?.message || 'تأكد من صحة صيغة PGN');
    } finally {
      setAnalyzing(false);
    }
  };

  useEffect(() => {
    OexChessEngine.consumeInitialSharedPgn().then((pgn) => {
      if (pgn) handleAnalyzePgn(pgn);
    });
    const unsub = OexChessEngine.addSharedPgnListener((pgn) => {
      handleAnalyzePgn(pgn);
    });
    return unsub;
  }, []);

  const handleDeleteSaved = (id: string) => {
    persistSaved(savedReviews.filter((item) => item.id !== id));
  };

  const handleMarkPuzzleSolved = (id: string) => {
    persistBlunderBank(blunderBank.filter((p) => p.id !== id));
  };

  const pct = Math.min(100, Math.round((progress.done / progress.total) * 100));

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: '#1F1E1C' }}>
      <SafeAreaProvider>
        <StatusBar style="light" backgroundColor="#262421" />

        {route.name === 'home' && (
          <Animated.View
            key="screen-home"
            entering={FadeIn.duration(200)}
            exiting={FadeOut.duration(150)}
            style={{ flex: 1 }}
          >
            <HomeScreen
              savedReviews={savedReviews}
              blunderCount={blunderBank.length}
              themeId={themeId}
              analysisDepth={analysisDepth}
              soundEnabled={soundEnabled}
              onChangeTheme={(id) => saveSettings({ themeId: id })}
              onChangeDepth={(d) => saveSettings({ analysisDepth: d })}
              onToggleSound={(val) => saveSettings({ soundEnabled: val })}
              onAnalyzePgn={handleAnalyzePgn}
              onOpenSaved={(item) =>
                setRoute({ name: 'review', review: item.review, flipped: item.flipped })
              }
              onDeleteSaved={handleDeleteSaved}
              onOpenBlunderPuzzles={() =>
                setRoute({
                  name: 'puzzles',
                  puzzles: blunderBank,
                  title: 'بنك أخطائك الشخصية',
                  isBank: true,
                  returnTo: { name: 'home' },
                })
              }
              onOpenOpenings={() => setRoute({ name: 'openings' })}
              onStartPlayVsBot={(elo) =>
                setRoute({
                  name: 'play',
                  fen: START_FEN,
                  title: `العب ضد Stockfish (${elo})`,
                  elo,
                  flipped: false,
                  returnTo: { name: 'home' },
                })
              }
            />
          </Animated.View>
        )}

        {route.name === 'review' && (
          <Animated.View
            key="screen-review"
            entering={FadeIn.duration(200)}
            exiting={FadeOut.duration(150)}
            style={{ flex: 1 }}
          >
            <ReviewScreen
              review={route.review}
              defaultFlipped={route.flipped}
              themeId={themeId}
              onRetryMistakes={(puzzles) =>
                setRoute({
                  name: 'puzzles',
                  puzzles,
                  title: 'أعد محاولة أخطائك',
                  isBank: false,
                  returnTo: route,
                })
              }
              onPlayFromHere={(fen, flipped) =>
                setRoute({
                  name: 'play',
                  fen,
                  title: 'كمّل من هالوضعية ضد Stockfish',
                  elo: 1400,
                  flipped,
                  returnTo: route,
                })
              }
              onBack={() => setRoute({ name: 'home' })}
            />
          </Animated.View>
        )}

        {route.name === 'openings' && (
          <Animated.View
            key="screen-openings"
            entering={FadeIn.duration(200)}
            exiting={FadeOut.duration(150)}
            style={{ flex: 1 }}
          >
            <OpeningsScreen
              themeId={themeId}
              onPlayFromFen={(fen, title, flipped) =>
                setRoute({
                  name: 'play',
                  fen,
                  title,
                  elo: 1400,
                  flipped,
                  returnTo: { name: 'openings' },
                })
              }
              onBack={() => setRoute({ name: 'home' })}
            />
          </Animated.View>
        )}

        {route.name === 'play' && (
          <Animated.View
            key="screen-play"
            entering={FadeIn.duration(200)}
            exiting={FadeOut.duration(150)}
            style={{ flex: 1 }}
          >
            <PlayVsEngineScreen
              initialFen={route.fen}
              title={route.title}
              initialElo={route.elo}
              userPlaysBlack={route.flipped}
              themeId={themeId}
              onBack={() => setRoute(route.returnTo || { name: 'home' })}
            />
          </Animated.View>
        )}

        {route.name === 'puzzles' && (
          <Animated.View
            key="screen-puzzles"
            entering={FadeIn.duration(200)}
            exiting={FadeOut.duration(150)}
            style={{ flex: 1 }}
          >
            <BlunderPuzzlesScreen
              puzzles={route.puzzles}
              title={route.title}
              themeId={themeId}
              onMarkSolved={route.isBank ? handleMarkPuzzleSolved : undefined}
              onBack={() => setRoute(route.returnTo || { name: 'home' })}
            />
          </Animated.View>
        )}

        {analyzing && (
          <Animated.View
            entering={FadeIn.duration(180)}
            exiting={FadeOut.duration(160)}
            style={styles.loadingOverlay}
          >
            <View style={styles.loadingCard}>
              <ActivityIndicator size="large" color="#81B64C" />
              <Text style={styles.loadingTitle}>جاري تحليل المباراة...</Text>
              <Text style={styles.loadingSub}>
                {progress.done} / {progress.total} نقلة ({pct}%) • Depth {analysisDepth}
              </Text>
              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${pct}%` }]} />
              </View>
            </View>
          </Animated.View>
        )}
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(18, 17, 15, 0.86)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  loadingCard: {
    width: '100%',
    maxWidth: 330,
    backgroundColor: '#262421',
    borderRadius: 14,
    padding: 22,
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: '#3D3B37',
  },
  loadingTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '800', marginTop: 4 },
  loadingSub: { color: '#B5B3AE', fontSize: 13, fontWeight: '600' },
  progressTrack: {
    width: '100%',
    height: 8,
    backgroundColor: '#1E1D1A',
    borderRadius: 4,
    overflow: 'hidden',
    marginTop: 4,
  },
  progressFill: { height: '100%', backgroundColor: '#81B64C' },
});
