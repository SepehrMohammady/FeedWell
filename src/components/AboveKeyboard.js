import React, { useEffect, useState } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform } from 'react-native';

// Keeps its content above the keyboard. On Android, React Native's own view takes
// the closing keyboard for one more change of its height and leaves a gap at the
// bottom, so there it does nothing while the keyboard is closed.
export default function AboveKeyboard({ style, children }) {
  const [open, setOpen] = useState(() => Keyboard.isVisible());

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setOpen(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setOpen(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  const behavior = Platform.OS === 'ios' ? 'padding' : open ? 'height' : undefined;
  return (
    <KeyboardAvoidingView style={style} behavior={behavior}>
      {children}
    </KeyboardAvoidingView>
  );
}
