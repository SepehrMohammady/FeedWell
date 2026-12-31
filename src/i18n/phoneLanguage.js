import { I18nManager, NativeModules, Platform } from 'react-native';

// Android names some languages by the codes Java kept from before ISO changed
// them: a Hebrew phone says "iw", an Indonesian one "in". Filipino is "fil"
// there and "tl" here, and Norwegian comes as Bokmål or Nynorsk.
const OTHER_CODES = { iw: 'he', in: 'id', ji: 'yi', jw: 'jv', fil: 'tl', nb: 'no', nn: 'no' };

/**
 * The phone's language, "pt" for pt_BR, whether FeedWell speaks it or not.
 * English when it can't be read. It has to be asked for: in the new
 * architecture a native module's values are no properties of it any more, and
 * reading them there made FeedWell English on every phone.
 */
export function phoneLanguage() {
  let locale;
  try {
    if (Platform.OS === 'ios') {
      const settings = NativeModules.SettingsManager?.settings;
      locale = settings?.AppleLocale || settings?.AppleLanguages?.[0];
    } else {
      locale = I18nManager.getConstants().localeIdentifier;
    }
  } catch (e) {
    // English
  }
  const code = String(locale || 'en').split(/[-_]/)[0].toLowerCase();
  return OTHER_CODES[code] || code;
}
