import React, { useState, useEffect, useCallback, useRef, useMemo, useContext, createContext } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Platform,
  BackHandler,
  Linking,
  Modal,
  FlatList,
  TextInput,
  ActivityIndicator,
  NativeModules,
  AppState,
  Animated,
  Keyboard,
} from 'react-native';
import Slider from '@react-native-community/slider';
import { READING_FONTS, getReadingFont, readingFontStyle } from '../config/readingFonts';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from '@react-navigation/native';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import { APP_VERSION } from '../config/version';
import { useTheme, makeStyles, COLOR_THEMES } from '../context/ThemeContext';
import { useUi, ListCard, SectionTitle, Segmented, ThemedSwitch } from '../theme/ui';
import { FONT, TYPE, RADIUS } from '../theme/type';
import { useAppSettings } from '../context/AppSettingsContext';
import { useTranslation } from '../context/LanguageContext';
import { APP_LANGUAGES, getAppLanguage } from '../i18n/appLanguages';
import { tStatic } from '../i18n';
import { formatLocalizedDate } from '../utils/formatDate';
import { saleOn, saleTag, useToday } from '../services/sales';
import { onOpenSettingsAt } from '../utils/settingsNavigation';
import { searchEntries } from '../utils/settingsSearch';
import { WIDGET_SLIDE_SECONDS, DEFAULT_WIDGET_SLIDE_SECONDS, setWidgetSlideSeconds, setWidgetTallLayout } from '../utils/widgetService';
import { SWIPE_ACTIONS, SWIPE_ACTION_INFO } from '../config/swipeActions';
import { countedKey } from '../utils/plural';
import { useFeed } from '../context/FeedContext';
import { DragSheet, SheetDragArea } from '../components/DragSheet';
import { useAmbientSound } from '../context/AmbientSoundContext';
import { useTour, useTourTarget } from '../context/TourContext';
import CustomAlert from '../components/CustomAlert';
import { useAppReload } from '../context/AppReloadContext';
import {
  BACKUP_MIME,
  BackupError,
  applyRestore,
  applyWidgetSettings,
  autoBackupAvailable,
  changeBackupFolder,
  clearAllData,
  createBackup,
  currentCounts,
  downloadOnWeb,
  downloadOpmlOnWeb,
  folderNameOf,
  getAutoBackupState,
  listAutomaticBackups,
  readAutomaticBackup,
  readBackup,
  readPickedFile,
  resetSettings,
  runAutomaticBackup,
  textOf,
  turnOffAutomaticBackup,
  turnOnAutomaticBackup,
  writeOpmlShareCopy,
  writeShareCopy,
} from '../services/BackupService';
import { OPML_MIME, feedsInOpml, looksLikeOpml, opmlFileName, opmlOf } from '../utils/opml';
import {
  AVAILABLE_LANGUAGES,
  getPopularLanguages,
  getDisplayName,
  loadTargetLanguage,
  saveTargetLanguage,
  loadTranslationMode,
  saveTranslationMode,
  TRANSLATION_MODES,
  getLanguageModelsStatus,
  downloadModel,
  deleteModel,
} from '../utils/translationService';

// "More from SeMo Lab" — the other apps, alphabetical. Names are brands and stay
// untranslated; descriptions are localized.
const SEMO_LAB_DEVELOPER_ID = '6449174405168948991';
const SEMO_LAB_APPS = [
  { name: 'LedgerWell', packageName: 'com.ledgerwell.app', descKey: 'settings.appLedgerWellDesc' },
  { name: 'ThinkWell', packageName: 'com.thinkwell.app', descKey: 'settings.appThinkWellDesc' },
  { name: 'TuneWell', packageName: 'com.tunewell.app', descKey: 'settings.appTuneWellDesc' },
  { name: 'WeatherWell', packageName: 'com.weatherwell.app', descKey: 'settings.appWeatherWellDesc' },
];

// The pages Settings opens from its list: each one's title and icon
const PAGE_TITLE_KEYS = {
  appearance: 'settings.appearance',
  feeds: 'tab.feeds',
  reading: 'settings.sectionReading',
  translation: 'settings.sectionTranslation',
  widget: 'settings.sectionWidget',
  data: 'settings.sectionData',
  about: 'settings.sectionAbout',
};
const PAGE_ICONS = {
  appearance: 'color-palette-outline',
  feeds: 'newspaper-outline',
  reading: 'book-outline',
  translation: 'language-outline',
  widget: 'apps-outline',
  data: 'save-outline',
  about: 'information-circle-outline',
  tour: 'compass-outline',
  whatsNew: 'sparkles-outline',
};

// What the search above the list finds, in the order the pages show it: a
// page, a row on a page (`id`, the Findable it opens the page at), or a row of
// the list that does something (`action`). A row is found by its title, the
// words under it (`words`), the title above its card (`section`) and its
// page's title. `only` names what the row needs on this device. `when` names
// what has to be on for the row to show; until then the search opens the page
// at the row `under`, and says so under the result.
const SEARCH_ROWS = [
  { page: 'appearance' },
  { page: 'appearance', id: 'theme', title: 'settings.theme', words: ['settings.modeSystem', 'settings.modeLight', 'settings.modeDark'] },
  { page: 'appearance', id: 'mainColor', title: 'settings.mainColor', words: ['settings.mainColorHint'] },
  { page: 'appearance', id: 'accentColor', title: 'settings.accentColor', words: ['settings.accentColorHint'] },
  { page: 'appearance', id: 'amoledBlack', title: 'settings.amoledBlack', words: ['settings.amoledBlackDesc'], when: 'darkPossible', under: 'theme' },
  { page: 'appearance', id: 'appLanguage', title: 'language.appTitle' },
  { page: 'feeds' },
  { page: 'feeds', id: 'autoRefresh', title: 'settings.autoRefresh', words: ['settings.autoRefreshDesc'] },
  { page: 'feeds', id: 'showImages', title: 'settings.showImages', words: ['settings.showImagesDesc'] },
  { page: 'feeds', id: 'articleAge', title: 'settings.articleAgeFilter', words: ['settings.articleAgeFilterDesc'] },
  { page: 'feeds', id: 'readingPosition', title: 'settings.readingPositionInFeeds', words: ['settings.readingPositionInFeedsDesc'] },
  { page: 'feeds', id: 'dimRead', title: 'settings.dimReadArticles', words: ['settings.dimReadArticlesDesc'] },
  { page: 'feeds', id: 'swipeRight', title: 'settings.swipeRight', section: 'settings.sectionSwipeActions' },
  { page: 'feeds', id: 'swipeLeft', title: 'settings.swipeLeft', section: 'settings.sectionSwipeActions' },
  { page: 'reading' },
  { page: 'reading', id: 'readingFont', title: 'settings.readingFont' },
  { page: 'reading', id: 'openReader', title: 'settings.openReaderDirectly', words: ['settings.openReaderDirectlyDesc'] },
  { page: 'reading', id: 'bookmarks', title: 'settings.bookmarkIndicators', words: ['settings.bookmarkIndicatorsDesc'] },
  { page: 'reading', id: 'autoScroll', title: 'settings.autoScroll', words: ['settings.autoScrollDesc'] },
  { page: 'reading', id: 'autoScrollDelay', title: 'settings.autoScrollDelay', when: 'autoScroll', under: 'autoScroll' },
  { page: 'reading', id: 'autoScrollSpeed', title: 'settings.autoScrollSpeed', when: 'autoScroll', under: 'autoScroll' },
  { page: 'reading', id: 'keepAwake', title: 'settings.keepAwake', words: ['settings.keepAwakeDesc'], when: 'autoScroll', under: 'autoScroll' },
  { page: 'reading', id: 'rotation', title: 'settings.screenRotation', words: ['settings.screenRotationDesc'] },
  { page: 'reading', id: 'reduceMotion', title: 'settings.reduceMotion', words: ['settings.reduceMotionDesc'] },
  { page: 'reading', id: 'motionCues', title: 'settings.motionCues', words: ['settings.motionCuesHint', 'settings.motionCuesDots', 'settings.motionCuesHorizon'], when: 'reduceMotion', under: 'reduceMotion' },
  { page: 'reading', id: 'reminder', title: 'settings.readingReminder', words: ['settings.readingReminderOnDesc'] },
  { page: 'reading', id: 'speechSpeed', title: 'settings.speechSpeed', section: 'settings.sectionReadAloud' },
  { page: 'reading', id: 'autoPlay', title: 'settings.autoPlayStartup', words: ['settings.autoPlayOffDesc'], section: 'settings.sectionAmbientSounds' },
  { page: 'translation' },
  { page: 'translation', id: 'translationMode', title: 'settings.translationMode', words: ['settings.translationModeAutoTitle', 'settings.translationModeOnlineTitle', 'settings.translationModeOfflineTitle'] },
  { page: 'translation', id: 'defaultLanguage', title: 'settings.defaultLanguage', words: ['settings.defaultLanguageDesc'] },
  { page: 'translation', id: 'autoTranslate', title: 'settings.autoTranslate', words: ['settings.autoTranslateDesc'] },
  { page: 'translation', id: 'models', title: 'settings.downloadedModels', words: ['settings.downloadedModelsDesc'] },
  { page: 'widget', only: 'android' },
  { page: 'widget', only: 'android', id: 'addWidget', title: 'settings.addWidget', words: ['settings.addWidgetDesc'] },
  { page: 'widget', only: 'android', id: 'widgetArticles', title: 'settings.widgetArticles' },
  { page: 'widget', only: 'android', id: 'widgetFeed', title: 'settings.widgetFeed' },
  { page: 'widget', only: 'android', id: 'widgetSlideshow', title: 'settings.widgetSlideshow', words: ['settings.widgetSlideshowDesc'] },
  { page: 'widget', only: 'android', id: 'widgetTall', title: 'settings.widgetTall', words: ['settings.widgetTallHint', 'settings.widgetTallList', 'settings.widgetTallArticle'] },
  { page: 'widget', only: 'android', id: 'widgetTheme', title: 'settings.widgetTheme' },
  { page: 'widget', only: 'android', id: 'widgetImages', title: 'settings.widgetImages', words: ['settings.widgetImagesDesc'] },
  { page: 'widget', only: 'android', id: 'widgetOpacity', title: 'settings.widgetOpacity' },
  { page: 'data' },
  { page: 'data', id: 'backup', title: 'settings.backupData', words: ['settings.backupDataDesc'] },
  { page: 'data', id: 'restore', title: 'settings.restoreData', words: ['settings.restoreDataDesc'], names: ['OPML'] },
  { page: 'data', only: 'autoBackup', id: 'autoBackup', title: 'backup.autoBackup', words: ['backup.autoBackupDesc'] },
  { page: 'data', only: 'autoBackup', id: 'backupFolder', title: 'backup.folder', when: 'autoBackup', under: 'autoBackup' },
  { page: 'data', id: 'exportOpml', title: 'settings.exportOpml', words: ['settings.exportOpmlDesc'], names: ['OPML'] },
  { page: 'data', id: 'reset', title: 'settings.resetTitle', words: ['settings.resetSettingsDesc'] },
  { page: 'data', id: 'clearAll', title: 'settings.clearAllData', words: ['settings.clearAllDataDesc'] },
  { action: 'tour', title: 'settings.appTour', words: ['settings.appTourDesc'] },
  { action: 'whatsNew', title: 'settings.whatsNew', words: ['settings.whatsNewDesc'] },
  { page: 'about' },
  { page: 'about', id: 'version', title: 'settings.version' },
  { page: 'about', id: 'developer', title: 'settings.developer', names: ['SeMo Lab'] },
  { page: 'about', id: 'privacy', title: 'settings.privacy', words: ['settings.privacyDesc'] },
  { page: 'about', id: 'testers', title: 'settings.sectionTesters', words: ['settings.testersThankYou'] },
  { page: 'about', id: 'moreApps', title: 'settings.sectionMoreApps', words: ['settings.allApps'], names: SEMO_LAB_APPS.map((app) => app.name) },
];
const SEARCH_ROWS_BY_ID = Object.fromEntries(SEARCH_ROWS.filter((row) => row.id).map((row) => [row.id, row]));

// What a restore, Reset Settings or Clear All Data did, said by the screen
// that mounts after the providers reload (translation keys, so it's said in
// the language in use then)
let pendingNotice = null;

