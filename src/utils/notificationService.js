import * as Notifications from 'expo-notifications';
import { AppState, Linking, Platform, TurboModuleRegistry } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { tStatic } from '../i18n';
import { SUPPORTED_LANGUAGES } from '../i18n/appLanguages';
import { APP_LANGUAGE_KEY, detectDeviceLanguage } from '../context/LanguageContext';

// 24 hours in seconds — remind user at the same time tomorrow
const REMINDER_DELAY_SECONDS = 24 * 3600;

// One identifier for the reminder: the app schedules it on start and again
// each time it comes to the front, often twice within a moment, and with a
// new identifier each time two reminders were left waiting and both arrived.
// Scheduling under the same identifier replaces the one before.
const REMINDER_ID = 'feedwell-reading-reminder';

// Resolve the app language outside React (notifications run without context).
async function resolveAppLanguage() {
  try {
    const saved = await AsyncStorage.getItem(APP_LANGUAGE_KEY);
    if (saved && SUPPORTED_LANGUAGES.includes(saved)) return saved;
  } catch (e) { /* ignore */ }
  return detectDeviceLanguage();
}

// Configure how notifications appear when app is in foreground
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

/** Whether Android lets FeedWell show notifications. Only looks, never asks. */
export async function notificationsAllowed() {
  try {
    return (await Notifications.getPermissionsAsync()).status === 'granted';
  } catch (error) {
    console.error('Error reading the notification permission:', error);
    return false;
  }
}

// One question at a time: whoever asks while it's open gets the same answer
let question = null;
function askAndroid() {
  question ??= Notifications.requestPermissionsAsync().finally(() => { question = null; });
  return question;
}

// Android remembers a first refusal, and says so here. Expo reports "denied" whether
// somebody refused or was never asked, with canAskAgain still true after one refusal.
async function refusedOnce() {
  const permissions = TurboModuleRegistry.get('PermissionsAndroid');
  return !!(await permissions?.shouldShowRequestPermissionRationale('android.permission.POST_NOTIFICATIONS'));
}

// FeedWell asks by itself (Android 13 and newer) only when nobody has been asked yet, and
// at most once per run. A no is an answer. Asking again after one locked people out: the
// question is a window of its own, so closing it brings the app back to the front, and
// every return to the front asked again.
let looked = false;
async function askIfNeverAsked() {
  if (looked || AppState.currentState !== 'active') return;
  looked = true;
  const { status, canAskAgain } = await Notifications.getPermissionsAsync();
  if (status !== 'granted' && canAskAgain && !(await refusedOnce())) await askAndroid();
}

/**
 * Asks because somebody switched the reminder on. 'blocked' means Android showed no
 * question (after two refusals, or before Android 13), so only its settings can help.
 */
export async function askForNotifications() {
  try {
    const before = await Notifications.getPermissionsAsync();
    if (before.status === 'granted') return 'allowed';
    const after = await askAndroid();
    if (after.status === 'granted') return 'allowed';
    return before.canAskAgain || after.canAskAgain ? 'refused' : 'blocked';
  } catch (error) {
    console.error('Error asking for notifications:', error);
    return 'blocked';
  }
}

/** Android's page with FeedWell's notifications, or its page about the app */
export async function openNotificationSettings() {
  try {
    await Linking.sendIntent('android.settings.APP_NOTIFICATION_SETTINGS', [
      { key: 'android.provider.extra.APP_PACKAGE', value: 'com.feedwell.app' },
    ]);
  } catch (error) {
    Linking.openSettings();
  }
}

/**
 * Schedule a reminder notification 24h from now, if notifications are allowed.
 * Cancels any previously scheduled reminder first. `ask` is for the start of the app only.
 */
export async function scheduleReminderNotification({ ask = false } = {}) {
  try {
    if (ask) await askIfNeverAsked();
    if (!(await notificationsAllowed())) return;

    // Cancel previous reminder
    await cancelReminderNotification();

    const lang = await resolveAppLanguage();

    // Schedule new reminder
    await Notifications.scheduleNotificationAsync({
      identifier: REMINDER_ID,
      content: {
        title: tStatic('notif.title', lang),
        body: tStatic('notif.body', lang),
        sound: true,
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: REMINDER_DELAY_SECONDS,
        repeats: false,
      },
    });
  } catch (error) {
    console.error('Error scheduling reminder notification:', error);
  }
}

/**
 * Cancel any previously scheduled reminder notification
 */
export async function cancelReminderNotification() {
  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
  } catch (error) {
    console.error('Error cancelling reminder notification:', error);
  }
}

/**
 * Set up the notification channel for Android
 */
export async function setupNotificationChannel() {
  if (Platform.OS === 'android') {
    const lang = await resolveAppLanguage();
    await Notifications.setNotificationChannelAsync('reading-reminder', {
      name: tStatic('notif.channelName', lang),
      importance: Notifications.AndroidImportance.DEFAULT,
      vibrationPattern: [0, 250, 250, 250],
      sound: true,
    });
  }
}
