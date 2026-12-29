import { NativeModules, processColor } from 'react-native';

// What Android itself draws for FeedWell (AppWindowModule.kt): its splash, and
// the window behind the app. The web has neither.
const { AppWindow } = NativeModules;

// 'light', 'dark' or 'system': which of the two the next start's splash shows
export const setSplashMode = (mode) => AppWindow?.setNightMode(mode);

// Whether the start's symbol still stands on the window behind the app
// (drawable/launch_screen)
let symbolBehind = !!AppWindow;
export const isSymbolBehind = () => symbolBehind;

// The plain page color behind the app, in place of the start's symbol
export const setWindowBackground = (color) => {
  symbolBehind = false;
  AppWindow?.setBackground(processColor(color));
};

// The first screen is there with its content (Android's own start timing)
export const reportFullyDrawn = () => AppWindow?.reportFullyDrawn();