export default function SettingsScreen({ navigation }) {
  const { theme, isDarkMode, themeMode, setThemeMode, paletteIndex, setPalette, accentIndex, setAccent, amoledBlack, toggleAmoledBlack } = useTheme();
  const { showImages, autoRefresh, showBookmarkIndicators, skipArticleView, showReadingPositionInFeeds, allowRotation, speechRate, readerHeaderActions, reduceMotion, readingReminder, updateShowImages, updateAutoRefresh, updateShowBookmarkIndicators, updateSkipArticleView, updateShowReadingPositionInFeeds, updateAllowRotation, updateSpeechRate, updateReaderHeaderActions, updateReduceMotion, updateReadingReminder, maxArticleAge, updateMaxArticleAge, autoScrollEnabled, autoScrollDelay, autoScrollSpeed, updateAutoScrollEnabled, updateAutoScrollDelay, updateAutoScrollSpeed, keepAwakeEnabled, updateKeepAwakeEnabled, autoTranslate, updateAutoTranslate } = useAppSettings();
  const { feedRegionUserSet, updateFeedRegion, translationTargetUserSet, markTranslationTargetUserSet, readingFont, updateReadingFont, motionCuesStyle, updateMotionCuesStyle } = useAppSettings();
  const { widgetSource, widgetFeedUrl, updateWidgetSource, updateWidgetFeedUrl, dimReadArticles, updateDimReadArticles, swipeRightAction, swipeLeftAction, updateSwipeRightAction, updateSwipeLeftAction } = useAppSettings();
  const { feeds, addFeeds } = useFeed();
  const { autoPlay, setAutoPlay, currentSound } = useAmbientSound();
  const { t, language, setLanguage, isRTL, formatNumber } = useTranslation();
  const insets = useSafeAreaInsets();
  const ui = useUi();
  const styles = useStyles(isRTL);
  const tour = useTour();
  const reloadApp = useAppReload();
  // Settings opens on a list of categories; each opens a page of its own. A
  // search above the list shows the rows that match instead.
  const [page, setPage] = useState(null);
  const [query, setQuery] = useState('');
  const showList = () => {
    setPage(null);
    setQuery('');
  };
  // The tour points at the list's rows, so it brings the list back first
  const tourAppearanceRef = useTourTarget('settings.appearance', showList);
  const tourDataRef = useTourTarget('settings.data', showList);
  // A page can open at one of its rows: a search result's, or More from SeMo
  // Lab for a sale card's See our other apps (utils/settingsNavigation). The
  // row (Findable) measures its place once the page has laid it out, and the
  // page scrolls there; a search result's row also glows for a moment.
  const scrollRef = useRef(null);
  const pageContentRef = useRef(null);
  const [findRequest, setFindRequest] = useState(null); // { id, glow }
  useEffect(() => onOpenSettingsAt((request) => {
    setPage(request.page);
    setFindRequest({ id: request.anchor, glow: false });
  }), []);
  const findContext = useMemo(() => ({
    request: findRequest,
    contentRef: pageContentRef,
    arrive: (request, y) => {
      if (y != null) scrollRef.current?.scrollTo({ y: Math.max(0, y - 12), animated: !reduceMotion });
      setFindRequest((current) => (current === request ? null : current));
    },
  }), [findRequest, reduceMotion]);
  // Back on the list from a page, a request no row took is dropped, so a row
  // that shows up later doesn't pull its page to it. (Not on mounting: a sale
  // card's request can arrive then, with its page.)
  const previousPage = useRef(page);
  useEffect(() => {
    if (previousPage.current && !page) setFindRequest(null);
    previousPage.current = page;
  }, [page]);
  // A sibling's discount while its sale runs, from the first day to the last:
  // the tag beside its name in More from SeMo Lab
  const today = useToday();
  const siblingSaleTag = (name) => {
    const sale = saleOn(name.toLowerCase(), today);
    return sale ? saleTag(sale.percent, language) : null;
  };

  // Android's back button on a page returns to the list, and on the list it
  // clears a search first
  useFocusEffect(
    useCallback(() => {
      if (!page && !query) return undefined;
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        if (page) setPage(null);
        else setQuery('');
        return true;
      });
      return () => subscription.remove();
    }, [page, query])
  );
  const [showAppLangPicker, setShowAppLangPicker] = useState(false);

  // Translation settings state
  const [targetLangCode, setTargetLangCode] = useState('en');
  const [showLangPicker, setShowLangPicker] = useState(false);
  const [langSearchQuery, setLangSearchQuery] = useState('');
  const [downloadedModels, setDownloadedModels] = useState([]);
  const [loadingModels, setLoadingModels] = useState(false);
  const [showModelManager, setShowModelManager] = useState(false);
  const [translationMode, setTranslationMode] = useState(TRANSLATION_MODES.AUTO);
  const [showTranslationModePicker, setShowTranslationModePicker] = useState(false);
  const [allModels, setAllModels] = useState([]);
  const [modelSearchQuery, setModelSearchQuery] = useState('');
  const [downloadingModel, setDownloadingModel] = useState(null); // code of model being downloaded
  const [showArticleAgePicker, setShowArticleAgePicker] = useState(false);
  const [showAutoScrollDelayPicker, setShowAutoScrollDelayPicker] = useState(false);
  const [showFontPicker, setShowFontPicker] = useState(false);
  const [alertConfig, setAlertConfig] = useState({ visible: false, title: '', message: '', buttons: [] });
  // Data: busy while a file is made or read; the automatic backup's state;
  // Restore's sheet of automatic backups
  const [busy, setBusy] = useState(false);
  const [autoBackup, setAutoBackup] = useState({ enabled: false, folder: null, files: [] });
  const [showRestoreSheet, setShowRestoreSheet] = useState(false);
  const [automaticBackups, setAutomaticBackups] = useState([]);

  // Widget settings state
  const [widgetTheme, setWidgetTheme] = useState('app'); // 'app', 'light', 'dark'
  const [showWidgetThemePicker, setShowWidgetThemePicker] = useState(false);
  const [widgetOpacity, setWidgetOpacity] = useState(100); // 0-100%
  const [widgetShowImages, setWidgetShowImages] = useState(true);
  // The slideshow's seconds per article, and what a tall widget shows
  const [widgetSlideSeconds, setWidgetSlideSecondsState] = useState(DEFAULT_WIDGET_SLIDE_SECONDS);
  const [widgetTallLayout, setWidgetTallLayoutState] = useState('list'); // 'list' | 'article'
  const [showWidgetSourcePicker, setShowWidgetSourcePicker] = useState(false);
  const [showWidgetFeedPicker, setShowWidgetFeedPicker] = useState(false);
  const [showWidgetSpeedPicker, setShowWidgetSpeedPicker] = useState(false);
  // Which swipe's action is being picked: 'right', 'left' or null
  const [swipePicker, setSwipePicker] = useState(null);

  // Load target language and translation mode on mount
  useEffect(() => {
    loadTargetLanguage().then(code => setTargetLangCode(code));
    loadTranslationMode().then(mode => setTranslationMode(mode));
    // Load widget preferences
    AsyncStorage.getItem('widget_theme').then(v => { if (v) setWidgetTheme(v); });
    AsyncStorage.getItem('widget_opacity').then(v => { if (v) setWidgetOpacity(parseInt(v, 10)); });
    AsyncStorage.getItem('widget_show_images').then(v => { if (v !== null) setWidgetShowImages(v === 'true'); });
    AsyncStorage.getItem('widget_slide_seconds').then(v => {
      const seconds = v ? parseInt(v, 10) : NaN;
      if (WIDGET_SLIDE_SECONDS.includes(seconds)) setWidgetSlideSecondsState(seconds);
    });
    AsyncStorage.getItem('widget_tall_layout').then(v => { if (v === 'article' || v === 'list') setWidgetTallLayoutState(v); });
  }, []);

  const handleChangeDefaultLang = async (langCode) => {
    setTargetLangCode(langCode);
    await saveTargetLanguage(langCode);
    markTranslationTargetUserSet(); // user explicitly chose a translation target
    setShowLangPicker(false);
    setLangSearchQuery('');
  };

  const handleChangeAppLanguage = async (code) => {
    setShowAppLangPicker(false);
    if (code === language) return;
    await setLanguage(code);

    // Feed region follows the app language unless the user explicitly picked one.
    if (!feedRegionUserSet) {
      await updateFeedRegion(code === 'en' ? 'global' : code, false);
    }

    // Translation follows the app language unless the user picked its language.
    // No question about the offline model here: asking ML Kit whether a model
    // is on the phone already queues usage data for Google, so ML Kit runs only
    // when someone translates or opens Downloaded Models. A translation
    // downloads a missing model itself.
    if (!translationTargetUserSet && code !== 'en') {
      setTargetLangCode(code);
      await saveTargetLanguage(code);
    }
  };

  // Article age filter options: months above 0, days below (utils/articleAge)
  const articleAgeOptions = [
    { value: 0, label: t('settings.articleAgeNoLimit') },
    { value: -1, label: t('settings.articleAge1Day') },
    { value: -7, label: t('settings.articleAge1Week') },
    { value: 1, label: t('settings.articleAge1Month') },
    { value: 3, label: t('settings.articleAge3Months') },
    { value: 6, label: t('settings.articleAge6Months') },
    { value: 12, label: t('settings.articleAge1Year') },
    { value: 24, label: t('settings.articleAge2Years') },
  ];

  const getArticleAgeLabel = (value) => {
    const option = articleAgeOptions.find(o => o.value === value);
    return option ? option.label : t('settings.articleAgeMonths', { count: formatNumber(value) });
  };

  // Widget settings handlers
  const { WidgetBridge } = NativeModules;

  const handleWidgetThemeChange = async (theme) => {
    setWidgetTheme(theme);
    setShowWidgetThemePicker(false);
    await AsyncStorage.setItem('widget_theme', theme);
    if (Platform.OS === 'android' && WidgetBridge) {
      try { WidgetBridge.setWidgetTheme(theme); } catch (e) {}
    }
  };

  const handleAddWidget = async () => {
    if (Platform.OS === 'android' && WidgetBridge) {
      try {
        const result = await WidgetBridge.requestPinWidget();
        if (!result) {
          setAlertConfig({
            visible: true,
            title: t('settings.widgetAlertTitle'),
            message: t('settings.widgetUnsupportedMessage'),
            icon: 'information-circle',
            buttons: [{ text: t('common.ok'), style: 'cancel' }],
          });
        }
      } catch (e) {
        setAlertConfig({
          visible: true,
          title: t('settings.widgetAlertTitle'),
          message: t('settings.widgetAddFailedMessage'),
          icon: 'information-circle',
          buttons: [{ text: t('common.ok'), style: 'cancel' }],
        });
      }
    }
  };

  const widgetThemeLabel = widgetTheme === 'app' ? t('settings.widgetThemeApp') : widgetTheme === 'light' ? t('settings.widgetThemeLight') : t('settings.widgetThemeDark');

  const handleWidgetOpacityChange = async (value) => {
    const rounded = Math.round(value);
    setWidgetOpacity(rounded);
    await AsyncStorage.setItem('widget_opacity', String(rounded));
    if (Platform.OS === 'android' && WidgetBridge) {
      try { WidgetBridge.setWidgetOpacity(Math.round(rounded * 2.55)); } catch (e) {}
    }
  };

  const handleWidgetShowImagesChange = async (value) => {
    setWidgetShowImages(value);
    await AsyncStorage.setItem('widget_show_images', String(value));
    if (Platform.OS === 'android' && WidgetBridge?.setWidgetShowImages) {
      try { WidgetBridge.setWidgetShowImages(value); } catch (e) {}
    }
  };

  const handleWidgetSlideSecondsChange = async (seconds) => {
    setWidgetSlideSecondsState(seconds);
    setShowWidgetSpeedPicker(false);
    await AsyncStorage.setItem('widget_slide_seconds', String(seconds));
    setWidgetSlideSeconds(seconds);
  };

  const handleWidgetTallLayoutChange = async (layout) => {
    setWidgetTallLayoutState(layout);
    await AsyncStorage.setItem('widget_tall_layout', layout);
    setWidgetTallLayout(layout);
  };

  const widgetSourceLabel = widgetSource === 'unread' ? t('settings.widgetArticlesUnread')
    : widgetSource === 'saved' ? t('settings.widgetArticlesSaved') : t('settings.widgetArticlesAll');
  const widgetFeed = widgetFeedUrl ? feeds.find((feed) => feed.url === widgetFeedUrl) : null;
  const widgetFeedLabel = widgetFeed ? (widgetFeed.title || widgetFeed.url) : t('settings.widgetFeedAll');
  const slideSecondsLabel = (seconds) =>
    t(countedKey('settings.widgetSlideSeconds', seconds, language), { count: formatNumber(seconds) });
  const swipeActionTitle = (action) => t((SWIPE_ACTION_INFO[action] || SWIPE_ACTION_INFO.none).titleKey);

  const handleOpenModelManager = async () => {
    setShowModelManager(true);
    setModelSearchQuery('');
    setLoadingModels(true);
    try {
      const statuses = await getLanguageModelsStatus();
      setAllModels(statuses);
      setDownloadedModels(statuses.filter(s => s.downloaded));
    } catch (error) {
      console.error('Error loading model status:', error);
    } finally {
      setLoadingModels(false);
    }
  };

  const handleDownloadModel = async (lang) => {
    setDownloadingModel(lang.code);
    try {
      const success = await downloadModel(lang.mlKitName);
      if (success) {
        setAllModels(prev => prev.map(m => m.code === lang.code ? { ...m, downloaded: true } : m));
        setDownloadedModels(prev => [...prev, { ...lang, downloaded: true }]);
      } else {
        setAlertConfig({ visible: true, title: t('settings.downloadFailedTitle'), message: t('settings.downloadFailedMessage', { language: lang.displayName }), icon: 'alert-circle-outline', buttons: [{ text: t('common.ok') }] });
      }
    } catch (error) {
      setAlertConfig({ visible: true, title: t('settings.downloadFailedTitle'), message: error.message, icon: 'alert-circle-outline', buttons: [{ text: t('common.ok') }] });
    } finally {
      setDownloadingModel(null);
    }
  };

  const handleDeleteModel = async (lang) => {
    setAlertConfig({
      visible: true,
      title: t('settings.deleteModelTitle'),
      message: t('settings.deleteModelConfirm', { language: lang.displayName }),
      icon: 'trash-outline',
      buttons: [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.delete'),
          style: 'destructive',
          onPress: async () => {
            try {
              const success = await deleteModel(lang.mlKitName);
              if (success) {
                setAllModels(prev => prev.map(m => m.code === lang.code ? { ...m, downloaded: false } : m));
                setDownloadedModels(prev => prev.filter(m => m.code !== lang.code));
              }
            } catch (error) {
              setAlertConfig({ visible: true, title: t('common.error'), message: t('settings.deleteModelError'), icon: 'alert-circle-outline', buttons: [{ text: t('common.ok') }] });
            }
          }
        },
      ],
    });
  };

  const handleSelectTranslationMode = (mode) => {
    setTranslationMode(mode);
    saveTranslationMode(mode);
    setShowTranslationModePicker(false);
  };

  // Filtered languages for picker
  const pickerLanguages = (() => {
    if (!langSearchQuery.trim()) {
      const popular = getPopularLanguages();
      const popularCodes = new Set(popular.map(l => l.code));
      const rest = AVAILABLE_LANGUAGES.filter(l => !popularCodes.has(l.code));
      return [...popular, ...rest];
    }
    const q = langSearchQuery.toLowerCase();
    return AVAILABLE_LANGUAGES.filter(
      lang => lang.displayName.toLowerCase().includes(q) || lang.code.includes(q)
    );
  })();

  // ---- Data: backup, restore, the automatic backup, Reset Settings, Clear All Data

  const showError = (message) =>
    setAlertConfig({ visible: true, title: t('common.error'), message, icon: 'alert-circle-outline', buttons: [{ text: t('common.ok') }] });

  // Making or reading a file blocks for a moment: show that first
  const whileBusy = async (work) => {
    setBusy(true);
    await new Promise((resolve) => setTimeout(resolve, 60));
    try {
      return await work();
    } finally {
      setBusy(false);
    }
  };

  const refreshAutoBackup = useCallback(async () => {
    if (autoBackupAvailable) setAutoBackup(await getAutoBackupState());
  }, []);
  // The automatic backup can change behind this screen (it runs as FeedWell goes
  // to the background, and its folder can go away), so read it again whenever
  // Settings comes into view, FeedWell comes back, or the Data page opens
  useFocusEffect(
    useCallback(() => {
      refreshAutoBackup();
      const subscription = AppState.addEventListener('change', (state) => {
        if (state === 'active') refreshAutoBackup();
      });
      return () => subscription.remove();
    }, [refreshAutoBackup])
  );
  useEffect(() => {
    if (page === 'data') refreshAutoBackup();
  }, [page, refreshAutoBackup]);

  // With the time: the automatic backups of one day differ only in it. Latin
  // digits, which formatNumber writes in the language's own (Persian in Farsi,
  // Arabic-Indic in Arabic).
  const formatBackupDate = (iso) => formatLocalizedDate(iso, language, formatNumber, {
    withYear: true,
    withTime: true,
    locale: `${language}-u-nu-latn`,
    localeOptions: { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' },
  });

  // A restore, Reset Settings and Clear All Data reload every provider, which
  // remounts this screen: it says what happened once it's back
  useEffect(() => {
    if (pendingNotice) {
      const notice = pendingNotice;
      pendingNotice = null;
      const message = t(notice.messageKey) + (notice.moreKey ? `\n\n${t(notice.moreKey, notice.moreParams)}` : '');
      setAlertConfig({ visible: true, title: t(notice.titleKey), message, icon: notice.icon || 'checkmark-circle-outline', buttons: [{ text: t('common.ok') }] });
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const reloadWith = (notice) => {
    pendingNotice = notice;
    reloadApp();
  };

  const handleBackupData = async () => {
    try {
      const backup = await whileBusy(() => createBackup());
      if (Platform.OS === 'web') {
        downloadOnWeb(backup);
        setAlertConfig({ visible: true, title: t('common.success'), message: t('settings.backupDownloadedMessage'), icon: 'checkmark-circle-outline', buttons: [{ text: t('common.ok') }] });
        return;
      }
      // The share sheet's copy goes to the cache directory
      const uri = writeShareCopy(backup);
      if (await Sharing.isAvailableAsync()) {
        try {
          await Sharing.shareAsync(uri, { mimeType: BACKUP_MIME, dialogTitle: t('settings.backupShareDialogTitle'), UTI: 'public.data' });
        } catch (shareError) {
          console.log('Share dismissed:', shareError?.message);
        }
      }
      setAlertConfig({ visible: true, title: t('settings.backupSuccessTitle'), message: t('settings.backupSuccessMessage'), icon: 'checkmark-circle-outline', buttons: [{ text: t('common.ok') }] });
    } catch (error) {
      console.error('Error creating backup:', error);
      showError(t('settings.backupError'));
    }
  };

  // The feed list as an OPML file, for another feed reader: the share sheet on
  // the phone, a download on the web
  const handleExportOpml = async () => {
    if (feeds.length === 0) {
      setAlertConfig({ visible: true, title: t('settings.exportOpml'), message: t('settings.exportOpmlEmpty'), icon: 'information-circle-outline', buttons: [{ text: t('common.ok') }] });
      return;
    }
    try {
      const opml = { name: opmlFileName(), text: opmlOf(feeds) };
      if (Platform.OS === 'web') {
        downloadOpmlOnWeb(opml);
        return;
      }
      if (!(await Sharing.isAvailableAsync())) throw new Error('No share sheet');
      const uri = writeOpmlShareCopy(opml);
      try {
        await Sharing.shareAsync(uri, { mimeType: OPML_MIME, dialogTitle: t('settings.exportOpml'), UTI: 'public.xml' });
      } catch (shareError) {
        console.log('Share dismissed:', shareError?.message);
      }
    } catch (error) {
      console.error('Error exporting OPML:', error);
      showError(t('settings.exportOpmlError'));
    }
  };

  const applyBackup = async (backup, mode) => {
    let result;
    try {
      result = await whileBusy(async () => {
        // Replace can't be undone: the automatic backup, if it's on, saves the phone's state first
        if (mode === 'replace') await runAutomaticBackup('beforeReplace');
        const applied = await applyRestore(backup, mode);
        await applyWidgetSettings(WidgetBridge);
        return applied;
      });
    } catch (error) {
      // No room for its saved articles and notes: refused before anything was written
      if (error instanceof BackupError && error.code === 'noRoom') {
        setAlertConfig({ visible: true, title: t('settings.restoreBackupTitle'), message: t('backup.noRoomMessage'), icon: 'alert-circle-outline', buttons: [{ text: t('common.ok') }] });
        return;
      }
      // Some of it may be written by now: reload, so every screen shows what's stored
      console.error('Error restoring backup:', error);
      reloadWith({ titleKey: 'common.error', messageKey: 'settings.restoreError', icon: 'alert-circle-outline' });
      return;
    }
    reloadWith({
      titleKey: 'settings.restoreCompleteTitle',
      messageKey: 'backup.restoreDone',
      // The oldest articles that didn't fit
      ...(result && result.leftOut ? { moreKey: 'backup.restoreLeftOut', moreParams: { count: formatNumber(result.leftOut) } } : {}),
    });
  };

  // An OPML file from another feed reader: says how many of its feeds are new,
  // and adds them. Nothing else on the phone changes.
  const importOpml = async (bytes) => {
    const found = await whileBusy(async () => feedsInOpml(await textOf(bytes)));
    const notice = (messageKey, icon) => setAlertConfig({
      visible: true, title: t('settings.restoreData'), message: t(messageKey), icon, buttons: [{ text: t('common.ok') }],
    });
    if (!found || found.length === 0) {
      notice('settings.opmlNoFeeds', 'alert-circle-outline');
      return;
    }
    const known = new Set(feeds.map((feed) => feed.url));
    const fresh = found.filter((feed) => !known.has(feed.url));
    if (fresh.length === 0) {
      notice('settings.opmlNothingNew', 'information-circle-outline');
      return;
    }
    setAlertConfig({
      visible: true,
      title: t('settings.restoreData'),
      message: t('settings.opmlImportMessage', {
        count: formatNumber(fresh.length),
        existing: formatNumber(found.length - fresh.length),
      }),
      icon: 'cloud-download-outline',
      buttons: [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.add'),
          onPress: async () => {
            try {
              await addFeeds(fresh);
              setAlertConfig({ visible: true, title: t('common.success'), message: t('settings.opmlImportDone'), icon: 'checkmark-circle-outline', buttons: [{ text: t('common.ok') }] });
            } catch (error) {
              console.error('Error adding the feeds of an OPML file:', error);
              showError(t('settings.restoreError'));
            }
          },
        },
      ],
    });
  };

  // Checks the file, then shows what it holds and offers Replace or Merge.
  // An OPML file goes to importOpml instead.
  const restoreFromBytes = async (bytes) => {
    if (looksLikeOpml(bytes)) {
      await importOpml(bytes);
      return;
    }
    let backup;
    try {
      backup = await whileBusy(() => readBackup(bytes));
    } catch (error) {
      if (!(error instanceof BackupError)) throw error;
      const message =
        error.code === 'otherApp' && error.details.app ? t('backup.otherAppMessage', { app: error.details.app })
          : error.code === 'newer' ? t('backup.newerMessage')
            : error.code === 'damaged' ? t('backup.damagedMessage')
              : t('settings.restoreInvalidFormat');
      setAlertConfig({ visible: true, title: t('settings.restoreBackupTitle'), message, icon: 'alert-circle-outline', buttons: [{ text: t('common.ok') }] });
      return;
    }
    const { counts } = backup;
    setAlertConfig({
      visible: true,
      title: t('settings.restoreBackupTitle'),
      message: t('backup.previewMessage', {
        date: backup.createdAt ? formatBackupDate(backup.createdAt) : t('settings.restoreUnknownDate'),
        feeds: formatNumber(counts.feeds),
        articles: formatNumber(counts.articles),
        saved: formatNumber(counts.saved),
        notes: formatNumber(counts.notes),
      }),
      icon: 'cloud-download-outline',
      buttons: [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('backup.merge'), onPress: () => applyBackup(backup, 'merge') },
        { text: t('backup.replace'), style: 'destructive', onPress: () => applyBackup(backup, 'replace') },
      ],
    });
  };

  const pickBackupFile = async () => {
    setShowRestoreSheet(false);
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
      if (result.canceled || !result.assets || result.assets.length === 0) return;
      await restoreFromBytes(await readPickedFile(result.assets[0].uri));
    } catch (error) {
      console.error('Error restoring backup:', error);
      showError(t('settings.restoreError'));
    }
  };

  const pickWebFile = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.feedwell,.json,.opml,.xml,application/json,application/octet-stream,text/x-opml,text/xml';
    input.onchange = async (event) => {
      const file = event.target.files && event.target.files[0];
      if (!file) return;
      try {
        await restoreFromBytes(await readPickedFile(file));
      } catch (error) {
        showError(t('settings.restoreError'));
      }
    };
    input.click();
  };

  const restoreFromAutomatic = async (entry) => {
    setShowRestoreSheet(false);
    try {
      await restoreFromBytes(await readAutomaticBackup(entry));
    } catch (error) {
      console.error('Error restoring automatic backup:', error);
      showError(t('settings.restoreError'));
    }
  };

  // The automatic backups come first: the copies in FeedWell's own storage
  // can't be reached with the file picker
  const handleRestoreData = async () => {
    if (Platform.OS === 'web') {
      pickWebFile();
      return;
    }
    const automatic = await listAutomaticBackups();
    if (automatic.length > 0) {
      setAutomaticBackups(automatic);
      setShowRestoreSheet(true);
    } else {
      pickBackupFile();
    }
  };

  const handleAutoBackupChange = async (value) => {
    if (value) await whileBusy(() => turnOnAutomaticBackup());
    else await turnOffAutomaticBackup();
    refreshAutoBackup();
  };

  const handleChangeBackupFolder = async () => {
    if (await changeBackupFolder()) await whileBusy(() => runAutomaticBackup('folderChanged'));
    refreshAutoBackup();
  };

  const handleResetSettings = () => {
    setAlertConfig({
      visible: true,
      title: t('settings.resetTitle'),
      message: t('settings.resetConfirm'),
      icon: 'refresh-outline',
      buttons: [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('settings.resetTitle'),
          style: 'destructive',
          onPress: async () => {
            try {
              await whileBusy(async () => {
                await resetSettings();
                await applyWidgetSettings(WidgetBridge);
              });
              reloadWith({ titleKey: 'settings.resetTitle', messageKey: 'settings.resetDone' });
            } catch (error) {
              console.error('Error resetting settings:', error);
              showError(t('settings.restoreError'));
            }
          },
        },
      ],
    });
  };

  const performClearAllData = async () => {
    try {
      await whileBusy(async () => {
        // It can't be undone: the automatic backup, if it's on, saves the data first
        await runAutomaticBackup('beforeClear');
        await clearAllData();
      });
      reloadWith({ titleKey: 'common.success', messageKey: 'settings.clearAllDataSuccess' });
    } catch (error) {
      console.error('Error clearing data:', error);
      reloadWith({ titleKey: 'common.error', messageKey: 'settings.clearAllDataError', icon: 'alert-circle-outline' });
    }
  };

  const handleClearAllData = async () => {
    const counts = await currentCounts();
    const message = t('settings.clearAllDataConfirm', {
      feeds: formatNumber(counts.feeds),
      articles: formatNumber(counts.articles),
      saved: formatNumber(counts.saved),
      notes: formatNumber(counts.notes),
    });
    if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.confirm === 'function') {
      if (window.confirm(`${t('settings.clearAllDataTitle')}?\n\n${message}`)) performClearAllData();
      return;
    }
    setAlertConfig({
      visible: true,
      title: t('settings.clearAllDataTitle'),
      message,
      icon: 'trash-outline',
      buttons: [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('settings.clearAction'), style: 'destructive', onPress: performClearAllData },
      ],
    });
  };

  const handleOpenWebsite = async (target) => {
    const url = typeof target === 'string' ? target : 'https://semo-lab.com/feedwell/';
    try {
      if (Platform.OS === 'web') {
        window.open(url, '_blank');
      } else {
        const supported = await Linking.canOpenURL(url);
        if (supported) {
          await Linking.openURL(url);
        } else {
          setAlertConfig({ visible: true, title: t('common.error'), message: t('settings.cannotOpenUrl'), icon: 'alert-circle-outline', buttons: [{ text: t('common.ok') }] });
        }
      }
    } catch (error) {
      console.error('Error opening website:', error);
      setAlertConfig({ visible: true, title: t('common.error'), message: t('settings.openWebsiteError'), icon: 'alert-circle-outline', buttons: [{ text: t('common.ok') }] });
    }
  };

  // More from SeMo Lab: open the Play Store app directly, falling back to the
  // web listing where there is no store app (or on web).
  const openPlayListing = async (packageName) => {
    try {
      await Linking.openURL(`market://details?id=${packageName}`);
    } catch (e) {
      handleOpenWebsite(`https://play.google.com/store/apps/details?id=${packageName}`);
    }
  };

  const openDeveloperPage = async () => {
    try {
      await Linking.openURL(`market://dev?id=${SEMO_LAB_DEVELOPER_ID}`);
    } catch (e) {
      handleOpenWebsite(`https://play.google.com/store/apps/dev?id=${SEMO_LAB_DEVELOPER_ID}`);
    }
  };

  const colors = theme.colors;
  const chevron = <Ionicons name={isRTL ? 'chevron-back' : 'chevron-forward'} size={18} color={colors.textSecondary} />;
  // Sheets run under the navigation bar and end above it
  const sheetPadding = { paddingBottom: Math.max(insets.bottom, 12) + 12 };

  // One row of the five colors, for the main color and for the accent. Each
  // name stays on one line under its swatch.
  const renderSwatches = (selectedIndex, onSelect) => (
    <View style={styles.swatchRow}>
      {COLOR_THEMES.map((option, index) => {
        const selected = index === selectedIndex;
        return (
          <TouchableOpacity
            key={option.key}
            style={styles.swatchItem}
            onPress={() => onSelect(index)}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            accessibilityLabel={t(option.nameKey)}
            activeOpacity={0.8}
          >
            <View style={[styles.swatchRing, selected && styles.swatchRingSelected]}>
              <View style={[styles.swatch, { backgroundColor: isDarkMode ? option.dark : option.light }]} />
            </View>
            <Text
              style={[styles.swatchName, selected && styles.swatchNameSelected]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.85}
            >
              {t(option.nameKey)}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );

  // A slider in a card: its name and value above it, its two ends below
  const renderSlider = ({ findId, title, valueLabel, valueStyle, ends, ...slider }) => (
    <Findable id={findId}>
      <View style={styles.block}>
        <View style={styles.sliderHeader}>
          <Text style={[ui.rowTitle, styles.flexText]}>{title}</Text>
          <Text style={[styles.sliderValue, valueStyle]}>{valueLabel}</Text>
        </View>
        <Slider
          style={styles.slider}
          minimumTrackTintColor={colors.primary}
          maximumTrackTintColor={colors.outline}
          thumbTintColor={colors.primary}
          {...slider}
        />
        {ends && (
          <View style={styles.sliderEnds}>
            <Text style={ui.secondary}>{ends[0]}</Text>
            <Text style={ui.secondary}>{ends[1]}</Text>
          </View>
        )}
      </View>
    </Findable>
  );

  // A sheet's top: the handle, the title and a close button. Dragging it down
  // closes the sheet, as a tap above the sheet does (DragSheet).
  const renderSheetHeader = (title, onClose) => (
    <SheetDragArea>
      <View style={ui.sheetHandle} />
      <View style={styles.modalHeader}>
        <Text style={[ui.title, styles.flexText]}>{title}</Text>
        <TouchableOpacity
          onPress={onClose}
          style={styles.modalCloseButton}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Ionicons name="close" size={22} color={colors.text} />
        </TouchableOpacity>
      </View>
    </SheetDragArea>
  );

  // A choice in a picker sheet: an icon, the choice and a line about it, and
  // a check on the one in use
  const renderChoice = ({ key, icon, title, description, selected, onPress, titleStyle, selectedTitleStyle = styles.choiceTitleSelected, descriptionStyle, numberOfLines }) => (
    <TouchableOpacity key={key} style={[styles.modeItem, selected && styles.choiceSelected]} onPress={onPress}>
      <View style={styles.modeItemContent}>
        <Ionicons name={icon} size={22} color={selected ? colors.mainInk : colors.textSecondary} />
        <View style={styles.flexText}>
          <Text style={[ui.rowTitle, titleStyle, selected && selectedTitleStyle]}>{title}</Text>
          {!!description && (
            <Text style={[ui.secondary, styles.modeItemDesc, descriptionStyle]} numberOfLines={numberOfLines}>
              {description}
            </Text>
          )}
        </View>
      </View>
      {selected && <Ionicons name="checkmark" size={20} color={colors.mainInk} />}
    </TouchableOpacity>
  );

  // ---- The list Settings opens on: one row per category, each saying what is
  // set now in the words its page already uses

  const join = (parts) => parts.filter(Boolean).join(' · ');
  const colorName = (index) => t(COLOR_THEMES[index].nameKey);
  const modeLabel =
    themeMode === 'light' ? t('settings.modeLight') : themeMode === 'dark' ? t('settings.modeDark') : t('settings.modeSystem');
  const translationModeTitle =
    translationMode === TRANSLATION_MODES.AUTO ? t('settings.translationModeAutoTitle')
      : translationMode === TRANSLATION_MODES.ONLINE ? t('settings.translationModeOnlineTitle')
        : t('settings.translationModeOfflineTitle');
  const lastAutoBackup = autoBackup.files.length ? autoBackup.files[autoBackup.files.length - 1] : null;

  const pageTitles = Object.fromEntries(Object.entries(PAGE_TITLE_KEYS).map(([name, key]) => [name, t(key)]));
  const summaries = {
    appearance: join([
      modeLabel,
      themeMode !== 'light' && amoledBlack && t('settings.amoledBlack'),
      colorName(paletteIndex),
      colorName(accentIndex),
      getAppLanguage(language).nativeLabel,
    ]),
    feeds: join([
      autoRefresh && t('settings.autoRefresh'),
      showImages && t('settings.showImages'),
      getArticleAgeLabel(maxArticleAge),
    ]),
    reading: join([
      getReadingFont(readingFont).label || t(getReadingFont(readingFont).labelKey),
      skipArticleView && t('settings.openReaderDirectly'),
      autoScrollEnabled && t('settings.autoScroll'),
      reduceMotion && t('settings.reduceMotion'),
    ]),
    translation: join([
      translationModeTitle,
      getDisplayName(targetLangCode),
      autoTranslate && t('settings.autoTranslate'),
    ]),
    widget: join([widgetSourceLabel, widgetThemeLabel, t('settings.percent', { value: formatNumber(widgetOpacity) })]),
    data: autoBackup.enabled
      ? join([t('backup.autoBackup'), lastAutoBackup && formatBackupDate(lastAutoBackup.createdAt)])
      : join([t('settings.backupData'), t('settings.restoreData')]),
    // A version number keeps its Latin digits in every language
    about: `FeedWell ${APP_VERSION.version}`,
  };

  const categoryRow = (key, icon, title, summary, onPress, ref) => (
    <TouchableOpacity
      key={key}
      ref={ref}
      collapsable={false}
      style={styles.categoryRow}
      onPress={onPress}
      activeOpacity={0.7}
    >
      <View style={ui.iconCircle}>
        <Ionicons name={icon} size={19} color={colors.accentInk} />
      </View>
      <View style={styles.flexText}>
        <Text style={ui.rowTitle} numberOfLines={1}>{title}</Text>
        {!!summary && <Text style={[ui.secondary, styles.hint]} numberOfLines={1}>{summary}</Text>}
      </View>
      {chevron}
    </TouchableOpacity>
  );

  // The family order: FeedWell's own categories, then Data, then the tour and
  // What's New, then About
  const renderCategories = () => (
    <>
      <ListCard>
        {categoryRow('appearance', PAGE_ICONS.appearance, pageTitles.appearance, summaries.appearance, () => setPage('appearance'), tourAppearanceRef)}
        {categoryRow('feeds', PAGE_ICONS.feeds, pageTitles.feeds, summaries.feeds, () => setPage('feeds'))}
        {categoryRow('reading', PAGE_ICONS.reading, pageTitles.reading, summaries.reading, () => setPage('reading'))}
        {categoryRow('translation', PAGE_ICONS.translation, pageTitles.translation, summaries.translation, () => setPage('translation'))}
        {Platform.OS === 'android' && categoryRow('widget', PAGE_ICONS.widget, pageTitles.widget, summaries.widget, () => setPage('widget'))}
      </ListCard>
      <View style={styles.group}>
        <ListCard>
          {categoryRow('data', PAGE_ICONS.data, pageTitles.data, summaries.data, () => setPage('data'), tourDataRef)}
        </ListCard>
      </View>
      <View style={styles.group}>
        <ListCard>
          {categoryRow('tour', PAGE_ICONS.tour, t('settings.appTour'), t('settings.appTourDesc'), () => tour?.startTour())}
          {categoryRow('whatsNew', PAGE_ICONS.whatsNew, t('settings.whatsNew'), t('settings.whatsNewDesc'), () => tour?.setWhatsNewOpen(true))}
        </ListCard>
      </View>
      <View style={styles.group}>
        <ListCard>
          {categoryRow('about', PAGE_ICONS.about, pageTitles.about, summaries.about, () => setPage('about'))}
        </ListCard>
      </View>
    </>
  );

  // ---- The search above the list

  const renderSearchField = () => (
    <View style={styles.searchField}>
      <Ionicons name="search" size={20} color={colors.textSecondary} />
      <TextInput
        style={styles.searchInput}
        value={query}
        onChangeText={setQuery}
        placeholder={t('settings.searchPlaceholder')}
        placeholderTextColor={colors.textSecondary}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
      />
      {query.length > 0 && (
        <TouchableOpacity
          onPress={() => setQuery('')}
          accessibilityLabel={t('settings.searchClear')}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Ionicons name="close-circle" size={20} color={colors.textSecondary} />
        </TouchableOpacity>
      )}
    </View>
  );

  // The rows this device has, each with the words a search compares, in the
  // app's language and (in other languages) in English
  const findRows = () => {
    const available = { android: Platform.OS === 'android', autoBackup: autoBackupAvailable };
    const showing = { darkPossible: themeMode !== 'light', autoScroll: autoScrollEnabled, reduceMotion, autoBackup: autoBackup.enabled };
    const inEnglish = language !== 'en';
    const entries = SEARCH_ROWS.filter((row) => !row.only || available[row.only]).map((row) => {
      const titleKey = row.title || PAGE_TITLE_KEYS[row.page];
      const keys = [titleKey, ...(row.words || []), row.section, row.id && PAGE_TITLE_KEYS[row.page]].filter(Boolean);
      const names = row.names || [];
      return {
        row,
        hidden: !!row.when && !showing[row.when],
        title: t(titleKey),
        texts: [...keys.map((key) => t(key)), ...names],
        ...(inEnglish && {
          englishTitle: tStatic(titleKey, 'en'),
          englishTexts: [...keys.map((key) => tStatic(key, 'en')), ...names],
        }),
      };
    });
    return searchEntries(entries, query);
  };

  // A result opens its page at its row, or at the row it shows under while
  // that one is off; the list's own rows do what they do there
  const openResult = ({ row, hidden }) => {
    Keyboard.dismiss();
    if (row.action === 'tour') {
      setQuery('');
      tour?.startTour();
    } else if (row.action === 'whatsNew') {
      tour?.setWhatsNewOpen(true);
    } else {
      setPage(row.page);
      if (row.id) setFindRequest({ id: hidden ? row.under : row.id, glow: true });
    }
  };

  // A result: its page's icon, its name, and where it is (a page says what
  // is set on it, as in the list)
  const resultRow = (entry) => {
    const { row, hidden, title } = entry;
    const under = hidden ? SEARCH_ROWS_BY_ID[row.under] : null;
    const where = row.action ? t(row.words[0])
      : row.id ? join([pageTitles[row.page], row.section && t(row.section), under && t(under.title)])
        : summaries[row.page];
    return (
      <TouchableOpacity
        key={row.id || row.action || row.page}
        style={styles.categoryRow}
        onPress={() => openResult(entry)}
        activeOpacity={0.7}
      >
        <View style={ui.iconCircle}>
          <Ionicons name={PAGE_ICONS[row.action || row.page]} size={19} color={colors.accentInk} />
        </View>
        <View style={styles.flexText}>
          <Text style={ui.rowTitle} numberOfLines={2}>{title}</Text>
          {!!where && <Text style={[ui.secondary, styles.hint]} numberOfLines={1}>{where}</Text>}
        </View>
        {chevron}
      </TouchableOpacity>
    );
  };

  const renderResults = () => {
    const results = findRows();
    if (results.length === 0) {
      return <Text style={[ui.secondaryOnWash, styles.searchEmpty]}>{t('settings.searchNoResults')}</Text>;
    }
    return <ListCard>{results.map(resultRow)}</ListCard>;
  };

  const renderList = () => (
    <>
      {renderSearchField()}
      {query.trim() ? renderResults() : renderCategories()}
    </>
  );

  // ---- The pages

  const renderAppearance = () => (
    <ListCard>
      {/* System follows the phone while the app is open */}
      <Findable id="theme">
        <View style={styles.block}>
          <Segmented
            framed
            options={[
              { value: 'system', label: t('settings.modeSystem'), icon: (c) => <Ionicons name="contrast-outline" size={15} color={c} /> },
              { value: 'light', label: t('settings.modeLight'), icon: (c) => <Ionicons name="sunny-outline" size={15} color={c} /> },
              { value: 'dark', label: t('settings.modeDark'), icon: (c) => <Ionicons name="moon-outline" size={15} color={c} /> },
            ]}
            value={themeMode}
            onChange={setThemeMode}
          />
        </View>
      </Findable>
      {/* Two colors: the main color is what you tap, the accent what to notice */}
      <Findable id="mainColor">
        <View style={styles.block}>
          <Text style={ui.rowTitle}>{t('settings.mainColor')}</Text>
          <Text style={[ui.secondary, styles.hint]}>{t('settings.mainColorHint')}</Text>
          {renderSwatches(paletteIndex, setPalette)}
        </View>
      </Findable>
      <Findable id="accentColor">
        <View style={styles.block}>
          <Text style={ui.rowTitle}>{t('settings.accentColor')}</Text>
          <Text style={[ui.secondary, styles.hint]}>{t('settings.accentColorHint')}</Text>
          {renderSwatches(accentIndex, setAccent)}
        </View>
      </Findable>
      {themeMode !== 'light' && (
        <SettingItem
          findId="amoledBlack"
          title={t('settings.amoledBlack')}
          description={t('settings.amoledBlackDesc')}
          rightElement={<ThemedSwitch value={amoledBlack} onValueChange={toggleAmoledBlack} />}
        />
      )}
      <SettingItem
        findId="appLanguage"
        title={t('language.appTitle')}
        description={getAppLanguage(language).nativeLabel}
        onPress={() => setShowAppLangPicker(true)}
        rightElement={chevron}
      />
    </ListCard>
  );

  const renderFeeds = () => (
    <ListCard>
      <SettingItem
        findId="autoRefresh"
        title={t('settings.autoRefresh')}
        description={t('settings.autoRefreshDesc')}
        rightElement={<ThemedSwitch value={autoRefresh} onValueChange={updateAutoRefresh} />}
      />
      <SettingItem
        findId="showImages"
        title={t('settings.showImages')}
        description={t('settings.showImagesDesc')}
        rightElement={<ThemedSwitch value={showImages} onValueChange={updateShowImages} />}
      />
      <SettingItem
        findId="articleAge"
        title={t('settings.articleAgeFilter')}
        description={maxArticleAge === 0 ? t('settings.articleAgeFilterNoLimitDesc') : t('settings.articleAgeFilterDesc', { period: getArticleAgeLabel(maxArticleAge) })}
        onPress={() => setShowArticleAgePicker(true)}
        rightElement={chevron}
      />
      <SettingItem
        findId="readingPosition"
        title={t('settings.readingPositionInFeeds')}
        description={t('settings.readingPositionInFeedsDesc')}
        rightElement={<ThemedSwitch value={showReadingPositionInFeeds} onValueChange={updateShowReadingPositionInFeeds} />}
      />
      <SettingItem
        findId="dimRead"
        title={t('settings.dimReadArticles')}
        description={t('settings.dimReadArticlesDesc')}
        rightElement={<ThemedSwitch value={dimReadArticles} onValueChange={updateDimReadArticles} />}
      />
    </ListCard>
  );

  // What swiping an article in the Feeds list does, each way
  const renderSwipes = () => (
    <>
      <SectionTitle title={t('settings.sectionSwipeActions')} />
      <ListCard>
        <SettingItem
          findId="swipeRight"
          title={t('settings.swipeRight')}
          description={swipeActionTitle(swipeRightAction)}
          onPress={() => setSwipePicker('right')}
          rightElement={chevron}
        />
        <SettingItem
          findId="swipeLeft"
          title={t('settings.swipeLeft')}
          description={swipeActionTitle(swipeLeftAction)}
          onPress={() => setSwipePicker('left')}
          rightElement={chevron}
        />
      </ListCard>
    </>
  );

  const renderReading = () => (
    <>
      <ListCard>
        <SettingItem
          findId="readingFont"
          title={t('settings.readingFont')}
          description={getReadingFont(readingFont).label || t(getReadingFont(readingFont).labelKey)}
          onPress={() => setShowFontPicker(true)}
          rightElement={chevron}
        />
        <SettingItem
          findId="openReader"
          title={t('settings.openReaderDirectly')}
          description={t('settings.openReaderDirectlyDesc')}
          rightElement={<ThemedSwitch value={skipArticleView} onValueChange={updateSkipArticleView} />}
        />
        {/* The reader's own markers, so with the reader's settings */}
        <SettingItem
          findId="bookmarks"
          title={t('settings.bookmarkIndicators')}
          description={t('settings.bookmarkIndicatorsDesc')}
          rightElement={<ThemedSwitch value={showBookmarkIndicators} onValueChange={updateShowBookmarkIndicators} />}
        />
        <SettingItem
          findId="autoScroll"
          title={t('settings.autoScroll')}
          description={t('settings.autoScrollDesc')}
          rightElement={<ThemedSwitch value={autoScrollEnabled} onValueChange={updateAutoScrollEnabled} />}
        />
        {autoScrollEnabled && (
          <SettingItem
            findId="autoScrollDelay"
            title={t('settings.autoScrollDelay')}
            description={t('settings.autoScrollDelayValue', { count: formatNumber(autoScrollDelay) })}
            onPress={() => setShowAutoScrollDelayPicker(true)}
            rightElement={chevron}
          />
        )}
        {autoScrollEnabled && renderSlider({
          findId: 'autoScrollSpeed',
          title: t('settings.autoScrollSpeed'),
          valueLabel: t('settings.percent', { value: formatNumber(autoScrollSpeed) }),
          ends: [t('settings.speedSlow'), t('settings.speedFast')],
          minimumValue: 25,
          maximumValue: 250,
          step: 25,
          value: autoScrollSpeed,
          onSlidingComplete: (v) => updateAutoScrollSpeed(Math.round(v)),
        })}
        {autoScrollEnabled && (
          <SettingItem
            findId="keepAwake"
            title={t('settings.keepAwake')}
            description={t('settings.keepAwakeDesc')}
            rightElement={<ThemedSwitch value={keepAwakeEnabled} onValueChange={updateKeepAwakeEnabled} />}
          />
        )}
        <SettingItem
          findId="rotation"
          title={t('settings.screenRotation')}
          description={t('settings.screenRotationDesc')}
          rightElement={<ThemedSwitch value={allowRotation} onValueChange={updateAllowRotation} />}
        />
        <SettingItem
          findId="reduceMotion"
          title={t('settings.reduceMotion')}
          description={t('settings.reduceMotionDesc')}
          rightElement={<ThemedSwitch value={reduceMotion} onValueChange={updateReduceMotion} />}
        />
        {/* What the cues show: dots at the sides, or a horizon with them */}
        {reduceMotion && (
          <Findable id="motionCues">
            <View style={styles.block}>
              <Text style={ui.rowTitle}>{t('settings.motionCues')}</Text>
              <Text style={[ui.secondary, styles.hint]}>{t('settings.motionCuesHint')}</Text>
              <Segmented
                framed
                style={styles.cuesChoice}
                options={[
                  { value: 'dots', label: t('settings.motionCuesDots') },
                  { value: 'horizon', label: t('settings.motionCuesHorizon') },
                ]}
                value={motionCuesStyle}
                onChange={updateMotionCuesStyle}
              />
            </View>
          </Findable>
        )}
        <SettingItem
          findId="reminder"
          title={t('settings.readingReminder')}
          description={readingReminder ? t('settings.readingReminderOnDesc') : t('settings.readingReminderOffDesc')}
          rightElement={<ThemedSwitch value={readingReminder} onValueChange={updateReadingReminder} />}
        />
      </ListCard>

      <SectionTitle title={t('settings.sectionReadAloud')} />
      <ListCard>
        {renderSlider({
          findId: 'speechSpeed',
          title: t('settings.speechSpeed'),
          valueLabel: t('settings.speedMultiplier', { rate: formatNumber(speechRate) }),
          // The speed is the value this card sets: in main ink
          valueStyle: styles.sliderValueMain,
          ends: [t('settings.speedSlow'), t('settings.speedFast')],
          minimumValue: 0.5,
          maximumValue: 2.0,
          step: 0.25,
          value: speechRate,
          onSlidingComplete: (val) => updateSpeechRate(Math.round(val * 100) / 100),
        })}
      </ListCard>

      <SectionTitle title={t('settings.sectionAmbientSounds')} />
      <ListCard>
        <SettingItem
          findId="autoPlay"
          title={t('settings.autoPlayStartup')}
          description={autoPlay ? t('settings.autoPlayOnDesc', { sound: currentSound ? t(currentSound.nameKey) : t('settings.lastSound') }) : t('settings.autoPlayOffDesc')}
          onPress={() => setAutoPlay(!autoPlay)}
          rightElement={<ThemedSwitch value={autoPlay} onValueChange={setAutoPlay} />}
        />
      </ListCard>
    </>
  );

  const renderTranslation = () => (
    <ListCard>
      <SettingItem
        findId="translationMode"
        title={t('settings.translationMode')}
        description={
          translationMode === TRANSLATION_MODES.AUTO ? t('settings.translationModeAutoDesc') :
          translationMode === TRANSLATION_MODES.ONLINE ? t('settings.translationModeOnlineDesc') :
          t('settings.translationModeOfflineDesc')
        }
        onPress={() => setShowTranslationModePicker(true)}
        rightElement={chevron}
      />
      <SettingItem
        findId="defaultLanguage"
        title={t('settings.defaultLanguage')}
        description={t('settings.defaultLanguageDesc', { language: getDisplayName(targetLangCode) })}
        onPress={() => setShowLangPicker(true)}
        rightElement={chevron}
      />
      <SettingItem
        findId="autoTranslate"
        title={t('settings.autoTranslate')}
        description={t('settings.autoTranslateDesc', { language: getDisplayName(targetLangCode) })}
        rightElement={<ThemedSwitch value={autoTranslate} onValueChange={updateAutoTranslate} />}
      />
      <SettingItem
        findId="models"
        title={t('settings.downloadedModels')}
        description={t('settings.downloadedModelsDesc')}
        onPress={handleOpenModelManager}
        rightElement={<Ionicons name="cloud-download-outline" size={20} color={colors.mainInk} />}
      />
    </ListCard>
  );

  const renderWidget = () => (
    <ListCard>
      <SettingItem
        findId="addWidget"
        title={t('settings.addWidget')}
        description={t('settings.addWidgetDesc')}
        onPress={handleAddWidget}
        rightElement={<Ionicons name="add-circle-outline" size={22} color={colors.mainInk} />}
      />
      <SettingItem
        findId="widgetArticles"
        title={t('settings.widgetArticles')}
        description={widgetSourceLabel}
        onPress={() => setShowWidgetSourcePicker(true)}
        rightElement={chevron}
      />
      <SettingItem
        findId="widgetFeed"
        title={t('settings.widgetFeed')}
        description={widgetFeedLabel}
        onPress={() => setShowWidgetFeedPicker(true)}
        rightElement={chevron}
      />
      <SettingItem
        findId="widgetSlideshow"
        title={t('settings.widgetSlideshow')}
        description={t('settings.widgetSlideshowDesc', { time: slideSecondsLabel(widgetSlideSeconds) })}
        onPress={() => setShowWidgetSpeedPicker(true)}
        rightElement={chevron}
      />
      {/* A widget taller than about four rows: a list, or one article at a time */}
      <Findable id="widgetTall">
        <View style={styles.block}>
          <Text style={ui.rowTitle}>{t('settings.widgetTall')}</Text>
          <Text style={[ui.secondary, styles.hint]}>{t('settings.widgetTallHint')}</Text>
          <Segmented
            framed
            style={styles.cuesChoice}
            options={[
              { value: 'list', label: t('settings.widgetTallList') },
              { value: 'article', label: t('settings.widgetTallArticle') },
            ]}
            value={widgetTallLayout}
            onChange={handleWidgetTallLayoutChange}
          />
        </View>
      </Findable>
      <SettingItem
        findId="widgetTheme"
        title={t('settings.widgetTheme')}
        description={widgetThemeLabel}
        onPress={() => setShowWidgetThemePicker(true)}
        rightElement={chevron}
      />
      <SettingItem
        findId="widgetImages"
        title={t('settings.widgetImages')}
        description={t('settings.widgetImagesDesc')}
        rightElement={<ThemedSwitch value={widgetShowImages} onValueChange={handleWidgetShowImagesChange} />}
      />
      {renderSlider({
        findId: 'widgetOpacity',
        title: t('settings.widgetOpacity'),
        valueLabel: t('settings.percent', { value: formatNumber(widgetOpacity) }),
        minimumValue: 20,
        maximumValue: 100,
        step: 5,
        value: widgetOpacity,
        onValueChange: (v) => setWidgetOpacity(Math.round(v)),
        onSlidingComplete: handleWidgetOpacityChange,
      })}
    </ListCard>
  );

  const renderData = () => (
    <>
      <ListCard>
        <SettingItem
          findId="backup"
          title={t('settings.backupData')}
          description={t('settings.backupDataDesc')}
          onPress={handleBackupData}
          rightElement={<Ionicons name="push-outline" size={20} color={colors.mainInk} />}
        />
        <SettingItem
          findId="restore"
          title={t('settings.restoreData')}
          description={t('settings.restoreDataDesc')}
          onPress={handleRestoreData}
          rightElement={<Ionicons name="download-outline" size={20} color={colors.mainInk} />}
        />
        {autoBackupAvailable && (
          <SettingItem
            findId="autoBackup"
            title={t('backup.autoBackup')}
            description={
              !autoBackup.enabled ? t('backup.autoBackupDesc')
                : lastAutoBackup ? `${t('backup.lastBackup')}: ${formatBackupDate(lastAutoBackup.createdAt)}`
                  : t('backup.noBackupYet')
            }
            rightElement={<ThemedSwitch value={autoBackup.enabled} onValueChange={handleAutoBackupChange} />}
          />
        )}
        {autoBackupAvailable && autoBackup.enabled && (
          <SettingItem
            findId="backupFolder"
            title={t('backup.folder')}
            description={autoBackup.folder ? folderNameOf(autoBackup.folder.uri) : t('backup.folderAppStorage')}
            onPress={handleChangeBackupFolder}
            rightElement={chevron}
          />
        )}
      </ListCard>
      <View style={styles.group}>
        <ListCard>
          <SettingItem
            findId="exportOpml"
            title={t('settings.exportOpml')}
            description={t('settings.exportOpmlDesc')}
            onPress={handleExportOpml}
            rightElement={<Ionicons name="share-outline" size={20} color={colors.mainInk} />}
          />
        </ListCard>
      </View>
      <View style={styles.group}>
        <ListCard>
          <SettingItem
            findId="reset"
            title={t('settings.resetTitle')}
            description={t('settings.resetSettingsDesc')}
            onPress={handleResetSettings}
            rightElement={<Ionicons name="refresh-outline" size={20} color={colors.mainInk} />}
          />
          <SettingItem
            findId="clearAll"
            title={t('settings.clearAllData')}
            description={t('settings.clearAllDataDesc')}
            onPress={handleClearAllData}
            rightElement={<Ionicons name="trash-outline" size={20} color={colors.error} />}
          />
        </ListCard>
      </View>
    </>
  );

  const renderAbout = () => (
    <>
      <ListCard>
        <SettingItem
          title="FeedWell"
          description={t('settings.aboutTagline')}
        />
        <SettingItem
          findId="version"
          title={t('settings.version')}
          description={APP_VERSION.version}
        />
        <SettingItem
          findId="developer"
          title={t('settings.developer')}
          description="SeMo Lab"
          onPress={handleOpenWebsite}
          rightElement={<Ionicons name="open-outline" size={20} color={colors.mainInk} />}
        />
        <SettingItem
          findId="privacy"
          title={t('settings.privacy')}
          description={t('settings.privacyDesc')}
          onPress={() => handleOpenWebsite('https://semo-lab.com/feedwell/privacy-policy/')}
          rightElement={<Ionicons name="open-outline" size={20} color={colors.mainInk} />}
        />
      </ListCard>

      <Findable id="testers">
        <SectionTitle title={t('settings.sectionTesters')} />
      </Findable>
      <View style={[ui.card, styles.testersCard]}>
        <TesterItem isNote={true}>{t('settings.testersThankYou')}</TesterItem>
        <TesterItem>Amir Arsalan Serajoddin Mirghaed</TesterItem>
        <TesterItem>Amirhossein Yaghoubnezhad</TesterItem>
        <TesterItem>Basel Badich</TesterItem>
        <TesterItem>Chris (few-thoughts)</TesterItem>
        <TesterItem>Danoush Faryar</TesterItem>
        <TesterItem>Houriyeh Emadoleslami</TesterItem>
        <TesterItem>Mohammad Torabi</TesterItem>
        <TesterItem>Mojtaba Alehosseini</TesterItem>
        <TesterItem>Sadeq Hayati</TesterItem>
        <TesterItem>Saeed Abdollahi Taromsari</TesterItem>
        <TesterItem>Ulas Altun</TesterItem>
      </View>

      <Findable id="moreApps">
        <SectionTitle title={t('settings.sectionMoreApps')} />
      </Findable>
      <ListCard>
        {SEMO_LAB_APPS.map((app) => (
          <SettingItem
            key={app.packageName}
            title={app.name}
            // A sibling on sale today shows its discount, like −50%
            tag={siblingSaleTag(app.name)}
            description={t(app.descKey)}
            onPress={() => openPlayListing(app.packageName)}
            rightElement={<Ionicons name="logo-google-playstore" size={20} color={colors.mainInk} />}
          />
        ))}
        <SettingItem
          title={t('settings.allApps')}
          description={t('settings.allAppsDesc')}
          onPress={openDeveloperPage}
          rightElement={<Ionicons name="open-outline" size={20} color={colors.mainInk} />}
        />
      </ListCard>

      <View style={styles.footer}>
        {/* Centered like every language; explicit writingDirection keeps the bidi
            base stable so the line doesn't flip when it starts with a Latin word. */}
        <Text style={[ui.secondaryOnWash, styles.footerText, { writingDirection: isRTL ? 'rtl' : 'ltr' }]}>
          {t('settings.footerText')}
        </Text>
        {/* Keep the copyright in English + LTR for RTL languages (it's brand + year). */}
        <Text style={[ui.secondaryOnWash, styles.copyrightText, { writingDirection: 'ltr' }]}>
          {isRTL ? tStatic('settings.copyright', 'en') : t('settings.copyright')}
        </Text>
      </View>
    </>
  );

  const pages = {
    appearance: renderAppearance,
    feeds: () => (
      <>
        {renderFeeds()}
        {renderSwipes()}
      </>
    ),
    reading: renderReading,
    translation: renderTranslation,
    widget: renderWidget,
    data: renderData,
    about: renderAbout,
  };

  return (
    <SafeAreaView edges={["top", "left", "right"]} style={ui.page}>
      {/* The list's title, or a page's with a way back to the list */}
      <View style={styles.header}>
        {page && (
          <TouchableOpacity style={ui.roundButton} onPress={() => setPage(null)} accessibilityLabel={t('articleActions.back')}>
            <Ionicons name={isRTL ? 'arrow-forward' : 'arrow-back'} size={22} color={colors.text} />
          </TouchableOpacity>
        )}
        <Text style={[ui.screenTitle, styles.headerTitle]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
          {page ? pageTitles[page] : t('tab.settings')}
        </Text>
      </View>

      <ScrollView
        ref={scrollRef}
        key={page || 'list'}
        style={styles.content}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        // A result takes the first tap while the keyboard is up, and
        // scrolling the results puts the keyboard away
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        <FindContext.Provider value={findContext}>
          <View ref={pageContentRef} collapsable={false}>
            {page ? pages[page]() : renderList()}
          </View>
        </FindContext.Provider>
      </ScrollView>

      {/* Default Language Picker Modal */}
      <Modal
        visible={showLangPicker}
        animationType="slide"
        transparent={true}
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={() => {
          setShowLangPicker(false);
          setLangSearchQuery('');
        }}
      >
        <View style={styles.modalOverlay}>
          <DragSheet
            onClose={() => {
              setShowLangPicker(false);
              setLangSearchQuery('');
            }}
            style={[ui.sheet, styles.modalContainer, sheetPadding]}
          >
            {renderSheetHeader(t('settings.defaultTranslateLangTitle'), () => {
              setShowLangPicker(false);
              setLangSearchQuery('');
            })}

            <View style={styles.modalSearchContainer}>
              <Ionicons name="search" size={18} color={colors.textSecondary} />
              <TextInput
                style={styles.modalSearchInput}
                placeholder={t('settings.searchLanguagesPlaceholder')}
                placeholderTextColor={colors.textSecondary}
                value={langSearchQuery}
                onChangeText={setLangSearchQuery}
                autoCapitalize="none"
                autoCorrect={false}
              />
              {langSearchQuery.length > 0 && (
                <TouchableOpacity onPress={() => setLangSearchQuery('')}>
                  <Ionicons name="close-circle" size={18} color={colors.textSecondary} />
                </TouchableOpacity>
              )}
            </View>

            <FlatList
              data={pickerLanguages}
              keyExtractor={(item) => item.code}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={[styles.langItem, item.code === targetLangCode && styles.choiceSelected]}
                  onPress={() => handleChangeDefaultLang(item.code)}
                >
                  <Text style={[ui.body, styles.flexText, item.code === targetLangCode && styles.choiceTitleSelected]}>
                    {item.displayName}
                  </Text>
                  {item.code === targetLangCode && (
                    <Ionicons name="checkmark" size={20} color={colors.mainInk} />
                  )}
                </TouchableOpacity>
              )}
              showsVerticalScrollIndicator={false}
              style={styles.langList}
            />
          </DragSheet>
        </View>
      </Modal>

      {/* App Language Picker Modal */}
      <Modal
        visible={showAppLangPicker}
        animationType="slide"
        transparent={true}
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={() => setShowAppLangPicker(false)}
      >
        <View style={styles.modalOverlay}>
          <DragSheet onClose={() => setShowAppLangPicker(false)} style={[ui.sheet, styles.modalContainer, sheetPadding]}>
            {renderSheetHeader(t('language.pickerTitle'), () => setShowAppLangPicker(false))}

            <FlatList
              data={APP_LANGUAGES}
              keyExtractor={(item) => item.code}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={[styles.langItem, item.code === language && styles.choiceSelected]}
                  onPress={() => handleChangeAppLanguage(item.code)}
                >
                  <Text style={[ui.body, styles.flexText, item.code === language && styles.choiceTitleSelected]}>
                    {item.nativeLabel}{item.code !== 'en' ? `  ·  ${item.englishLabel}` : ''}
                  </Text>
                  {item.code === language && (
                    <Ionicons name="checkmark" size={20} color={colors.mainInk} />
                  )}
                </TouchableOpacity>
              )}
              showsVerticalScrollIndicator={false}
              style={styles.langList}
            />
          </DragSheet>
        </View>
      </Modal>

      {/* Downloaded Models Manager Modal */}
      <Modal
        visible={showModelManager}
        animationType="slide"
        transparent={true}
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={() => {
          setShowModelManager(false);
          setModelSearchQuery('');
        }}
      >
        <View style={styles.modalOverlay}>
          <DragSheet
            onClose={() => {
              setShowModelManager(false);
              setModelSearchQuery('');
            }}
            style={[ui.sheet, styles.modalContainer, sheetPadding]}
          >
            {renderSheetHeader(t('settings.offlineModelsTitle'), () => {
              setShowModelManager(false);
              setModelSearchQuery('');
            })}

            <View style={styles.modalSearchContainer}>
              <Ionicons name="search" size={18} color={colors.textSecondary} />
              <TextInput
                style={styles.modalSearchInput}
                placeholder={t('settings.searchLanguagesPlaceholder')}
                placeholderTextColor={colors.textSecondary}
                value={modelSearchQuery}
                onChangeText={setModelSearchQuery}
                autoCapitalize="none"
                autoCorrect={false}
              />
              {modelSearchQuery.length > 0 && (
                <TouchableOpacity onPress={() => setModelSearchQuery('')}>
                  <Ionicons name="close-circle" size={18} color={colors.textSecondary} />
                </TouchableOpacity>
              )}
            </View>

            {loadingModels ? (
              <View style={styles.modelLoadingContainer}>
                <ActivityIndicator size="large" color={colors.mainInk} />
                <Text style={[ui.secondary, styles.modelLoadingText]}>{t('settings.checkingModels')}</Text>
              </View>
            ) : (
              <FlatList
                data={modelSearchQuery.trim()
                  ? allModels.filter(m => m.displayName.toLowerCase().includes(modelSearchQuery.toLowerCase()) || m.code.includes(modelSearchQuery.toLowerCase()))
                  : [...allModels.filter(m => m.downloaded), ...allModels.filter(m => !m.downloaded)]
                }
                keyExtractor={(item) => item.code}
                renderItem={({ item }) => (
                  <View style={styles.modelItem}>
                    <View style={styles.modelItemInfo}>
                      <Ionicons
                        name={item.downloaded ? 'checkmark-circle' : 'cloud-download-outline'}
                        size={20}
                        color={item.downloaded ? colors.success : colors.textSecondary}
                      />
                      <Text style={[ui.body, styles.flexText, item.downloaded && styles.modelItemDownloaded]}>{item.displayName}</Text>
                    </View>
                    {downloadingModel === item.code ? (
                      <ActivityIndicator size="small" color={colors.mainInk} />
                    ) : item.downloaded ? (
                      <TouchableOpacity
                        onPress={() => handleDeleteModel(item)}
                        style={styles.modelActionButton}
                      >
                        <Ionicons name="trash-outline" size={18} color={colors.error} />
                      </TouchableOpacity>
                    ) : (
                      <TouchableOpacity
                        onPress={() => handleDownloadModel(item)}
                        style={styles.modelActionButton}
                      >
                        <Ionicons name="download-outline" size={18} color={colors.mainInk} />
                      </TouchableOpacity>
                    )}
                  </View>
                )}
                showsVerticalScrollIndicator={false}
                style={styles.langList}
                ListHeaderComponent={
                  <View style={styles.modelListHeader}>
                    <Text style={ui.rowTitle}>
                      {downloadedModels.length === 1
                        ? t('settings.modelsDownloadedOne', { count: formatNumber(downloadedModels.length) })
                        : t('settings.modelsDownloadedOther', { count: formatNumber(downloadedModels.length) })}
                    </Text>
                    <Text style={[ui.secondary, styles.hint]}>
                      {t('settings.modelsDownloadedSubtext')}
                    </Text>
                  </View>
                }
              />
            )}
          </DragSheet>
        </View>
      </Modal>

      {/* Translation Mode Picker Modal */}
      <Modal
        visible={showTranslationModePicker}
        animationType="fade"
        transparent={true}
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={() => setShowTranslationModePicker(false)}
      >
        <View style={styles.modalOverlay}>
          <DragSheet onClose={() => setShowTranslationModePicker(false)} style={[ui.sheet, styles.modalContainer, styles.modalContainerShort, sheetPadding]}>
            {renderSheetHeader(t('settings.translationMode'), () => setShowTranslationModePicker(false))}

            {[
              { mode: TRANSLATION_MODES.AUTO, icon: 'sync-outline', title: t('settings.translationModeAutoTitle'), description: t('settings.translationModeAutoLong') },
              { mode: TRANSLATION_MODES.ONLINE, icon: 'cloud-outline', title: t('settings.translationModeOnlineTitle'), description: t('settings.translationModeOnlineLong') },
              { mode: TRANSLATION_MODES.OFFLINE, icon: 'phone-portrait-outline', title: t('settings.translationModeOfflineTitle'), description: t('settings.translationModeOfflineLong') },
            ].map((option) => renderChoice({
              key: option.mode,
              icon: option.icon,
              title: option.title,
              description: option.description,
              selected: translationMode === option.mode,
              onPress: () => handleSelectTranslationMode(option.mode),
            }))}
          </DragSheet>
        </View>
      </Modal>

      {/* Article Age Filter Picker Modal */}
      <Modal
        visible={showArticleAgePicker}
        animationType="fade"
        transparent={true}
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={() => setShowArticleAgePicker(false)}
      >
        <View style={styles.modalOverlay}>
          <DragSheet onClose={() => setShowArticleAgePicker(false)} style={[ui.sheet, styles.modalContainer, styles.modalContainerShort, sheetPadding]}>
            {renderSheetHeader(t('settings.articleAgeFilter'), () => setShowArticleAgePicker(false))}

            <Text style={[ui.secondary, styles.modalDescription]}>
              {t('settings.articleAgeFilterModalDesc')}
            </Text>

            {articleAgeOptions.map((option) => renderChoice({
              key: option.value,
              icon: option.value === 0 ? 'infinite-outline' : 'time-outline',
              title: option.label,
              selected: maxArticleAge === option.value,
              onPress: () => {
                updateMaxArticleAge(option.value);
                setShowArticleAgePicker(false);
              },
            }))}
          </DragSheet>
        </View>
      </Modal>

      {/* Auto-Scroll Delay Picker Modal */}
      <Modal
        visible={showAutoScrollDelayPicker}
        animationType="fade"
        transparent={true}
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={() => setShowAutoScrollDelayPicker(false)}
      >
        <View style={styles.modalOverlay}>
          <DragSheet onClose={() => setShowAutoScrollDelayPicker(false)} style={[ui.sheet, styles.modalContainer, styles.modalContainerShort, sheetPadding]}>
            {renderSheetHeader(t('settings.autoScrollDelay'), () => setShowAutoScrollDelayPicker(false))}

            {[3, 5, 10, 15].map((seconds) => renderChoice({
              key: seconds,
              icon: 'timer-outline',
              title: t('settings.autoScrollDelayValue', { count: formatNumber(seconds) }),
              selected: autoScrollDelay === seconds,
              onPress: () => {
                updateAutoScrollDelay(seconds);
                setShowAutoScrollDelayPicker(false);
              },
            }))}
          </DragSheet>
        </View>
      </Modal>

      {/* Reading Font Picker Modal */}
      <Modal
        visible={showFontPicker}
        animationType="fade"
        transparent={true}
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={() => setShowFontPicker(false)}
      >
        <View style={styles.modalOverlay}>
          <DragSheet onClose={() => setShowFontPicker(false)} style={[ui.sheet, styles.modalContainer, styles.modalContainerTall, sheetPadding]}>
            {renderSheetHeader(t('settings.readingFont'), () => setShowFontPicker(false))}
            <ScrollView>
              {/* Each font shows itself: its name and a preview in it */}
              {READING_FONTS.map((font) => renderChoice({
                key: font.key,
                icon: 'text-outline',
                title: font.label || t(font.labelKey),
                // Not Inter, so a weight applies: semi-bold in the font itself
                titleStyle: [readingFontStyle(font.key), styles.fontTitle],
                selectedTitleStyle: styles.choiceInk,
                description: t('settings.fontPreview'),
                descriptionStyle: readingFontStyle(font.key),
                numberOfLines: 1,
                selected: readingFont === font.key,
                onPress: () => {
                  updateReadingFont(font.key);
                  setShowFontPicker(false);
                },
              }))}
            </ScrollView>
          </DragSheet>
        </View>
      </Modal>

      {/* Widget Theme Picker Modal */}
      <Modal
        visible={showWidgetThemePicker}
        animationType="fade"
        transparent={true}
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={() => setShowWidgetThemePicker(false)}
      >
        <View style={styles.modalOverlay}>
          <DragSheet onClose={() => setShowWidgetThemePicker(false)} style={[ui.sheet, styles.modalContainer, styles.modalContainerShort, sheetPadding]}>
            {renderSheetHeader(t('settings.widgetTheme'), () => setShowWidgetThemePicker(false))}

            {[
              { value: 'app', label: t('settings.widgetThemeApp'), desc: t('settings.widgetThemeAppDesc'), icon: 'phone-portrait-outline' },
              { value: 'light', label: t('settings.widgetThemeLight'), desc: t('settings.widgetThemeLightDesc'), icon: 'sunny-outline' },
              { value: 'dark', label: t('settings.widgetThemeDark'), desc: t('settings.widgetThemeDarkDesc'), icon: 'moon-outline' },
            ].map((option) => renderChoice({
              key: option.value,
              icon: option.icon,
              title: option.label,
              description: option.desc,
              selected: widgetTheme === option.value,
              onPress: () => handleWidgetThemeChange(option.value),
            }))}
          </DragSheet>
        </View>
      </Modal>

      {/* What the widget shows: every article, the unread ones or the saved ones */}
      <Modal
        visible={showWidgetSourcePicker}
        animationType="fade"
        transparent={true}
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={() => setShowWidgetSourcePicker(false)}
      >
        <View style={styles.modalOverlay}>
          <DragSheet onClose={() => setShowWidgetSourcePicker(false)} style={[ui.sheet, styles.modalContainer, styles.modalContainerShort, sheetPadding]}>
            {renderSheetHeader(t('settings.widgetArticles'), () => setShowWidgetSourcePicker(false))}
            {[
              { value: 'all', label: t('settings.widgetArticlesAll'), desc: t('settings.widgetArticlesAllDesc'), icon: 'newspaper-outline' },
              { value: 'unread', label: t('settings.widgetArticlesUnread'), desc: t('settings.widgetArticlesUnreadDesc'), icon: 'mail-unread-outline' },
              { value: 'saved', label: t('settings.widgetArticlesSaved'), desc: t('settings.widgetArticlesSavedDesc'), icon: 'bookmark-outline' },
            ].map((option) => renderChoice({
              key: option.value,
              icon: option.icon,
              title: option.label,
              description: option.desc,
              selected: widgetSource === option.value,
              onPress: () => {
                updateWidgetSource(option.value);
                setShowWidgetSourcePicker(false);
              },
            }))}
          </DragSheet>
        </View>
      </Modal>

      {/* Which feed the widget's articles come from: all of them, or one */}
      <Modal
        visible={showWidgetFeedPicker}
        animationType="fade"
        transparent={true}
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={() => setShowWidgetFeedPicker(false)}
      >
        <View style={styles.modalOverlay}>
          <DragSheet onClose={() => setShowWidgetFeedPicker(false)} style={[ui.sheet, styles.modalContainer, styles.modalContainerTall, sheetPadding]}>
            {renderSheetHeader(t('settings.widgetFeed'), () => setShowWidgetFeedPicker(false))}
            <ScrollView>
              {renderChoice({
                key: 'all',
                icon: 'albums-outline',
                title: t('settings.widgetFeedAll'),
                selected: !widgetFeed,
                onPress: () => {
                  updateWidgetFeedUrl(null);
                  setShowWidgetFeedPicker(false);
                },
              })}
              {[...feeds]
                .sort((a, b) => (a.title || a.url).localeCompare(b.title || b.url))
                .map((feed) => renderChoice({
                  key: feed.url,
                  icon: feed.isHidden ? 'eye-off-outline' : 'newspaper-outline',
                  title: feed.title || feed.url,
                  numberOfLines: 1,
                  selected: widgetFeed?.url === feed.url,
                  onPress: () => {
                    updateWidgetFeedUrl(feed.url);
                    setShowWidgetFeedPicker(false);
                  },
                }))}
            </ScrollView>
          </DragSheet>
        </View>
      </Modal>

      {/* How long each article stays when the widget's slideshow plays */}
      <Modal
        visible={showWidgetSpeedPicker}
        animationType="fade"
        transparent={true}
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={() => setShowWidgetSpeedPicker(false)}
      >
        <View style={styles.modalOverlay}>
          <DragSheet onClose={() => setShowWidgetSpeedPicker(false)} style={[ui.sheet, styles.modalContainer, styles.modalContainerShort, sheetPadding]}>
            {renderSheetHeader(t('settings.widgetSlideshow'), () => setShowWidgetSpeedPicker(false))}
            {WIDGET_SLIDE_SECONDS.map((seconds) => renderChoice({
              key: seconds,
              icon: 'timer-outline',
              title: slideSecondsLabel(seconds),
              selected: widgetSlideSeconds === seconds,
              onPress: () => handleWidgetSlideSecondsChange(seconds),
            }))}
          </DragSheet>
        </View>
      </Modal>

      {/* What a swipe right or a swipe left on an article does */}
      <Modal
        visible={swipePicker !== null}
        animationType="fade"
        transparent={true}
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={() => setSwipePicker(null)}
      >
        <View style={styles.modalOverlay}>
          <DragSheet onClose={() => setSwipePicker(null)} style={[ui.sheet, styles.modalContainer, styles.modalContainerTall, sheetPadding]}>
            {renderSheetHeader(swipePicker === 'left' ? t('settings.swipeLeft') : t('settings.swipeRight'), () => setSwipePicker(null))}
            <ScrollView>
              {SWIPE_ACTIONS.map((action) => renderChoice({
                key: action,
                icon: SWIPE_ACTION_INFO[action].icon,
                title: t(SWIPE_ACTION_INFO[action].titleKey),
                description: t(SWIPE_ACTION_INFO[action].descKey),
                selected: (swipePicker === 'left' ? swipeLeftAction : swipeRightAction) === action,
                onPress: () => {
                  if (swipePicker === 'left') updateSwipeLeftAction(action); else updateSwipeRightAction(action);
                  setSwipePicker(null);
                },
              }))}
            </ScrollView>
          </DragSheet>
        </View>
      </Modal>

      {/* Restore: the automatic backups, newest first, then choosing a file */}
      <Modal
        visible={showRestoreSheet}
        animationType="slide"
        transparent={true}
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={() => setShowRestoreSheet(false)}
      >
        <View style={styles.modalOverlay}>
          <DragSheet onClose={() => setShowRestoreSheet(false)} style={[ui.sheet, styles.modalContainer, styles.modalContainerTall, sheetPadding]}>
            {renderSheetHeader(t('settings.restoreData'), () => setShowRestoreSheet(false))}
            <Text style={[ui.sectionTitle, styles.sheetSection]}>{t('backup.automaticBackups')}</Text>
            <ScrollView>
              {automaticBackups.map((entry) => renderChoice({
                key: entry.uri,
                icon: 'time-outline',
                title: formatBackupDate(entry.createdAt),
                description: entry.folder ? folderNameOf(entry.folder) : t('backup.folderAppStorage'),
                selected: false,
                onPress: () => restoreFromAutomatic(entry),
              }))}
              {renderChoice({
                key: 'file',
                icon: 'folder-open-outline',
                title: t('backup.chooseFile'),
                selected: false,
                onPress: pickBackupFile,
              })}
            </ScrollView>
          </DragSheet>
        </View>
      </Modal>

      <CustomAlert
        visible={alertConfig.visible}
        title={alertConfig.title}
        message={alertConfig.message}
        icon={alertConfig.icon}
        buttons={alertConfig.buttons}
        onDismiss={() => setAlertConfig(prev => ({ ...prev, visible: false }))}
      />

      {/* While a backup file is made or read */}
      {busy && (
        <View style={styles.busyOverlay}>
          <View style={[ui.dialog, styles.busyBox]}>
            <ActivityIndicator size="large" color={colors.mainInk} />
          </View>
        </View>
      )}
    </SafeAreaView>
  );
}

