import React, { useEffect } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Animated, { useSharedValue, useAnimatedStyle, withTiming, Easing } from 'react-native-reanimated';

interface EvalBarProps {
  evalWhiteCp: number;
  evalWhiteMate: number | null;
  height: number;
  flipped?: boolean;
}

export const EvalBar: React.FC<EvalBarProps> = ({ evalWhiteCp, evalWhiteMate, height, flipped = false }) => {
  const whiteFraction = useSharedValue(0.5);

  useEffect(() => {
    let frac = 0.5;
    if (evalWhiteMate !== null && evalWhiteMate !== undefined) {
      frac = evalWhiteMate >= 0 ? 1.0 : 0.0;
    } else {
      const clamped = Math.max(-1000, Math.min(1000, evalWhiteCp));
      frac = 1.0 / (1.0 + Math.exp(-0.004 * clamped));
    }
    whiteFraction.value = withTiming(frac, {
      duration: 280,
      easing: Easing.out(Easing.cubic),
    });
  }, [evalWhiteCp, evalWhiteMate]);

  const whiteBarStyle = useAnimatedStyle(() => ({
    height: `${Math.round(whiteFraction.value * 1000) / 10}%`,
  }));

  let label = '0.0';
  if (evalWhiteMate !== null && evalWhiteMate !== undefined) {
    label = evalWhiteMate === 0 ? 'M' : `M${Math.abs(evalWhiteMate)}`;
  } else {
    const pawns = Math.abs(evalWhiteCp / 100);
    label = pawns >= 10 ? pawns.toFixed(0) : pawns.toFixed(1);
  }

  const whiteWinning = evalWhiteMate !== null ? evalWhiteMate >= 0 : evalWhiteCp >= 0;

  return (
    <View style={[styles.container, { height, flexDirection: flipped ? 'column' : 'column-reverse' }]}>
      <Animated.View style={[styles.whiteFill, whiteBarStyle]} />
      <View style={[styles.labelWrap, whiteWinning ? (flipped ? styles.topPos : styles.botPos) : (flipped ? styles.botPos : styles.topPos)]}>
        <Text style={[styles.labelText, { color: whiteWinning ? '#262421' : '#F0F0F0' }]} numberOfLines={1}>
          {label}
        </Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: 24,
    backgroundColor: '#262421',
    borderRadius: 4,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#3D3B37',
    position: 'relative',
  },
  whiteFill: {
    width: '100%',
    backgroundColor: '#F2F2F2',
  },
  labelWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    paddingVertical: 3,
  },
  topPos: { top: 2 },
  botPos: { bottom: 2 },
  labelText: {
    fontSize: 9,
    fontWeight: '800',
  },
});
