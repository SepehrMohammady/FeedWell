import AsyncStorage from '@react-native-async-storage/async-storage';
import { READING_BOOKMARK_PREFIX } from '../config/backupKeys';

// How far each article was read (the reader saves them), newest first: Home's
// Continue Reading. The last reading is kept, so Home can show its list in its
// first frame, and an unchanged one stays the same array.
let known = [];
let knownText = '[]';

export const knownBookmarks = () => known;

export async function readBookmarks() {
  const keys = (await AsyncStorage.getAllKeys()).filter((key) => key.startsWith(READING_BOOKMARK_PREFIX));
  const pairs = keys.length > 0 ? await AsyncStorage.multiGet(keys) : [];
  const list = [];
  pairs.forEach(([key, value]) => {
    try {
      const data = JSON.parse(value);
      if (data && typeof data.scrollPercent === 'number') {
        list.push({ id: key.slice(READING_BOOKMARK_PREFIX.length), scrollPercent: data.scrollPercent, timestamp: data.timestamp || 0 });
      }
    } catch (e) { /* skip a damaged bookmark */ }
  });
  list.sort((a, b) => b.timestamp - a.timestamp);
  const text = JSON.stringify(list);
  if (text !== knownText) {
    known = list;
    knownText = text;
  }
  return known;
}