// A page opening at one of its rows (findContext in SettingsScreen)
const FindContext = createContext(null);

// A row a page can open at. Once the page has laid it out, it measures its
// place on the page, and the page scrolls there. For a search result it glows
// in the main tint for a moment, behind its text, so the eye finds it.
function Findable({ id, children }) {
  const find = useContext(FindContext);
  const { theme } = useTheme();
  const ref = useRef(null);
  const laidOut = useRef(false);
  const handled = useRef(null);
  const glow = useRef(new Animated.Value(0)).current;
  const [glowing, setGlowing] = useState(false);
  const request = id && find?.request?.id === id ? find.request : null;

  const locate = useCallback(() => {
    const content = find?.contentRef.current;
    if (!request || handled.current === request || !ref.current || !content) return;
    handled.current = request;
    ref.current.measureLayout(
      content,
      (x, y) => {
        find.arrive(request, y);
        if (!request.glow) return;
        setGlowing(true);
        glow.setValue(0);
        Animated.sequence([
          Animated.timing(glow, { toValue: 1, duration: 250, useNativeDriver: true }),
          Animated.delay(1200),
          Animated.timing(glow, { toValue: 0, duration: 700, useNativeDriver: true }),
        ]).start(() => setGlowing(false));
      },
      () => find.arrive(request, null)
    );
  }, [find, request, glow]);

  // A row that was on screen before the request measures on the next frame;
  // a new one waits for its first layout
  useEffect(() => {
    if (!request || !laidOut.current) return undefined;
    const frame = requestAnimationFrame(locate);
    return () => cancelAnimationFrame(frame);
  }, [request, locate]);

  const onLayout = () => {
    laidOut.current = true;
    locate();
  };

  if (!id) return children;
  return (
    <View ref={ref} collapsable={false} onLayout={onLayout}>
      {glowing && (
        <Animated.View
          pointerEvents="none"
          style={[findStyles.glow, { backgroundColor: theme.colors.mainTint, opacity: glow }]}
        />
      )}
      {children}
    </View>
  );
}

