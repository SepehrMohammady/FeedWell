import React from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// A screen's outer view, clear of the status bar and of cutouts at the sides from
// its first frame. The library's own SafeAreaView gets its padding a frame late:
// the screen draws under the status bar and then jumps down (as in RiseWell).
// The tab bar and the sheets take care of the bottom.
export default function SafeScreen({ style, children }) {
  const { top, left, right } = useSafeAreaInsets();
  return <View style={[style, { paddingTop: top, paddingLeft: left, paddingRight: right }]}>{children}</View>;
}
