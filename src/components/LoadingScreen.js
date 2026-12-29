import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Animated, Easing, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useTheme } from '../context/ThemeContext';
import { useTranslation } from '../context/LanguageContext';
import { isSymbolBehind } from '../utils/appWindow';
import { openGate } from '../utils/startOrder';
import { FONT } from '../theme/type';
import { APP_NAME, LogoName, LogoSymbol, LogoTagline, START_NAME, START_SYMBOL } from './Logo';

// One clock for the whole screen, in milliseconds. Android runs it by itself,
// however busy JavaScript is with the stored articles, so nothing here waits for
// JavaScript: no delay, no onLoad. An ordinary start has its first screen after 300
// (Home) to 580 (Feeds, with its pictures), so the page comes just after that, or it
// would flash; the spinner and its words fade in from there to the end.
const PAGE_AT = 600;
const END = 800;

const newClock = () => {
  const clock = new Animated.Value(0);
  return {
    clock,
    page: clock.interpolate({ inputRange: [0, PAGE_AT - 1, PAGE_AT, END], outputRange: [0, 0, 1, 1] }),
    words: clock.interpolate({ inputRange: [0, PAGE_AT, END], outputRange: [0, 0, 1] }),
  };
};

// Under this height (landscape, split screen) the whole block is centered
// instead of the symbol
const SHORT_WINDOW = 560;

// The start while FeedWell reads its data: the symbol exactly where the phone's
// splash had it, in the middle of the whole window, with the rest of the logo,
// a spinner and "Loading..." under it, on the plain page color
// (design-handoff/splash-and-home-logo.md). App.js takes it away once the first
// screen has drawn under it. `ready`: the colors and the language are known.
export default function LoadingScreen({ ready }) {
  const { theme } = useTheme();
  const { t } = useTranslation();
  const { height } = useWindowDimensions();
  const [{ clock, page, words }] = useState(newClock);
  // At a start the window behind shows the symbol, so the page can take its time:
  // it comes in one frame, with its pictures loaded, and a quick start does
  // without it. After a restore nothing is behind it, and it's there at once.
  const [symbolBehind] = useState(isSymbolBehind);
  const short = height < SHORT_WINDOW;
  const { colors } = theme;

  useEffect(() => {
    if (!ready) return undefined;
    const animation = Animated.timing(clock, { toValue: END, duration: END, easing: Easing.linear, useNativeDriver: true });
    animation.start();
    // A frame later, because Android gets this screen when JavaScript's turn ends
    requestAnimationFrame(openGate);
    return () => animation.stop();
  }, [ready, clock]);

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, { opacity: symbolBehind ? page : ready ? 1 : 0 }]}
      accessible
      accessibilityLabel={`${APP_NAME}, ${t('common.loading').replace(/[.…]+$/, '')}`}
    >
      <View style={[styles.window, short && styles.shortWindow, { backgroundColor: colors.background }]}>
        <View style={!short && styles.middle}>
          <LogoSymbol size={START_SYMBOL} />
        </View>
        <View style={short ? styles.shortUnder : styles.under}>
          <LogoName height={START_NAME} />
          <LogoTagline color={colors.textSecondary} />
          <Animated.View style={[styles.late, { opacity: words }]}>
            <ActivityIndicator size={34} color={colors.primary} />
            <Text style={[styles.words, { color: colors.textSecondary }]} numberOfLines={1}>
              {t('common.loading')}
            </Text>
          </Animated.View>
        </View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  window: {
    flex: 1,
  },
  shortWindow: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  middle: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  under: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: '50%',
    marginTop: 77,
    alignItems: 'center',
  },
  shortUnder: {
    alignItems: 'center',
    marginTop: 22,
  },
  late: {
    alignItems: 'center',
    marginTop: 26,
  },
  words: {
    fontFamily: FONT.regular,
    fontSize: 14,
    marginTop: 12,
  },
});