const findStyles = StyleSheet.create({
  // Across the row and a little into the card's sides, rounded inside its corners
  glow: { position: 'absolute', top: 2, bottom: 2, left: -8, right: -8, borderRadius: 12 },
});

// A row of a card in Settings: a title, a line under it, and an optional
// control or icon at the end. The card draws the hairlines between rows. A
// search finds it by findId.
function SettingItem({ title, tag, description, onPress, rightElement, findId }) {
  const ui = useUi();
  const { isRTL } = useTranslation();
  const styles = useStyles(isRTL);
  return (
    <Findable id={findId}>
      <TouchableOpacity style={styles.settingItem} onPress={onPress} disabled={!onPress} activeOpacity={0.7}>
        <View style={styles.flexText}>
          {tag ? (
            // A small tag beside the name, in the accent colors (a sibling's sale)
            <View style={styles.titleWithTag}>
              <Text style={ui.rowTitle}>{title}</Text>
              <Text style={styles.tag}>{tag}</Text>
            </View>
          ) : (
            <Text style={ui.rowTitle}>{title}</Text>
          )}
          {!!description && <Text style={[ui.secondary, styles.hint]}>{description}</Text>}
        </View>
        {rightElement}
      </TouchableOpacity>
    </Findable>
  );
}

// The testers card: the thanks as its title, then one name per line
function TesterItem({ children, isNote = false }) {
  const ui = useUi();
  const { isRTL } = useTranslation();
  const styles = useStyles(isRTL);
  return (
    <View style={isNote ? styles.testersNote : styles.testerItem}>
      <Text style={isNote ? ui.title : ui.body}>{children}</Text>
    </View>
  );
}

