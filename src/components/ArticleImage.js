import React, { useState } from 'react';
import { Image, View, StyleSheet } from 'react-native';
import { useTheme } from '../context/ThemeContext';
import { LogoSymbol } from './Logo';

export default function ArticleImage({ uri, style, resizeMode = 'cover', showPlaceholder = true }) {
  const [loadError, setLoadError] = useState(false);
  const [loading, setLoading] = useState(true);
  const { theme } = useTheme();

  // Upgrade http:// to https:// when possible (Android blocks cleartext by default)
  const safeUri = uri && uri.startsWith('http://') ? uri.replace('http://', 'https://') : uri;

  if (!safeUri || loadError) {
    if (!showPlaceholder) return null;
    
    // FeedWell's symbol as the default image. The well behind it is Surface 2,
    // as for every empty image.
    const placeholderBg = theme.colors.surface2;
    
    return (
      <View style={[styles.placeholder, style, { backgroundColor: placeholderBg }]}>
        <LogoSymbol style={styles.defaultLogo} />
      </View>
    );
  }

  return (
    <Image
      source={{ uri: safeUri }}
      style={style}
      resizeMode={resizeMode}
      // Downsample to view size on Android (Fresco) instead of decoding the
      // full-resolution bitmap — reduces memory per Play Console guidance.
      resizeMethod="resize"
      onError={() => {
        setLoadError(true);
        setLoading(false);
      }}
      onLoad={() => setLoading(false)}
    />
  );
}

const styles = StyleSheet.create({
  placeholder: {
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 8,
  },
  defaultLogo: {
    width: '44%',
    height: '44%',
    opacity: 0.4,
  },
});
