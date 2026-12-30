import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { useAppSettings } from '../context/AppSettingsContext';
import { askForNotifications, notificationsAllowed } from '../utils/notificationService';

// The Reading Reminder switch in Settings: [on, change]. It's on only while Android also
// lets FeedWell show notifications, and switching it on asks for them. App.js schedules
// the reminder. `onBlocked` runs when only Android's settings can allow them.
export function useReadingReminder(onBlocked) {
  const { readingReminder, updateReadingReminder } = useAppSettings();
  const [allowed, setAllowed] = useState(true);

  // Again whenever the app comes back to the front, for example from Android's settings
  useEffect(() => {
    const look = () => notificationsAllowed().then(setAllowed);
    look();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') look();
    });
    return () => subscription.remove();
  }, []);

  const change = async (on) => {
    updateReadingReminder(on);
    if (!on) return;
    const answer = await askForNotifications();
    setAllowed(answer === 'allowed');
    if (answer === 'blocked') onBlocked();
  };

  return [readingReminder && allowed, change];
}