// Built once per theme and direction. FeedWell lays out right to left per
// component, so rows reverse themselves in RTL.
const useStyles = makeStyles(({ colors: c }, isRTL) => {
  const row = isRTL ? 'row-reverse' : 'row';
  const textAlign = isRTL ? 'right' : 'left';
  return {
    header: {
      flexDirection: row,
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: 16,
      paddingTop: 8,
      paddingBottom: 4,
    },
    headerTitle: {
      flex: 1,
    },
    // The list's rows: an icon circle, the category and a line of what is set
    categoryRow: {
      flexDirection: row,
      alignItems: 'center',
      gap: 12,
      paddingVertical: 11,
      minHeight: 62,
    },
    group: {
      marginTop: 12,
    },
    // The search above the list, drawn like the Feeds and Saved searches
    searchField: {
      flexDirection: row,
      alignItems: 'center',
      gap: 8,
      marginBottom: 12,
      paddingHorizontal: 16,
      minHeight: 48,
      backgroundColor: c.surface,
      borderRadius: RADIUS.round,
      borderWidth: 1,
      borderColor: c.border,
    },
    searchInput: {
      ...TYPE.body,
      flex: 1,
      fontSize: 15,
      color: c.text,
      paddingVertical: 8,
      textAlign,
      writingDirection: isRTL ? 'rtl' : 'ltr',
    },
    searchEmpty: {
      textAlign: 'center',
      paddingVertical: 24,
    },
    sheetSection: {
      paddingHorizontal: 20,
      paddingTop: 4,
      paddingBottom: 4,
    },
    busyOverlay: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: c.overlay,
      alignItems: 'center',
      justifyContent: 'center',
    },
    busyBox: {
      padding: 24,
    },
    content: {
      flex: 1,
    },
    scrollContent: {
      paddingHorizontal: 16,
      paddingTop: 8,
      paddingBottom: 24,
    },
    flexText: {
      flex: 1,
    },
    // A name with a small tag beside it, like −50% (the family page's minitag)
    titleWithTag: {
      flexDirection: row,
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: 6,
    },
    tag: {
      fontFamily: FONT.bold,
      fontSize: 11,
      color: c.accentInk,
      backgroundColor: c.accentTint,
      borderRadius: RADIUS.round,
      paddingHorizontal: 7,
      paddingVertical: 1,
      overflow: 'hidden',
    },
    hint: {
      marginTop: 2,
    },
    // A row: a control beside its name
    settingItem: {
      flexDirection: row,
      alignItems: 'center',
      gap: 12,
      paddingVertical: 12,
      minHeight: 56,
    },
    // A block: a control under its name (the color rows, the sliders)
    block: {
      paddingVertical: 14,
    },
    cuesChoice: {
      marginTop: 12,
    },
    // Two rows of the five colors. Each name sits on one line under its
    // swatch, a little wider than its column so a long name stays whole.
    swatchRow: {
      flexDirection: row,
      justifyContent: 'space-between',
      marginTop: 12,
    },
    swatchItem: {
      flex: 1,
      alignItems: 'center',
    },
    // The selected swatch has a ring in the text color
    swatchRing: {
      width: 44,
      height: 44,
      borderRadius: 22,
      borderWidth: 2,
      borderColor: 'transparent',
      alignItems: 'center',
      justifyContent: 'center',
    },
    swatchRingSelected: {
      borderColor: c.text,
    },
    swatch: {
      width: 32,
      height: 32,
      borderRadius: 16,
    },
    swatchName: {
      ...TYPE.small,
      color: c.textSecondary,
      marginTop: 4,
      marginHorizontal: -8,
      textAlign: 'center',
    },
    swatchNameSelected: {
      fontFamily: FONT.semiBold,
      color: c.text,
    },
    sliderHeader: {
      flexDirection: row,
      alignItems: 'center',
      gap: 12,
      marginBottom: 4,
    },
    sliderValue: {
      ...TYPE.secondary,
      ...TYPE.count,
      color: c.textSecondary,
    },
    sliderValueMain: {
      fontSize: 14.5,
      color: c.mainInk,
    },
    slider: {
      width: '100%',
      height: 40,
    },
    sliderEnds: {
      flexDirection: row,
      justifyContent: 'space-between',
    },
    testersCard: {
      paddingHorizontal: 16,
      paddingVertical: 14,
      gap: 6,
    },
    testersNote: {
      marginBottom: 4,
    },
    testerItem: {
      paddingVertical: 1,
    },
    footer: {
      paddingHorizontal: 16,
      paddingTop: 24,
      paddingBottom: 16,
    },
    footerText: {
      textAlign: 'center',
      lineHeight: 19,
    },
    copyrightText: {
      textAlign: 'center',
      marginTop: 12,
    },
    // Sheets: over a 40% scrim, rising from the bottom
    modalOverlay: {
      flex: 1,
      backgroundColor: c.overlay,
      justifyContent: 'flex-end',
    },
    modalContainer: {
      height: '75%',
    },
    modalContainerShort: {
      height: 'auto',
      maxHeight: '60%',
    },
    modalContainerTall: {
      height: 'auto',
      maxHeight: '75%',
    },
    modalHeader: {
      flexDirection: row,
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: 20,
      paddingTop: 12,
      paddingBottom: 8,
    },
    modalCloseButton: {
      width: 36,
      height: 36,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
    },
    modalDescription: {
      paddingHorizontal: 20,
      paddingBottom: 8,
    },
    // A round search field on the sheet, with a hairline
    modalSearchContainer: {
      flexDirection: row,
      alignItems: 'center',
      gap: 8,
      marginHorizontal: 16,
      marginTop: 4,
      marginBottom: 8,
      paddingHorizontal: 16,
      minHeight: 44,
      backgroundColor: c.surface,
      borderRadius: RADIUS.round,
      borderWidth: 1,
      borderColor: c.border,
    },
    modalSearchInput: {
      ...TYPE.body,
      flex: 1,
      color: c.text,
      paddingVertical: 8,
      textAlign,
    },
    langList: {
      flex: 1,
    },
    langItem: {
      flexDirection: row,
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: 20,
      paddingVertical: 14,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.border,
    },
    // The choice in use: the main tint, its name in main ink
    choiceSelected: {
      backgroundColor: c.mainTint,
    },
    choiceTitleSelected: {
      fontFamily: FONT.semiBold,
      color: c.mainInk,
    },
    choiceInk: {
      color: c.mainInk,
    },
    fontTitle: {
      fontWeight: '600',
    },
    modelLoadingContainer: {
      alignItems: 'center',
      padding: 40,
    },
    modelLoadingText: {
      marginTop: 16,
    },
    modelItem: {
      flexDirection: row,
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: 20,
      paddingVertical: 12,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.border,
    },
    modelItemInfo: {
      flex: 1,
      flexDirection: row,
      alignItems: 'center',
      gap: 10,
    },
    modelItemDownloaded: {
      fontFamily: FONT.semiBold,
    },
    modelListHeader: {
      paddingHorizontal: 20,
      paddingTop: 4,
      paddingBottom: 12,
    },
    modelActionButton: {
      padding: 8,
    },
    modeItem: {
      flexDirection: row,
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: 20,
      paddingVertical: 14,
    },
    modeItemContent: {
      flexDirection: row,
      alignItems: 'center',
      flex: 1,
      gap: 14,
    },
    modeItemDesc: {
      marginTop: 2,
    },
  };
});
