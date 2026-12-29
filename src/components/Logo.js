import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../context/ThemeContext';
import { useTranslation } from '../context/LanguageContext';
import { useUi } from '../theme/ui';
import { FONT } from '../theme/type';

// FeedWell's logo, in the sizes every ProjectWell app shares
// (design-handoff/splash-and-home-logo.md): the symbol and the name, tinted in
// the text color. The tagline stays in English, as part of the logo.
export const APP_NAME = 'FeedWell';
const TAGLINE = 'Ad-free RSS feed reader';

// The start, loading and an empty Home; Android's splash and
// drawable/launch_screen draw the symbol at this size too
export const START_SYMBOL = 109.5;
export const START_NAME = 45;
const TITLE_SYMBOL = 43;
const TITLE_NAME = 34;

const NAME_RATIO = 84 / 45;

/** The symbol, `size` dp wide and tall. It never mirrors. */
export function LogoSymbol({ size, style }) {
  const { theme } = useTheme();
  return (
    <Image
      source={require('../../assets/logo/symbol.png')}
      style={[{ width: size, height: size, tintColor: theme.colors.text }, style]}
      resizeMode="contain"
    />
  );
}

/** The name, `height` dp tall. It never mirrors. */
export function LogoName({ height, style }) {
  const { theme } = useTheme();
  return (
    <Image
      source={require('../../assets/logo/name.png')}
      style={[{ width: height * NAME_RATIO, height, tintColor: theme.colors.text }, style]}
      resizeMode="contain"
    />
  );
}

/** The tagline under the name; `color` depends on what is behind it */
export function LogoTagline({ color }) {
  return (
    <Text style={[styles.tagline, { color }]} numberOfLines={1}>
      {TAGLINE}
    </Text>
  );
}

/** Home's title: the symbol, then the name over a small line. One heading for screen readers. */
export function LogoTitle({ line, style }) {
  const { isRTL } = useTranslation();
  const ui = useUi();
  return (
    <View
      style={[styles.title, isRTL && styles.titleRtl, style]}
      accessible
      accessibilityRole="header"
      accessibilityLabel={`${APP_NAME}, ${line}`}
    >
      <LogoSymbol size={TITLE_SYMBOL} />
      <View style={styles.titleText}>
        <LogoName height={TITLE_NAME} style={isRTL ? styles.toRight : styles.toLeft} />
        <Text style={[ui.secondaryOnWash, styles.line]} numberOfLines={1}>
          {line}
        </Text>
      </View>
    </View>
  );
}

/** The whole logo: the symbol, the name and the tagline, on the wash */
export function BigLogo() {
  const { theme } = useTheme();
  return (
    <View
      style={styles.big}
      accessible
      accessibilityRole="header"
      accessibilityLabel={`${APP_NAME}, ${TAGLINE}`}
    >
      <LogoSymbol size={START_SYMBOL} />
      <LogoName height={START_NAME} style={styles.bigName} />
      <LogoTagline color={theme.colors.textSecondaryOnWash} />
    </View>
  );
}

const styles = StyleSheet.create({
  title: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    minHeight: 56,
  },
  titleRtl: {
    flexDirection: 'row-reverse',
  },
  titleText: {
    flex: 1,
  },
  toLeft: {
    alignSelf: 'flex-start',
  },
  toRight: {
    alignSelf: 'flex-end',
  },
  line: {
    fontSize: 13,
    marginTop: 6,
  },
  big: {
    alignItems: 'center',
  },
  // As far under the symbol as while loading
  bigName: {
    marginTop: 22,
  },
  tagline: {
    fontFamily: FONT.regular,
    fontSize: 13.5,
    marginTop: 8,
  },
});
