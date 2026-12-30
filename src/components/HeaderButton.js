import React from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';
import { FONT } from '../theme/type';
import { inTwoLines } from '../utils/twoLines';

const THAI = /[\u0E00-\u0E7F]/;

// A button of a top bar: an icon with its name under it. Buttons share the room by
// the length of their names, so a row of them fits every screen and language.
//
// No minWidth here, or on anything else that may shrink in a row. When all of them
// reach their minimum and still don't fit, the layout engine divides by what
// rounding left over, and the first one becomes millions of dp wide: that's how the
// Feeds page lost all its buttons on phones 360 dp wide. The icon's box gives a
// button its width instead, and it may stick out of the button when room is short.
//
// Android shrinks a name that doesn't fit down to 4 dp (it ignores minimumFontScale),
// so a name with more letters than a button's share of the screen gets two lines.
//
// `fill` lets the buttons of a row grow into the room that's left.
export default function HeaderButton({ ref, icon, label, color, labelColor, loading, fill, style, ...touch }) {
  const { theme } = useTheme();
  const { colors } = theme;
  const { width, fontScale } = useWindowDimensions();
  const long = label.length * fontScale > Math.min(width / 35, 12);
  const name = long ? inTwoLines(label) : label;
  // Grey when it can't be used, but not while it's busy
  const off = touch.disabled && !loading;
  const iconColor = off ? colors.disabled : color ?? colors.text;

  return (
    <TouchableOpacity
      ref={ref}
      style={[styles.button, fill && styles.fill, style]}
      accessibilityRole="button"
      accessibilityLabel={label}
      {...touch}
    >
      <View style={styles.icon} pointerEvents="none">
        {loading
          ? <ActivityIndicator size="small" color={iconColor} />
          : <Ionicons name={icon} size={20} color={iconColor} />}
      </View>
      <Text
        style={[styles.label, { color: off ? colors.disabled : labelColor ?? colors.textSecondaryOnWash }]}
        numberOfLines={name !== label || THAI.test(label) ? 2 : 1}
        adjustsFontSizeToFit
      >
        {name}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  button: {
    flexShrink: 1,
    maxWidth: 72,
    minHeight: 44,
    alignItems: 'center',
    paddingHorizontal: 4,
    paddingVertical: 4,
  },
  fill: {
    flexGrow: 1,
    maxWidth: 64,
    paddingHorizontal: 2,
  },
  icon: {
    width: 36,
    alignItems: 'center',
  },
  label: {
    fontFamily: FONT.medium,
    fontSize: 10,
    marginTop: 2,
    textAlign: 'center',
  },
});
