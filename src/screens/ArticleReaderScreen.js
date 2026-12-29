import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import * as Speech from 'expo-speech';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  TouchableOpacity,
  Share,
  Platform,
  Image,
  Linking,
  Modal,
  FlatList,
  TextInput,
  Animated,
  KeyboardAvoidingView,
  BackHandler,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useTheme, makeStyles } from '../context/ThemeContext';
import { FONT, TYPE, RADIUS, titleSpacing } from '../theme/type';
import { withAlpha } from '../theme/palette';
import { useTranslation } from '../context/LanguageContext';
import { formatLocalizedDate } from '../utils/formatDate';
import { useAppSettings } from '../context/AppSettingsContext';
import { useFeed } from '../context/FeedContext';
import { useNotes } from '../context/NotesContext';
import { useReadLater } from '../context/ReadLaterContext';
import { useAmbientSound } from '../context/AmbientSoundContext';
import { cleanHtmlContent, extractArticleContent } from '../utils/rssParser';
import { extractWithReadability, parseReadabilityContent } from '../utils/readabilityService';
import { detectLanguage, getTextDirection, getTextAlignment, getLanguageName } from '../utils/languageDetection';
import SafeScreen from '../components/SafeScreen';
import ArticleImage from '../components/ArticleImage';
import ErrorBoundary from '../components/ErrorBoundary';
import CustomAlert from '../components/CustomAlert';
import { DragSheet, SheetDragArea } from '../components/DragSheet';
import { useAutoScroll } from '../hooks/useAutoScroll';
import { useKeepScreenAwake } from '../hooks/useKeepScreenAwake';
import { readingFontStyle } from '../config/readingFonts';
import {
  translateText,
  identifyLanguage,
  loadTargetLanguage,
  saveTargetLanguage,
  loadTranslationMode,
  getDisplayName,
  AVAILABLE_LANGUAGES,
  TRANSLATION_MODES,
  getPopularLanguages,
} from '../utils/translationService';

// Map short ISO-639 codes to full BCP-47 locales for TTS engine compatibility
const TTS_LOCALE_MAP = {
  'fa': 'fa-IR', 'ar': 'ar-SA', 'he': 'he-IL', 'ur': 'ur-PK',
  'zh': 'zh-CN', 'ja': 'ja-JP', 'ko': 'ko-KR', 'hi': 'hi-IN',
  'bn': 'bn-BD', 'pt': 'pt-BR', 'en': 'en-US', 'es': 'es-ES',
  'fr': 'fr-FR', 'de': 'de-DE', 'it': 'it-IT', 'ru': 'ru-RU',
  'tr': 'tr-TR', 'nl': 'nl-NL', 'pl': 'pl-PL', 'sv': 'sv-SE',
  'da': 'da-DK', 'nb': 'nb-NO', 'fi': 'fi-FI', 'el': 'el-GR',
  'cs': 'cs-CZ', 'ro': 'ro-RO', 'hu': 'hu-HU', 'th': 'th-TH',
  'vi': 'vi-VN', 'id': 'id-ID', 'ms': 'ms-MY', 'uk': 'uk-UA',
};

// Strip HTML remnants and entities for clean TTS input
function cleanTextForTTS(text) {
  if (!text) return '';
  let t = text.replace(/<[^>]+>/g, '');
  t = t.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
       .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, ' ');
  t = t.replace(/\s+/g, ' ').trim();
  return t;
}

// Main component wrapped with error boundary
function ArticleReaderScreenContent({ route, navigation }) {
  const { 
    article: passedArticle, 
    articleLink, 
    articleTitle = 'Loading…', 
    articleFeedName = '', 
    articlePubDate = '',
    currentFilter = 'all', 
    currentSortOrder = 'newest' 
  } = route.params;
  const { theme } = useTheme();
  const { t, isRTL: appRTL, formatNumber, language } = useTranslation();
  const styles = useReaderStyles(appRTL);
  const insets = useSafeAreaInsets();
  const { showImages, showBookmarkIndicators, speechRate, readerHeaderActions, updateReaderHeaderActions, autoScrollEnabled, autoScrollDelay, autoScrollSpeed, keepAwakeEnabled, readingFont, autoTranslate } = useAppSettings();
  const { markArticleRead, articles: allArticles } = useFeed();
  
  // Resolve article from deep link if needed
  const article = passedArticle || (articleLink ? allArticles.find(a => a.link === articleLink || a.url === articleLink || a.links?.[0]?.url === articleLink) : null)
    || (articleLink ? { 
        title: articleTitle, 
        link: articleLink, 
        url: articleLink, 
        pubDate: articlePubDate,
        feedTitle: articleFeedName,
        links: [{ url: articleLink }], 
        content: '' 
      } : { title: t('reader.articleNotFound'), link: '', links: [], content: '', feedTitle: '' });
  
  const { getNote, setNote, hasNote } = useNotes();
  const { addToReadLater, removeFromReadLater, updateReadLaterArticle, isInReadLater } = useReadLater();
  const { setShowPlaylist: openSoundPlaylist, isPlaying: isSoundPlaying } = useAmbientSound();
  const [fullContent, setFullContent] = useState(null);
  const [contentBlocks, setContentBlocks] = useState(null); // Readability content blocks (text + images)
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [languageInfo, setLanguageInfo] = useState(null);
  const [htmlLangCode, setHtmlLangCode] = useState(null); // From <html lang="xx">
  const [showScrollToTop, setShowScrollToTop] = useState(false);
  const scrollViewRef = useRef(null);

  // Bookmark state
  const [hasBookmark, setHasBookmark] = useState(false);
  const [bookmarkScrollPercent, setBookmarkScrollPercent] = useState(null);
  const currentScrollY = useRef(0);
  const contentHeightRef = useRef(0);
  const viewportHeightRef = useRef(0);
  const hasAutoScrolled = useRef(false);
  // Auto-scroll defers to a pending reading-position restore, but only briefly:
  // after this moment it stops waiting so auto-scroll can't be blocked forever.
  const bookmarkBlockUntilRef = useRef(0);
  const userInteractedRef = useRef(false); // user grabbed the scroll — stop auto-restoring
  const bookmarkSettleTimer = useRef(null); // debounce until content height stops growing
  const bookmarkFlashAnim = useRef(new Animated.Value(0)).current;
  const [contentReady, setContentReady] = useState(false);
  const [measuredContentHeight, setMeasuredContentHeight] = useState(0);

  // Custom alert state
  const [alertConfig, setAlertConfig] = useState({ visible: false, title: '', message: '', icon: null, buttons: [] });

  // Translation state
  const [isTranslated, setIsTranslated] = useState(false);
  const [translatedContent, setTranslatedContent] = useState(null);
  const [translatedTitle, setTranslatedTitle] = useState(null);
  const [translating, setTranslating] = useState(false);
  const [translationProgress, setTranslationProgress] = useState('');
  const [showLanguagePicker, setShowLanguagePicker] = useState(false);
  const [targetLangCode, setTargetLangCode] = useState('en');
  const [targetLangLoaded, setTargetLangLoaded] = useState(false); // true once the real saved target is loaded (not the 'en' placeholder)
  const [detectedSourceLang, setDetectedSourceLang] = useState(null); // BCP-47 code
  const [languageSearchQuery, setLanguageSearchQuery] = useState('');
  const [translationMode, setTranslationMode] = useState(TRANSLATION_MODES.AUTO);
  const [translationMethod, setTranslationMethod] = useState(null); // 'online' | 'offline' | 'none'

  // Notes state
  const [showNotesModal, setShowNotesModal] = useState(false);
  const [noteText, setNoteText] = useState('');
  const articleNote = getNote(article?.id);

  // Overflow menu state
  const [showOverflowMenu, setShowOverflowMenu] = useState(false);

  // Highlighting state (saved articles only): persisted paragraph indices +
  // whether highlight mode (tap-a-paragraph-to-toggle) is active.
  const [highlights, setHighlights] = useState(article?.highlights || []);
  const [highlightMode, setHighlightMode] = useState(false);

  // TTS state
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [ttsCurrentIndex, setTtsCurrentIndex] = useState(-1); // -1 = inactive, 0 = title, 1+ = body paragraph
  const ttsParagraphsRef = useRef([]);
  const ttsBodyOffsetRef = useRef(1);
  const speakNextRef = useRef(null);
  const ttsLangRef = useRef(null);
  const articleContentYRef = useRef(0);
  const paragraphYRef = useRef({});
  const titleYRef = useRef(0);

  // Stop TTS on unmount or when content/translation changes
  useEffect(() => {
    return () => { Speech.stop(); };
  }, []);

  // Stop TTS when translation is toggled
  useEffect(() => {
    if (isSpeaking) {
      Speech.stop();
      setIsSpeaking(false);
      setTtsCurrentIndex(-1);
    }
  }, [isTranslated]);

  // Ref-based speak function to avoid stale closures in recursive callbacks
  useEffect(() => {
    speakNextRef.current = (index) => {
      const paras = ttsParagraphsRef.current;
      if (index >= paras.length) {
        setIsSpeaking(false);
        setTtsCurrentIndex(-1);
        return;
      }
      setTtsCurrentIndex(index);

      // Auto-scroll to current paragraph
      let targetY;
      if (index === 0 && ttsBodyOffsetRef.current > 0) {
        targetY = titleYRef.current;
      } else {
        const bodyIdx = index - ttsBodyOffsetRef.current;
        targetY = articleContentYRef.current + (paragraphYRef.current[bodyIdx] || 0);
      }
      if (scrollViewRef.current && targetY > 0) {
        scrollViewRef.current.scrollTo({ y: Math.max(0, targetY - 80), animated: true });
      }

      const cleanText = cleanTextForTTS(paras[index]);
      if (!cleanText) {
        // Skip empty paragraphs
        speakNextRef.current?.(index + 1);
        return;
      }
      Speech.speak(cleanText, {
        language: ttsLangRef.current,
        rate: speechRate,
        onDone: () => speakNextRef.current?.(index + 1),
        onStopped: () => { setIsSpeaking(false); setTtsCurrentIndex(-1); },
        onError: () => speakNextRef.current?.(index + 1),
      });
    };
  }, [speechRate]);

  // TTS handlers
  const handleReadAloud = useCallback(async () => {
    if (isSpeaking) {
      Speech.stop();
      setIsSpeaking(false);
      setTtsCurrentIndex(-1);
      return;
    }
    const useTranslated = isTranslated && translatedContent;
    const title = useTranslated ? (translatedTitle || article.title) : article.title;
    const body = useTranslated ? translatedContent : fullContent;
    if (!body?.trim()) return;

    const bodyParagraphs = body.split(/\n\n+/).filter(p => p.trim());
    const hasTitle = !!title?.trim();
    ttsBodyOffsetRef.current = hasTitle ? 1 : 0;
    const allParagraphs = hasTitle ? [title, ...bodyParagraphs] : bodyParagraphs;
    ttsParagraphsRef.current = allParagraphs;

    // Resolve language to full BCP-47 locale
    // Priority: translated target > high-confidence detection > HTML lang > feed language > low-confidence detection
    let rawLang;
    if (useTranslated) {
      rawLang = targetLangCode;
    } else if (languageInfo?.code && languageInfo.code !== 'en' && languageInfo.confidence >= 0.7) {
      // High-confidence non-English detection from content
      rawLang = languageInfo.code;
    } else if (htmlLangCode && htmlLangCode !== 'en') {
      // HTML <html lang="xx"> attribute (very reliable)
      rawLang = htmlLangCode;
    } else if (article.feedLanguage) {
      // RSS feed <language> metadata
      rawLang = article.feedLanguage.split('-')[0].toLowerCase();
    } else if (languageInfo?.code) {
      // Fallback to any detection result (including low-confidence English)
      rawLang = languageInfo.code;
    } else if (htmlLangCode) {
      // HTML lang even if English
      rawLang = htmlLangCode;
    }
    ttsLangRef.current = rawLang ? (TTS_LOCALE_MAP[rawLang] || rawLang) : undefined;
    console.log('TTS language resolved:', { rawLang, locale: ttsLangRef.current, htmlLang: htmlLangCode, feedLang: article.feedLanguage, detected: languageInfo?.code, confidence: languageInfo?.confidence });

    setIsSpeaking(true);
    speakNextRef.current?.(0);
  }, [isSpeaking, isTranslated, translatedTitle, translatedContent, article.title, fullContent, languageInfo, targetLangCode, htmlLangCode, article.feedLanguage]);

  const handleStopSpeech = useCallback(() => {
    Speech.stop();
    setIsSpeaking(false);
    setTtsCurrentIndex(-1);
  }, []);

  // Save article handler (replaces SaveButton component)
  const [isSaving, setIsSaving] = useState(false);
  const isSaved = isInReadLater(article?.id);
  const handleSaveArticle = useCallback(async () => {
    if (isSaved) {
      removeFromReadLater(article.id);
    } else {
      try {
        setIsSaving(true);
        let enhanced = { ...article, offlineContent: article.content || article.description || '', offlineCached: false, cachedAt: new Date().toISOString() };
        if (article.url) {
          try {
            const res = await fetch(article.url);
            if (res.ok) {
              const html = await res.text();
              // Try Readability first for offline content
              let offlineText = '';
              try {
                const readResult = extractWithReadability(html, article.url);
                if (readResult && readResult.textContent && readResult.textContent.length > 200) {
                  offlineText = readResult.textContent;
                }
              } catch (e) { /* fall through to regex */ }
              if (!offlineText) {
                offlineText = cleanHtmlContent(extractArticleContent(html));
              }
              enhanced = { ...enhanced, offlineContent: offlineText || enhanced.offlineContent, offlineCached: true };
            }
          } catch (e) { /* use existing content */ }
        }
        // Persist an already-loaded translation so it survives offline.
        if (translatedContent) {
          enhanced.cachedTranslation = {
            targetLangCode,
            translatedTitle: translatedTitle || null,
            translatedContent,
            method: translationMethod || 'online',
            sourceLangCode: detectedSourceLang || null,
            cachedAt: new Date().toISOString(),
            showTranslated: isTranslated,
          };
        }
        addToReadLater(enhanced);
      } finally {
        setIsSaving(false);
      }
    }
  }, [isSaved, article, addToReadLater, removeFromReadLater, translatedContent, translationMethod, translatedTitle, targetLangCode, detectedSourceLang, isTranslated]);

  // Check if article language matches target translation language
  const isSameLanguage = useMemo(() => {
    if (!languageInfo || !languageInfo.code || languageInfo.confidence < 0.6) return false;
    return languageInfo.code === targetLangCode;
  }, [languageInfo, targetLangCode]);

  // Bookmark storage key
  const bookmarkKey = `reading_bookmark_${article.id}`;

  // Load bookmark on mount
  useEffect(() => {
    const loadBookmark = async () => {
      try {
        const saved = await AsyncStorage.getItem(bookmarkKey);
        if (saved) {
          const data = JSON.parse(saved);
          setHasBookmark(true);
          setBookmarkScrollPercent(data.scrollPercent);
        } else {
          // No bookmark for this article — clear any leftover state from a
          // previously viewed article (this screen instance can be reused when
          // navigating between articles without remounting).
          setHasBookmark(false);
          setBookmarkScrollPercent(null);
        }
      } catch (e) {
        console.warn('Failed to load bookmark:', e);
      }
    };
    loadBookmark();
  }, [bookmarkKey]);

  // Restore the saved reading position once the content height has settled.
  // On long / image-heavy articles the ScrollView's content height keeps growing
  // as images load, so scrolling immediately lands short ("stops in the middle").
  // We debounce until the height stops changing, then scroll once to the final spot.
  const tryRestoreBookmark = useCallback(() => {
    if (bookmarkScrollPercent == null || hasAutoScrolled.current || userInteractedRef.current || loading) return;
    const vH = viewportHeightRef.current;
    const cH = contentHeightRef.current;
    if (vH <= 0 || cH <= vH) return;
    // (Re)arm the settle timer: every content-size change pushes it back, so it
    // only fires once the layout has been stable for a beat (final height).
    if (bookmarkSettleTimer.current) clearTimeout(bookmarkSettleTimer.current);
    bookmarkSettleTimer.current = setTimeout(() => {
      bookmarkSettleTimer.current = null;
      // Re-check guards: the user may have grabbed the scroll while we waited.
      if (hasAutoScrolled.current || userInteractedRef.current) return;
      const finalVH = viewportHeightRef.current;
      const finalCH = contentHeightRef.current;
      if (finalVH <= 0 || finalCH <= finalVH) return;
      hasAutoScrolled.current = true;
      // scrollPercent is the center of the viewport as a fraction of content height
      const targetY = Math.max(0, bookmarkScrollPercent * finalCH - finalVH / 2);
      scrollViewRef.current?.scrollTo({ y: targetY, animated: true });
      Animated.sequence([
        Animated.timing(bookmarkFlashAnim, { toValue: 1, duration: 300, useNativeDriver: true }),
        Animated.delay(1500),
        Animated.timing(bookmarkFlashAnim, { toValue: 0, duration: 500, useNativeDriver: true }),
      ]).start();
    }, 500);
  }, [bookmarkScrollPercent, loading, bookmarkFlashAnim]);

  const handleContentSizeChange = useCallback((w, h) => {
    contentHeightRef.current = h;
    setMeasuredContentHeight(h);
    if (h > 0 && viewportHeightRef.current > 0) {
      setContentReady(true);
    }
    // Content grew (e.g. an image loaded) — keep waiting for it to settle.
    tryRestoreBookmark();
  }, [tryRestoreBookmark]);

  // Re-attempt the restore whenever its inputs become available (bookmark loaded
  // from storage, fetch finished, viewport/content first measured).
  useEffect(() => {
    tryRestoreBookmark();
  }, [bookmarkScrollPercent, loading, contentReady, tryRestoreBookmark]);

  // Cancel any pending restore when leaving the screen.
  useEffect(() => {
    return () => {
      if (bookmarkSettleTimer.current) clearTimeout(bookmarkSettleTimer.current);
    };
  }, []);

  const handleScrollViewLayout = useCallback((event) => {
    viewportHeightRef.current = event.nativeEvent.layout.height;
    if (contentHeightRef.current > 0 && event.nativeEvent.layout.height > 0) {
      setContentReady(true);
    }
    tryRestoreBookmark();
  }, [tryRestoreBookmark]);

  // Auto-scroll (same Settings > Auto-Scroll option as the feed list): drifts
  // the article down after the idle delay. Held back while content is still
  // loading, while a bookmark restore is pending (it would fight the animated
  // jump), and while TTS reads (TTS follows its highlighted paragraph itself).
  const autoScroll = useAutoScroll({
    enabled: autoScrollEnabled,
    delaySeconds: autoScrollDelay,
    speedPercent: autoScrollSpeed,
    getOffset: () => currentScrollY.current,
    getMaxOffset: () => Math.max(0, contentHeightRef.current - viewportHeightRef.current),
    scrollTo: (y) => scrollViewRef.current?.scrollTo({ y, animated: false }),
    isBlocked: () =>
      loading || !contentReady || isSpeaking ||
      (bookmarkScrollPercent != null && !hasAutoScrolled.current && !userInteractedRef.current
        && Date.now() < bookmarkBlockUntilRef.current),
  });

  // Keep the screen on while auto-scrolling an article.
  useKeepScreenAwake(autoScrollEnabled && keepAwakeEnabled, 'feedwell-reader');

  useFocusEffect(
    useCallback(
      () => {
        if (!loading && contentReady && !isSpeaking) {
          autoScroll.arm();
        } else {
          autoScroll.pause();
        }
        return autoScroll.pause;
      },
      [loading, contentReady, isSpeaking, translating, isTranslated, autoScrollEnabled, autoScrollDelay, autoScrollSpeed, autoScroll.arm, autoScroll.pause]
    )
  );

  const saveBookmark = useCallback(async () => {
    const cH = contentHeightRef.current;
    const vH = viewportHeightRef.current;
    if (cH <= vH) return;
    // Store the center of the viewport as a fraction of total content height
    const centerY = currentScrollY.current + vH / 2;
    const scrollPercent = Math.min(Math.max(centerY / cH, 0), 1);
    try {
      await AsyncStorage.setItem(bookmarkKey, JSON.stringify({
        scrollPercent,
        timestamp: Date.now(),
      }));
      setHasBookmark(true);
      setBookmarkScrollPercent(scrollPercent);
      // Flash animation
      Animated.sequence([
        Animated.timing(bookmarkFlashAnim, { toValue: 1, duration: 300, useNativeDriver: true }),
        Animated.delay(1000),
        Animated.timing(bookmarkFlashAnim, { toValue: 0, duration: 500, useNativeDriver: true }),
      ]).start();
    } catch (e) {
      console.warn('Failed to save bookmark:', e);
    }
  }, [bookmarkKey, bookmarkFlashAnim]);

  const removeBookmark = useCallback(async () => {
    try {
      await AsyncStorage.removeItem(bookmarkKey);
      setHasBookmark(false);
      setBookmarkScrollPercent(null);
    } catch (e) {
      console.warn('Failed to remove bookmark:', e);
    }
  }, [bookmarkKey]);

  const handleBookmarkPress = useCallback(() => {
    if (hasBookmark) {
      setAlertConfig({
        visible: true,
        title: t('reader.bookmarkDialogTitle'),
        message: t('reader.bookmarkDialogMessage'),
        icon: 'bookmark',
        buttons: [
          { text: t('reader.updatePosition'), onPress: saveBookmark },
          { text: t('reader.removeBookmark'), onPress: removeBookmark, style: 'destructive' },
          { text: t('common.cancel'), style: 'cancel' },
        ],
      });
    } else {
      saveBookmark();
    }
  }, [hasBookmark, saveBookmark, removeBookmark]);

  const handleIndicatorPress = useCallback(() => {
    setAlertConfig({
      visible: true,
      title: t('reader.bookmarkDialogTitle'),
      message: t('reader.removeBookmarkConfirm'),
      icon: 'bookmark',
      buttons: [
        { text: t('reader.removeBookmark'), onPress: removeBookmark, style: 'destructive' },
        { text: t('common.cancel'), style: 'cancel' },
      ],
    });
  }, [removeBookmark]);

  const handleAimLinePress = useCallback(() => {
    if (hasBookmark && bookmarkScrollPercent != null && viewportHeightRef.current > 0) {
      const cH = contentHeightRef.current;
      const vH = viewportHeightRef.current;
      const savedY = bookmarkScrollPercent * cH;
      const aimY = currentScrollY.current + (vH / 2);
      
      // If the aim line and saved bookmark overlap (within ~40px)
      if (Math.abs(savedY - aimY) < 40) {
        handleIndicatorPress();
        return;
      }
    }
    saveBookmark();
  }, [hasBookmark, bookmarkScrollPercent, handleIndicatorPress, saveBookmark]);

  // Compute the Y position of the saved bookmark inside the ScrollView content
  const bookmarkLineY = useMemo(() => {
    if (!hasBookmark || bookmarkScrollPercent == null || measuredContentHeight === 0) return null;
    return bookmarkScrollPercent * measuredContentHeight;
  }, [hasBookmark, bookmarkScrollPercent, measuredContentHeight]);

  // Determine text direction for bookmark indicator positioning
  const isRTL = languageInfo?.isRTL || false;

  // Split content into paragraphs for rendering and TTS tracking
  const paragraphs = useMemo(() => {
    if (!fullContent) return [];
    return fullContent.split(/\n\n+/).filter(p => p.trim());
  }, [fullContent]);

  const translatedParagraphs = useMemo(() => {
    if (!translatedContent) return [];
    return translatedContent.split(/\n\n+/).filter(p => p.trim());
  }, [translatedContent]);

  // Build image position map from Readability content blocks
  // Maps paragraph index → image block to render before that paragraph
  const imagePositions = useMemo(() => {
    if (!contentBlocks || contentBlocks.length === 0) return new Map();
    const positions = new Map();
    let textParaCount = 0;
    for (const block of contentBlocks) {
      if (block.type === 'image') {
        // Place image before the next text paragraph
        if (!positions.has(textParaCount)) {
          positions.set(textParaCount, []);
        }
        positions.get(textParaCount).push(block);
      } else {
        const paras = block.content.split(/\n\n+/).filter(p => p.trim());
        textParaCount += paras.length;
      }
    }
    return positions;
  }, [contentBlocks]);

  // Load saved target language and translation mode on mount
  useEffect(() => {
    // Both at once: targetLangLoaded gates every automatic translation, and it
    // must not open before the saved mode is known (it defaults to Auto, which
    // would go online for someone who chose Offline only).
    Promise.all([loadTargetLanguage(), loadTranslationMode()]).then(([code, mode]) => {
      setTranslationMode(mode);
      setTargetLangCode(code);
      setTargetLangLoaded(true);
    });
  }, []);

  // Restore a previously cached translation for saved articles so it can be
  // re-read without translating again. Only applies when the cached target
  // language matches the user's current target language. Gated on targetLangLoaded
  // so we never match against the initial 'en' placeholder before the real target
  // language has been read from storage. If the user was viewing the article
  // translated last time (showTranslated), reopen it translated.
  useEffect(() => {
    if (!targetLangLoaded) return;
    const cached = article?.cachedTranslation;
    if (cached && cached.translatedContent && cached.targetLangCode === targetLangCode) {
      setTranslatedTitle(cached.translatedTitle || null);
      setTranslatedContent(cached.translatedContent);
      setTranslationMethod(cached.method || 'online');
      if (cached.sourceLangCode) setDetectedSourceLang(cached.sourceLangCode);
      if (cached.showTranslated !== false) setIsTranslated(true);
    }
  }, [article?.id, targetLangCode, targetLangLoaded]);

  // Quality upgrade: if a saved article's cached translation was made with the
  // OFFLINE model, silently re-translate it ONLINE when internet is available and
  // replace the cache (and the displayed text) with the higher-quality version.
  const upgradeAttemptedRef = useRef(false);
  useEffect(() => {
    const cached = article?.cachedTranslation;
    if (
      !targetLangLoaded || loading || upgradeAttemptedRef.current ||
      translationMode === TRANSLATION_MODES.OFFLINE ||
      !cached || cached.method !== 'offline' ||
      cached.targetLangCode !== targetLangCode ||
      !fullContent || !article?.id || !isInReadLater(article.id)
    ) return;
    upgradeAttemptedRef.current = true;
    (async () => {
      try {
        const src = cached.sourceLangCode || detectedSourceLang || languageInfo?.code || 'auto';
        const titleResult = await translateText(article.title, src, targetLangCode, null, TRANSLATION_MODES.ONLINE);
        const contentResult = await translateText(fullContent, src, targetLangCode, null, TRANSLATION_MODES.ONLINE);
        if (contentResult.method !== 'online' || !contentResult.text) return;
        setTranslatedTitle(titleResult.text || null);
        setTranslatedContent(contentResult.text);
        setTranslationMethod('online');
        updateReadLaterArticle(article.id, {
          cachedTranslation: {
            ...cached,
            translatedTitle: titleResult.text || null,
            translatedContent: contentResult.text,
            method: 'online',
            cachedAt: new Date().toISOString(),
          },
        });
      } catch (e) {
        // No internet or online endpoint unavailable — keep the offline version.
        console.log('Online upgrade of cached translation skipped:', e?.message);
      }
    })();
  }, [article?.id, targetLangCode, targetLangLoaded, loading, fullContent, translationMode]);

  // Track if we've already marked this article as read
  const hasMarkedReadRef = useRef(false);

  useEffect(() => {
    // Reset bookmark-restore + translation-upgrade + highlight state for the newly opened article.
    hasAutoScrolled.current = false;
    userInteractedRef.current = false;
    upgradeAttemptedRef.current = false;
    // Give the restore ~12s to happen; after that auto-scroll stops waiting.
    bookmarkBlockUntilRef.current = Date.now() + 12000;
    setHighlights(article?.highlights || []);
    setHighlightMode(false);
    if (bookmarkSettleTimer.current) {
      clearTimeout(bookmarkSettleTimer.current);
      bookmarkSettleTimer.current = null;
    }
    fetchFullArticle();

    // Cleanup function
    return () => {
      hasMarkedReadRef.current = false;
    };
  }, [article?.id ?? article?.link]);

  // Mark article as read when the screen is viewed - only once
  useEffect(() => {
    if (article && article.id && !hasMarkedReadRef.current) {
      hasMarkedReadRef.current = true;
      console.log('ArticleReaderScreen: Marking article as read:', article.id);
      markArticleRead(article.id, currentFilter, currentSortOrder);
    }
  }, [article?.id]); // Only depend on article.id, not the whole object or markArticleRead

  const fetchFullArticle = async () => {
    try {
      setLoading(true);
      setError(null);

      // Check if we have offline content available
      if (article.offlineCached && article.offlineContent) {
        console.log('Using cached offline content');
        setFullContent(article.offlineContent);
        
        // Detect language for offline content
        if (article.offlineContent) {
          const detection = detectLanguage(article.offlineContent);
          setLanguageInfo({
            code: detection.code,
            language: detection.code,
            isRTL: detection.isRTL,
            confidence: detection.confidence,
            name: getLanguageName(detection.code)
          });
        }
        setLoading(false);
        return;
      }

      // Start with RSS content for non-cached articles
      let content = article.content || article.description || '';
      
      // Always try to fetch full article content since RSS summaries are often short
      try {
        const response = await fetch(article.url);
        if (response.ok) {
          const html = await response.text();
          
          // Extract lang attribute from <html lang="xx"> tag
          const langMatch = html.match(/<html[^>]*\slang\s*=\s*["']([^"']+)["']/i);
          if (langMatch) {
            setHtmlLangCode(langMatch[1].split('-')[0].toLowerCase());
          }
          
          // Try Mozilla Readability first (best quality extraction)
          let readabilitySuccess = false;
          try {
            const readabilityResult = extractWithReadability(html, article.url);
            if (readabilityResult && readabilityResult.textContent && readabilityResult.textContent.length > 200) {
              // Parse content blocks (text + images interleaved)
              const blocks = parseReadabilityContent(readabilityResult.content);
              if (blocks.length > 0) {
                setContentBlocks(blocks);
                // Build plain text from text blocks for TTS/translation/language detection
                const plainText = blocks
                  .filter(b => b.type === 'text')
                  .map(b => b.content)
                  .join('\n\n');
                content = plainText || readabilityResult.textContent;
              } else {
                content = readabilityResult.textContent;
              }
              readabilitySuccess = true;
              console.log('Using Readability content, length:', content.length, 'blocks:', blocks.length);
            }
          } catch (readabilityError) {
            console.log('Readability failed, falling back to regex extraction:', readabilityError.message);
          }
          
          // Fallback: regex-based extraction if Readability failed
          if (!readabilitySuccess) {
            const articleContent = extractArticleContent(html);
            const isValidContent = articleContent.length > 200 && 
                                  !articleContent.includes('contain-intrinsic-size') &&
                                  !articleContent.includes('background-color:var') &&
                                  !articleContent.includes('webkit-text-decoration') &&
                                  !articleContent.includes('z-index:') &&
                                  !articleContent.includes('position:relative') &&
                                  !articleContent.includes('display:block') &&
                                  !articleContent.includes('font-size:var') &&
                                  !articleContent.includes('padding:var');
            
            if (isValidContent && articleContent.length > content.length) {
              content = articleContent;
              console.log('Using regex extracted content, length:', articleContent.length);
            } else {
              console.log('Regex extraction failed or content too short, using RSS content');
            }
          }
        }
      } catch (fetchError) {
        console.log('Could not fetch full article, using RSS content:', fetchError.message);
      }
      
      // If we still have very short content, show a message
      if (content.length < 50) {
        content = content + '\n\n' + t('reader.contentUnavailableInline');
      }
      
      setFullContent(content);
      
      // Detect language and RTL for the content
      if (content) {
        const detection = detectLanguage(content);
        setLanguageInfo(detection);
        console.log('Language detection:', {
          language: detection.code,
          isRTL: detection.isRTL,
          confidence: detection.confidence,
          name: getLanguageName(detection.code)
        });
      }
    } catch (err) {
      console.error('Error loading article:', err);
      setError(t('reader.loadErrorMessage'));
      // Fallback to RSS content
      setFullContent(article.content || article.description || '');
    } finally {
      setLoading(false);
    }
  };

  // Persist whether the user wants this saved article shown translated, so the
  // next visit reopens it the same way.
  const persistShowTranslated = useCallback((show) => {
    if (!article?.id || !isInReadLater(article.id)) return;
    const cached = article?.cachedTranslation;
    if (cached && cached.translatedContent) {
      updateReadLaterArticle(article.id, { cachedTranslation: { ...cached, showTranslated: show } });
    }
  }, [article, isInReadLater, updateReadLaterArticle]);

  // options.auto: started by the Auto-Translate setting rather than a tap. Auto
  // runs never toggle a translation off and never raise alerts. (A tap passes the
  // press event here, which has no auto field.)
  const handleTranslate = async (options) => {
    const auto = options?.auto === true;
    // If already translated, toggle back to original
    if (isTranslated) {
      if (auto) return;
      setIsTranslated(false);
      persistShowTranslated(false);
      return;
    }

    // If we already have a translation cached, show it
    if (translatedContent) {
      setIsTranslated(true);
      persistShowTranslated(true);
      return;
    }

    const contentToTranslate = fullContent;
    if (!contentToTranslate || contentToTranslate.length === 0) return;

    setTranslating(true);
    setTranslationProgress(t('reader.progressDetecting'));

    try {
      // Step 1: Detect source language (returns BCP-47 code)
      let sourceLangCode = detectedSourceLang;
      if (!sourceLangCode) {
        const identified = await identifyLanguage(contentToTranslate, translationMode);
        if (identified) {
          sourceLangCode = identified;
          setDetectedSourceLang(identified);
        } else {
          // Fallback to our local detection
          sourceLangCode = languageInfo?.code || 'en';
          setDetectedSourceLang(sourceLangCode);
        }
      }

      // Check if source and target are the same
      if (sourceLangCode === targetLangCode) {
        if (auto) {
          setTranslating(false);
          setTranslationProgress('');
          return;
        }
        setAlertConfig({
          visible: true,
          title: t('reader.sameLanguageTitle'),
          message: t('reader.sameLanguageMessage', { language: getDisplayName(sourceLangCode) }),
          icon: 'language-outline',
          buttons: [
            { text: t('reader.changeLanguage'), onPress: () => setShowLanguagePicker(true) },
            { text: t('common.cancel'), style: 'cancel' },
          ],
        });
        setTranslating(false);
        setTranslationProgress('');
        return;
      }

      // Step 2: Translate title
      setTranslationProgress(t('reader.progressTranslatingTitle'));
      const titleResult = await translateText(
        article.title,
        sourceLangCode,
        targetLangCode,
        setTranslationProgress,
        translationMode
      );
      setTranslatedTitle(titleResult.text);

      // Step 3: Translate content
      const contentResult = await translateText(
        contentToTranslate,
        sourceLangCode,
        targetLangCode,
        setTranslationProgress,
        translationMode
      );

      setTranslatedContent(contentResult.text);
      setTranslationMethod(contentResult.method);
      setIsTranslated(true);

      // Cache the translation onto the saved article so it can be read again
      // (even offline) without re-translating. Offline-made translations are
      // cached too and get silently upgraded to online quality later.
      if (isInReadLater(article.id)) {
        updateReadLaterArticle(article.id, {
          cachedTranslation: {
            targetLangCode,
            translatedTitle: titleResult.text || null,
            translatedContent: contentResult.text,
            method: contentResult.method,
            sourceLangCode: sourceLangCode || null,
            cachedAt: new Date().toISOString(),
            showTranslated: true,
          },
        });
      }
    } catch (error) {
      // Log the technical detail; show the user only the localized friendly message.
      console.error('Translation error:', error);
      if (auto) return; // the finally block still clears the progress state
      setAlertConfig({
        visible: true,
        title: t('reader.translationFailedTitle'),
        message: t('reader.translationFailedMessage'),
        icon: 'alert-circle-outline',
        buttons: [{ text: t('common.ok') }],
      });
    } finally {
      setTranslating(false);
      setTranslationProgress('');
    }
  };

  // Auto-Translate: once the article has loaded, translate it into the default
  // language without a tap. One attempt per article. A saved translation for this
  // language is left to the restore effect above, so an article the reader
  // switched back to the original stays in the original.
  const autoTranslateTriedRef = useRef(false);
  useEffect(() => { autoTranslateTriedRef.current = false; }, [article?.id]);
  useEffect(() => {
    if (!autoTranslate || autoTranslateTriedRef.current) return;
    if (!targetLangLoaded || loading || !contentReady || !fullContent) return;
    if (isTranslated || translatedContent || translating || isSameLanguage) return;
    if (article?.cachedTranslation?.targetLangCode === targetLangCode) return;
    autoTranslateTriedRef.current = true;
    handleTranslate({ auto: true });
  }, [autoTranslate, targetLangLoaded, loading, contentReady, fullContent, isTranslated,
      translatedContent, translating, isSameLanguage, targetLangCode, article?.cachedTranslation]);

  const handleChangeTargetLanguage = async (langCode) => {
    setTargetLangCode(langCode);
    await saveTargetLanguage(langCode);
    setShowLanguagePicker(false);
    // Clear cached translation so it re-translates with new language
    setTranslatedContent(null);
    setTranslatedTitle(null);
    setIsTranslated(false);
    setLanguageSearchQuery('');
  };

  // Filtered languages for the picker
  const filteredLanguages = useMemo(() => {
    if (!languageSearchQuery.trim()) {
      // Show popular first, then the rest
      const popular = getPopularLanguages();
      const popularCodes = new Set(popular.map(l => l.code));
      const rest = AVAILABLE_LANGUAGES.filter(l => !popularCodes.has(l.code));
      return [...popular, ...rest];
    }
    const q = languageSearchQuery.toLowerCase();
    return AVAILABLE_LANGUAGES.filter(
      lang => lang.displayName.toLowerCase().includes(q) || lang.code.includes(q)
    );
  }, [languageSearchQuery]);

  const handleShare = async () => {
    try {
      const shareOptions = {
        message: Platform.OS === 'ios'
          ? `📰 ${t('reader.sharedVia')}\n\n${article.title}`
          : `📰 ${t('reader.sharedVia')}\n\n${article.title}\n\n${article.url}`,
        url: Platform.OS === 'ios' ? article.url : undefined,
        title: article.title,
      };
      
      await Share.share(shareOptions);
    } catch (error) {
      console.error('Error sharing:', error);
    }
  };

  const handleOpenBrowser = async () => {
    try {
      const supported = await Linking.canOpenURL(article.url);
      if (supported) {
        await Linking.openURL(article.url);
      } else {
        console.error('Cannot open URL:', article.url);
      }
    } catch (error) {
      console.error('Error opening browser:', error);
    }
  };

  // Back from an article always lands on the list it was opened from, skipping
  // the preview screen. It must pop, never navigate(): since React Navigation 7,
  // navigate('FeedList') pushes a second list on top of the article instead of
  // returning to the first one, so Back on that list reopened the article and
  // the stack grew with every article read.
  const handleBackNavigation = useCallback(() => {
    const stackState = navigation.getState?.();
    const listName = ['FeedList', 'ReadLaterList'].find((name) => stackState?.routeNames?.includes(name));

    if (listName) {
      // popToTop also clears anything a corrupted stack left below this article.
      if (stackState.routes?.[0]?.name === listName) {
        navigation.popToTop();
      } else {
        // Opened from Home, so the stack holds no list yet: swap the reader for it.
        navigation.popTo(listName);
      }
      return true;
    }

    if (navigation.canGoBack()) {
      navigation.goBack();
      return true;
    }

    navigation.navigate('Feeds', { screen: 'FeedList', pop: true });
    return true;
  }, [navigation]);

  useFocusEffect(
    useCallback(() => {
      const onHardwareBackPress = () => handleBackNavigation();
      const subscription = BackHandler.addEventListener('hardwareBackPress', onHardwareBackPress);
      return () => subscription.remove();
    }, [handleBackNavigation])
  );

  // Toggle a paragraph highlight (persisted on the saved article).
  const toggleHighlight = useCallback((index) => {
    if (!article?.id || !isInReadLater(article.id)) return;
    setHighlights((prev) => {
      const next = prev.includes(index) ? prev.filter((i) => i !== index) : [...prev, index];
      updateReadLaterArticle(article.id, { highlights: next });
      return next;
    });
  }, [article?.id, isInReadLater, updateReadLaterArticle]);

  const handleHighlightAction = useCallback(() => {
    if (!isSaved) {
      setAlertConfig({
        visible: true,
        title: t('reader.actionHighlight'),
        message: t('reader.highlightNeedsSaved'),
        icon: 'color-wand-outline',
        buttons: [{ text: t('common.ok') }],
      });
      return;
    }
    setShowOverflowMenu(false);
    setHighlightMode((m) => !m);
  }, [isSaved, t]);

  // All reader actions definition (order defines overflow menu order)
  // MUST be placed after all handler definitions to avoid undefined references
  const MAX_PINNED = 4;
  const allActions = useMemo(() => [
    {
      id: 'bookmark',
      label: t('reader.actionBookmark'),
      shortLabel: t('reader.actionBookmarkShort'),
      icon: hasBookmark ? 'bookmark' : 'bookmark-outline',
      color: hasBookmark ? theme.colors.mainInk : theme.colors.text,
      onPress: handleBookmarkPress,
    },
    {
      id: 'translate',
      label: t('reader.actionTranslate'),
      shortLabel: t('reader.actionTranslateShort'),
      icon: isTranslated ? 'swap-horizontal' : 'language-outline',
      color: isTranslated ? theme.colors.mainInk : theme.colors.text,
      onPress: isSameLanguage ? () => setShowLanguagePicker(true) : handleTranslate,
      onLongPress: () => setShowLanguagePicker(true),
      disabled: translating,
      loading: translating,
    },
    {
      id: 'readAloud',
      label: t('reader.actionReadAloud'),
      shortLabel: t('reader.actionReadAloudShort'),
      icon: isSpeaking ? 'volume-high' : 'volume-high-outline',
      color: isSpeaking ? theme.colors.mainInk : theme.colors.text,
      onPress: handleReadAloud,
    },
    {
      id: 'browser',
      label: t('reader.actionOpenInBrowser'),
      shortLabel: t('reader.actionOpenInBrowserShort'),
      icon: 'globe-outline',
      color: theme.colors.text,
      onPress: handleOpenBrowser,
    },
    {
      id: 'save',
      label: isSaved ? t('reader.actionUnsave') : t('reader.actionSaveForLater'),
      shortLabel: isSaved ? t('reader.actionUnsaveShort') : t('reader.actionSaveShort'),
      icon: isSaved ? 'save' : 'save-outline',
      color: isSaved ? theme.colors.mainInk : theme.colors.text,
      onPress: handleSaveArticle,
      loading: isSaving,
    },
    {
      id: 'notes',
      label: t('reader.actionNotes'),
      shortLabel: t('reader.actionNotesShort'),
      icon: hasNote(article?.id) ? 'document-text' : 'document-text-outline',
      color: hasNote(article?.id) ? theme.colors.mainInk : theme.colors.text,
      onPress: () => { setNoteText(articleNote ? articleNote.text : ''); setShowNotesModal(true); },
    },
    {
      id: 'highlight',
      label: t('reader.actionHighlight'),
      shortLabel: t('reader.actionHighlightShort'),
      icon: highlightMode ? 'color-wand' : 'color-wand-outline',
      color: highlightMode ? theme.colors.mainInk : theme.colors.text,
      onPress: handleHighlightAction,
    },
    {
      id: 'share',
      label: t('reader.actionShare'),
      shortLabel: t('reader.actionShareShort'),
      icon: 'share-outline',
      color: theme.colors.text,
      onPress: handleShare,
    },
    {
      id: 'sounds',
      label: t('reader.actionAmbientSounds'),
      shortLabel: t('reader.actionAmbientSoundsShort'),
      icon: isSoundPlaying ? 'musical-notes' : 'musical-notes-outline',
      color: isSoundPlaying ? theme.colors.mainInk : theme.colors.text,
      onPress: () => openSoundPlaylist(true),
    },
  ], [hasBookmark, isTranslated, isSameLanguage, translating, isSpeaking, isSaved, isSaving, isSoundPlaying, highlightMode, article?.id, articleNote, theme.colors, t, handleBookmarkPress, handleTranslate, handleReadAloud, handleOpenBrowser, handleSaveArticle, handleShare, handleHighlightAction, openSoundPlaylist]);

  const pinnedActions = useMemo(() => {
    return readerHeaderActions
      .map(id => allActions.find(a => a.id === id))
      .filter(Boolean)
      .slice(0, MAX_PINNED);
  }, [readerHeaderActions, allActions]);

  const overflowActions = useMemo(() => {
    return allActions.filter(a => !readerHeaderActions.includes(a.id));
  }, [readerHeaderActions, allActions]);

  const togglePinAction = useCallback((actionId) => {
    const isPinned = readerHeaderActions.includes(actionId);
    let next;
    if (isPinned) {
      next = readerHeaderActions.filter(id => id !== actionId);
    } else {
      if (readerHeaderActions.length >= MAX_PINNED) return;
      next = [...readerHeaderActions, actionId];
    }
    updateReaderHeaderActions(next);
  }, [readerHeaderActions, updateReaderHeaderActions]);

  const handleScroll = (event) => {
    const offsetY = event.nativeEvent.contentOffset.y;
    currentScrollY.current = offsetY;
    // Show button when user scrolls down more than 200 pixels
    setShowScrollToTop(offsetY > 200);
  };

  const handleScrollBeginDrag = useCallback(() => {
    // The user took over scrolling — don't yank them back to the bookmark.
    userInteractedRef.current = true;
    if (bookmarkSettleTimer.current) {
      clearTimeout(bookmarkSettleTimer.current);
      bookmarkSettleTimer.current = null;
    }
  }, []);

  const handleScrollToTop = () => {
    scrollViewRef.current?.scrollTo({ y: 0, animated: true });
  };

  const formatDate = (dateString) => formatLocalizedDate(dateString, language, formatNumber, {
    withYear: true,
    withTime: true,
    localeOptions: { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' },
  });

  // Settings > Reading Font for the paragraphs. 'system' keeps the long-standing
  // default, Georgia on iOS and serif on Android.
  const articleFont = useMemo(
    () => (readingFont === 'system'
      ? { fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif' }
      : readingFontStyle(readingFont)),
    [readingFont]
  );

  return (
    <SafeScreen style={styles.container}>
      <View style={[styles.header, { flexDirection: appRTL ? 'row-reverse' : 'row' }]}>
        <TouchableOpacity
          style={styles.headerButton}
          onPress={handleBackNavigation}
        >
          <Ionicons name={appRTL ? 'arrow-forward' : 'arrow-back'} size={24} color={theme.colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('reader.headerTitle')}</Text>
        <View style={[styles.headerActions, { flexDirection: appRTL ? 'row-reverse' : 'row' }]}>
          {pinnedActions.map(action => (
            <TouchableOpacity
              key={action.id}
              style={styles.headerButton}
              onPress={action.onPress}
              onLongPress={action.onLongPress}
              disabled={action.disabled}
            >
              {action.loading ? (
                <ActivityIndicator size="small" color={theme.colors.text} />
              ) : (
                <Ionicons name={action.icon} size={20} color={action.color} />
              )}
              <Text style={[styles.headerButtonLabel, { color: action.color }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{action.shortLabel}</Text>
            </TouchableOpacity>
          ))}
          <TouchableOpacity
            style={styles.headerButton}
            onPress={() => setShowOverflowMenu(true)}
          >
            <Ionicons name="ellipsis-vertical" size={20} color={theme.colors.text} />
            <Text style={[styles.headerButtonLabel, { color: theme.colors.textSecondary }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{t('reader.more')}</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <ScrollView 
        ref={scrollViewRef}
        style={styles.content} 
        showsVerticalScrollIndicator={false}
        onScroll={handleScroll}
        onScrollBeginDrag={(e) => { handleScrollBeginDrag(e); autoScroll.onScrollBeginDrag(); }}
        scrollEventThrottle={16}
        onContentSizeChange={handleContentSizeChange}
        onLayout={handleScrollViewLayout}
        onTouchStart={autoScroll.onTouchStart}
        onTouchMove={autoScroll.onTouchMove}
        onTouchEnd={autoScroll.onTouchEnd}
        onScrollEndDrag={autoScroll.onScrollEndDrag}
        onMomentumScrollEnd={autoScroll.onMomentumScrollEnd}
        onTouchCancel={autoScroll.onTouchCancel}
      >
        <View style={styles.contentInner}>
        <View style={styles.articleHeader}>
          <Text selectable={true} style={styles.feedTitle}>{article.feedTitle}</Text>
          <Text selectable={true} style={styles.articleDate}>{formatDate(article.publishedDate)}</Text>
        </View>

        <View
          onLayout={(e) => { titleYRef.current = e.nativeEvent.layout.y; }}
          style={isSpeaking && ttsCurrentIndex === 0 && ttsBodyOffsetRef.current > 0 ? [styles.ttsHighlight, { backgroundColor: theme.colors.accentTint }] : null}
        >
          <Text 
            selectable={true}
            style={[
              styles.articleTitle,
              titleSpacing(isTranslated && translatedTitle ? translatedTitle : article.title),
              {
                writingDirection: isTranslated ? getTextDirection(translatedTitle || article.title) : getTextDirection(article.title),
                textAlign: isTranslated ? getTextAlignment(translatedTitle || article.title) : getTextAlignment(article.title),
              }
            ]}
          >
            {isTranslated && translatedTitle ? translatedTitle : article.title}
          </Text>
        </View>

        {article.authors && article.authors.length > 0 && (
          <Text selectable={true} style={styles.articleAuthor}>
            {t('reader.byAuthor', { author: article.authors.map(author => author.name).join(', ') })}
          </Text>
        )}

        {showImages && (
          <ArticleImage
            uri={article.imageUrl}
            style={styles.articleImage}
            resizeMode="cover"
          />
        )}

        {loading && (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={theme.colors.mainInk} />
            <Text style={styles.loadingText}>{t('reader.loadingArticle')}</Text>
          </View>
        )}

        {error && (
          <View style={styles.errorContainer}>
            <Ionicons name="alert-circle-outline" size={48} color={theme.colors.error} />
            <Text style={styles.errorTitle}>{t('reader.loadErrorTitle')}</Text>
            <Text style={styles.errorText}>{error}</Text>
            <TouchableOpacity
              style={styles.retryButton}
              onPress={fetchFullArticle}
            >
              <Text style={styles.retryButtonText}>{t('common.retry')}</Text>
            </TouchableOpacity>
          </View>
        )}

        {fullContent && !loading && (
          <View style={styles.articleContent} onLayout={(e) => { articleContentYRef.current = e.nativeEvent.layout.y; }}>

            {/* Translation progress */}
            {translating && translationProgress ? (
              <View style={styles.translationProgressContainer}>
                <ActivityIndicator size="small" color={theme.colors.mainInk} />
                <Text style={styles.translationProgressText}>{translationProgress}</Text>
              </View>
            ) : null}

            {/* Show translation banner when translated */}
            {isTranslated && (
              <View style={[styles.translatedBanner, { flexDirection: appRTL ? 'row-reverse' : 'row' }]}>
                <Ionicons name="checkmark-circle" size={16} color={theme.colors.success} />
                <Text style={styles.translatedBannerText}>
                  {(detectedSourceLang
                    ? t('reader.translatedFromTo', { source: getDisplayName(detectedSourceLang), target: getDisplayName(targetLangCode) })
                    : t('reader.translatedTo', { target: getDisplayName(targetLangCode) }))
                    + (translationMethod === 'online'
                        ? ' ' + t('reader.translationMethodOnline')
                        : translationMethod === 'offline'
                          ? ' ' + t('reader.translationMethodOffline')
                          : '')}
                </Text>
              </View>
            )}

            {/* Highlight-mode hint */}
            {highlightMode && (
              <View style={{
                flexDirection: appRTL ? 'row-reverse' : 'row',
                alignItems: 'center',
                backgroundColor: theme.colors.warning + '22',
                borderRadius: 10,
                paddingHorizontal: 12,
                paddingVertical: 8,
                marginBottom: 14,
              }}>
                <Ionicons name="color-wand" size={16} color={theme.colors.warning} />
                <Text style={{
                  color: theme.colors.text,
                  fontSize: 13,
                  flex: 1,
                  marginLeft: appRTL ? 0 : 8,
                  marginRight: appRTL ? 8 : 0,
                  textAlign: appRTL ? 'right' : 'left',
                  writingDirection: appRTL ? 'rtl' : 'ltr',
                }}>
                  {t('reader.highlightModeHint')}
                </Text>
              </View>
            )}

            {/* Render content as individual paragraphs for TTS highlight tracking */}
            {(isTranslated && translatedParagraphs.length > 0 ? translatedParagraphs : paragraphs).map((para, index) => {
              const isRTL = isTranslated ? ['ar', 'fa', 'he', 'ur'].includes(targetLangCode) : languageInfo?.isRTL;
              const isHighlighted = isSpeaking && ttsCurrentIndex === index + ttsBodyOffsetRef.current;
              const displayParas = isTranslated && translatedParagraphs.length > 0 ? translatedParagraphs : paragraphs;
              return (
                <React.Fragment key={isTranslated ? `t-${index}` : index}>
                  {/* Inline images from Readability (before this paragraph) */}
                  {showImages && imagePositions.has(index) && imagePositions.get(index).map((img, imgIdx) => (
                    <View key={`img-${index}-${imgIdx}`} style={styles.inlineImageContainer}>
                      <Image
                        source={{ uri: img.src }}
                        style={styles.inlineImage}
                        resizeMode="contain"
                        resizeMethod="resize"
                        accessibilityLabel={img.alt || t('reader.articleImageAlt')}
                      />
                      {img.caption ? (
                        <Text style={[styles.imageCaption, { color: theme.colors.textSecondary }]}>{img.caption}</Text>
                      ) : null}
                    </View>
                  ))}
                  <View
                    onLayout={(e) => { paragraphYRef.current[index] = e.nativeEvent.layout.y; }}
                    style={
                      isHighlighted
                        ? [styles.ttsHighlight, { backgroundColor: theme.colors.accentTint }]
                        : (highlights.includes(index)
                          ? [styles.ttsHighlight, { backgroundColor: theme.colors.warning + '2E' }]
                          : null)
                    }
                  >
                    <Text
                      selectable={!highlightMode}
                      onPress={highlightMode && isSaved ? () => toggleHighlight(index) : undefined}
                      style={[
                        styles.articleText,
                        articleFont,
                        { writingDirection: isRTL ? 'rtl' : 'ltr', textAlign: isRTL ? 'right' : 'left' },
                        index < displayParas.length - 1 ? { marginBottom: 16 } : null,
                      ]}
                    >
                      {para}
                    </Text>
                  </View>
                </React.Fragment>
              );
            })}
          </View>
        )}

        {!loading && !error && (!fullContent || fullContent.length === 0) && (
          <View style={styles.noContentContainer}>
            <Ionicons name="document-text-outline" size={48} color={theme.colors.textSecondary} />
            <Text style={styles.noContentTitle}>{t('reader.noContentTitle')}</Text>
            <Text style={styles.noContentText}>
              {t('reader.noContentMessage')}
            </Text>
          </View>
        )}
        </View>

        {/* Saved bookmark marker - scrolls with content, sits in the margin outside text */}
        {showBookmarkIndicators && hasBookmark && bookmarkLineY != null && (
          <TouchableOpacity
            activeOpacity={0.6}
            hitSlop={{ top: 16, bottom: 16, left: 8, right: 8 }}
            onPress={handleIndicatorPress}
            style={[styles.savedBookmarkLine, { top: bookmarkLineY, flexDirection: isRTL ? 'row-reverse' : 'row' }]}
          >
            <View style={[styles.savedBookmarkIcon, { backgroundColor: theme.colors.accentFill }]}>
              <Ionicons name="bookmark" size={10} color={theme.colors.onAccentFill} />
            </View>
            <View style={[styles.savedBookmarkBar, { backgroundColor: theme.colors.accentFill + '50' }]} />
          </TouchableOpacity>
        )}
      </ScrollView>

      {/* Fixed aim line - always on top, tappable to save/update bookmark position */}
      {showBookmarkIndicators && showScrollToTop && (
        <TouchableOpacity
          activeOpacity={0.6}
          hitSlop={{ top: 16, bottom: 16, left: 8, right: 8 }}
          onPress={handleAimLinePress}
          style={[styles.aimLineContainer, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}
        >
          <View style={[styles.aimLineIcon, { borderColor: theme.colors.textSecondary + '50' }]}>
            <Ionicons name="bookmark-outline" size={11} color={theme.colors.textSecondary + '70'} />
          </View>
          <View style={[styles.aimLineBar, { borderColor: theme.colors.textSecondary + '40' }]} />
        </TouchableOpacity>
      )}

      {showScrollToTop && (
        <TouchableOpacity
          style={styles.scrollToTopButton}
          onPress={handleScrollToTop}
        >
          <Ionicons name="chevron-up" size={20} color={theme.colors.onPrimary} />
        </TouchableOpacity>
      )}

      {isSpeaking && (
        <View style={[styles.ttsFloatingBar, { flexDirection: appRTL ? 'row-reverse' : 'row' }]}>
          <Ionicons name="volume-high" size={18} color={theme.colors.onPrimary} />
          <Text style={styles.ttsFloatingBarText}>{t('reader.readingAloud')}</Text>
          <TouchableOpacity onPress={handleStopSpeech} style={styles.ttsStopButton}>
            <Ionicons name="stop-circle" size={28} color={theme.colors.onPrimary} />
          </TouchableOpacity>
        </View>
      )}
      </View>

      {/* Bookmark saved indicator */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.bookmarkToast,
          { opacity: bookmarkFlashAnim, flexDirection: appRTL ? 'row-reverse' : 'row' },
        ]}
      >
        <Ionicons name="bookmark" size={16} color={theme.colors.onPrimary} />
        <Text style={styles.bookmarkToastText}>
          {hasBookmark ? t('reader.bookmarkSaved') : t('reader.scrolledToBookmark')}
        </Text>
      </Animated.View>

      {/* Language Picker Modal */}
      <Modal
        visible={showLanguagePicker}
        animationType="slide"
        transparent={true}
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={() => {
          setShowLanguagePicker(false);
          setLanguageSearchQuery('');
        }}
      >
        <View style={styles.modalOverlay}>
          <DragSheet onClose={() => {
          setShowLanguagePicker(false);
          setLanguageSearchQuery('');
        }} style={[styles.modalContainer, { paddingBottom: Math.max(insets.bottom, 12) + 12 }]}>
            <SheetDragArea>
              <View style={styles.sheetHandle} />
              <View style={[styles.modalHeader, { flexDirection: appRTL ? 'row-reverse' : 'row' }]}>
                <Text style={styles.modalTitle}>{t('reader.translateTo')}</Text>
                <TouchableOpacity
                  onPress={() => {
                    setShowLanguagePicker(false);
                    setLanguageSearchQuery('');
                  }}
                  style={styles.modalCloseButton}
                  accessibilityLabel={t('common.close')}
                >
                  <Ionicons name="close" size={24} color={theme.colors.text} />
                </TouchableOpacity>
              </View>
            </SheetDragArea>

            <View style={[styles.modalSearchContainer, { flexDirection: appRTL ? 'row-reverse' : 'row' }]}>
              <Ionicons name="search" size={18} color={theme.colors.textSecondary} />
              <TextInput
                style={[styles.modalSearchInput, { textAlign: appRTL ? 'right' : 'left' }]}
                placeholder={t('reader.searchLanguages')}
                placeholderTextColor={theme.colors.textSecondary}
                value={languageSearchQuery}
                onChangeText={setLanguageSearchQuery}
                autoCapitalize="none"
                autoCorrect={false}
              />
              {languageSearchQuery.length > 0 && (
                <TouchableOpacity onPress={() => setLanguageSearchQuery('')}>
                  <Ionicons name="close-circle" size={18} color={theme.colors.textSecondary} />
                </TouchableOpacity>
              )}
            </View>

            <FlatList
              data={filteredLanguages}
              keyExtractor={(item) => item.code}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={[
                    styles.languageItem,
                    { flexDirection: appRTL ? 'row-reverse' : 'row' },
                    item.code === targetLangCode && styles.languageItemSelected,
                  ]}
                  onPress={() => handleChangeTargetLanguage(item.code)}
                >
                  <Text
                    style={[
                      styles.languageItemText,
                      item.code === targetLangCode && styles.languageItemTextSelected,
                    ]}
                  >
                    {item.displayName}
                  </Text>
                  {item.code === targetLangCode && (
                    <Ionicons name="checkmark" size={20} color={theme.colors.mainInk} />
                  )}
                </TouchableOpacity>
              )}
              showsVerticalScrollIndicator={false}
              style={styles.languageList}
            />
          </DragSheet>
        </View>
      </Modal>

      {/* Custom themed alert dialog */}
      <CustomAlert
        visible={alertConfig.visible}
        title={alertConfig.title}
        message={alertConfig.message}
        icon={alertConfig.icon}
        buttons={alertConfig.buttons}
        onDismiss={() => setAlertConfig(prev => ({ ...prev, visible: false }))}
      />

      {/* Notes Modal */}
      <Modal
        visible={showNotesModal}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowNotesModal(false)}
      >
        <KeyboardAvoidingView
          style={styles.notesModalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={styles.notesModalContainer}>
            <View style={styles.sheetHandle} />
            <View style={[styles.notesModalHeader, { flexDirection: appRTL ? 'row-reverse' : 'row' }]}>
              <Text style={styles.notesModalTitle}>{t('reader.notesTitle')}</Text>
              <View style={{ flexDirection: appRTL ? 'row-reverse' : 'row', gap: 8 }}>
                {noteText.trim() !== '' && (
                  <TouchableOpacity
                    onPress={() => {
                      setNote(article.id, '');
                      setNoteText('');
                      setShowNotesModal(false);
                    }}
                    style={styles.notesModalCloseButton}
                  >
                    <Ionicons name="trash-outline" size={22} color={theme.colors.error} />
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  onPress={() => setShowNotesModal(false)}
                  style={styles.notesModalCloseButton}
                >
                  <Ionicons name="close" size={24} color={theme.colors.text} />
                </TouchableOpacity>
              </View>
            </View>
            <TextInput
              style={[styles.notesInput, { textAlign: appRTL ? 'right' : 'left' }]}
              multiline
              placeholder={t('reader.notesPlaceholder')}
              placeholderTextColor={theme.colors.textSecondary}
              value={noteText}
              onChangeText={setNoteText}
              textAlignVertical="top"
              autoFocus={true}
            />
            <TouchableOpacity
              style={styles.notesSaveButton}
              onPress={() => {
                setNote(article.id, noteText);
                setShowNotesModal(false);
              }}
            >
              <Text style={styles.notesSaveButtonText}>{t('reader.saveNote')}</Text>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Overflow menu */}
      <Modal
        visible={showOverflowMenu}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setShowOverflowMenu(false)}
      >
        <TouchableOpacity
          style={styles.overflowBackdrop}
          activeOpacity={1}
          onPress={() => setShowOverflowMenu(false)}
        >
          <View style={styles.overflowMenu}>
            {overflowActions.map((action, index) => (
              <View
                key={action.id}
                style={[
                  styles.overflowItem,
                  { flexDirection: appRTL ? 'row-reverse' : 'row' },
                  index === overflowActions.length - 1 && { borderBottomWidth: 0 },
                ]}
              >
                <TouchableOpacity
                  style={[styles.overflowItemContent, { flexDirection: appRTL ? 'row-reverse' : 'row' }]}
                  onPress={() => { setShowOverflowMenu(false); action.onPress(); }}
                  disabled={action.disabled}
                >
                  {action.loading ? (
                    <ActivityIndicator size="small" color={theme.colors.text} />
                  ) : (
                    <Ionicons name={action.icon} size={22} color={action.color} />
                  )}
                  <Text numberOfLines={1} style={[styles.overflowItemText, { color: theme.colors.text }]}>{action.label}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.overflowPinButton}
                  onPress={() => togglePinAction(action.id)}
                  disabled={pinnedActions.length >= MAX_PINNED}
                >
                  <Ionicons
                    name="pin-outline"
                    size={16}
                    color={pinnedActions.length >= MAX_PINNED ? theme.colors.disabled : theme.colors.textSecondary}
                  />
                </TouchableOpacity>
              </View>
            ))}
            {pinnedActions.length > 0 && (
              <>
                <View style={[styles.overflowDivider, { backgroundColor: theme.colors.border }]} />
                <Text style={[styles.overflowSectionLabel, { color: theme.colors.textSecondary, textAlign: appRTL ? 'right' : 'left' }]}>{t('reader.pinnedToHeader')}</Text>
                {pinnedActions.map((action, index) => (
                  <View
                    key={action.id}
                    style={[
                      styles.overflowItem,
                      { flexDirection: appRTL ? 'row-reverse' : 'row' },
                      index === pinnedActions.length - 1 && { borderBottomWidth: 0 },
                    ]}
                  >
                    <View style={[styles.overflowItemContent, { flexDirection: appRTL ? 'row-reverse' : 'row' }]}>
                      <Ionicons name={action.icon} size={22} color={action.color} />
                      <Text numberOfLines={1} style={[styles.overflowItemText, { color: theme.colors.textSecondary }]}>{action.label}</Text>
                    </View>
                    <TouchableOpacity
                      style={styles.overflowPinButton}
                      onPress={() => togglePinAction(action.id)}
                    >
                      <Ionicons
                        name="pin"
                        size={16}
                        color={theme.colors.mainInk}
                      />
                    </TouchableOpacity>
                  </View>
                ))}
              </>
            )}
          </View>
        </TouchableOpacity>
      </Modal>
    </SafeScreen>
  );
}

// Styles built once per theme and direction (Calm Surfaces 3). The reader keeps
// a plain page without the wash: long reading is calmer on it.
const useReaderStyles = makeStyles(({ colors: c }, isRTL) => {
  // Floating pieces: a soft shadow in light mode only
  const floatShadow = c.hasShadows
    ? { elevation: 4, shadowColor: '#000000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.14, shadowRadius: 6 }
    : {};
  return {
    container: {
      flex: 1,
      backgroundColor: c.background,
    },
    header: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingHorizontal: 12,
      paddingVertical: 8,
      backgroundColor: c.background,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.border,
    },
    headerButton: {
      flexShrink: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 6,
      paddingVertical: 4,
      minWidth: 44,
      minHeight: 44,
    },
    headerButtonLabel: {
      fontFamily: FONT.medium,
      fontSize: 10,
      marginTop: 2,
    },
    headerActions: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    headerTitle: {
      ...TYPE.title,
      color: c.text,
      flex: 1,
      textAlign: 'center',
    },
    content: {
      flex: 1,
      backgroundColor: c.background,
    },
    contentInner: {
      paddingVertical: 20,
      paddingHorizontal: 32,
      backgroundColor: c.background,
    },
    articleHeader: {
      marginBottom: 16,
    },
    feedTitle: {
      fontFamily: FONT.semiBold,
      fontSize: 14,
      color: c.mainInk,
      marginBottom: 4,
    },
    articleDate: {
      ...TYPE.secondary,
      color: c.textSecondary,
    },
    articleTitle: {
      fontFamily: FONT.bold,
      fontSize: 28,
      letterSpacing: -0.4,
      color: c.text,
      lineHeight: 36,
      marginBottom: 8,
    },
    // Inter has no italics here: the byline is set apart by its tone
    articleAuthor: {
      ...TYPE.body,
      color: c.textSecondary,
      marginBottom: 16,
    },
    articleImage: {
      width: '100%',
      height: 200,
      borderRadius: RADIUS.tile,
      marginBottom: 20,
      backgroundColor: c.surface2,
    },
    articleContent: {
      marginBottom: 24,
    },
    // The paragraphs take Settings > Reading Font on top of this
    articleText: {
      fontSize: 18,
      color: c.text,
      lineHeight: 28,
    },
    inlineImageContainer: {
      marginVertical: 12,
      borderRadius: 12,
      overflow: 'hidden',
    },
    inlineImage: {
      width: '100%',
      height: undefined,
      aspectRatio: 16 / 9,
      borderRadius: 12,
      backgroundColor: c.surface2,
    },
    imageCaption: {
      ...TYPE.secondary,
      fontSize: 13,
      lineHeight: 18,
      marginTop: 6,
      textAlign: 'center',
    },
    translationProgressContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginBottom: 12,
      paddingHorizontal: 12,
      paddingVertical: 8,
      backgroundColor: c.surface2,
      borderRadius: 12,
    },
    translationProgressText: {
      ...TYPE.secondary,
      fontSize: 13,
      color: c.textSecondary,
    },
    // Translated is a state: green, on its tint
    translatedBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginBottom: 12,
      paddingHorizontal: 12,
      paddingVertical: 8,
      backgroundColor: c.successTint,
      borderRadius: 12,
      [isRTL ? 'borderRightWidth' : 'borderLeftWidth']: 3,
      [isRTL ? 'borderRightColor' : 'borderLeftColor']: c.success,
    },
    translatedBannerText: {
      ...TYPE.secondary,
      fontFamily: FONT.medium,
      color: c.textSecondary,
      flexShrink: 1,
    },
    // The translation language sheet
    modalOverlay: {
      flex: 1,
      backgroundColor: c.overlay,
      justifyContent: 'flex-end',
    },
    modalContainer: {
      backgroundColor: c.surface,
      borderTopLeftRadius: 20,
      borderTopRightRadius: 20,
      height: '75%',
    },
    modalHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingHorizontal: 20,
      paddingTop: 12,
      paddingBottom: 8,
    },
    modalTitle: {
      ...TYPE.title,
      color: c.text,
    },
    modalCloseButton: {
      padding: 4,
    },
    sheetHandle: {
      alignSelf: 'center',
      width: 36,
      height: 4,
      borderRadius: 2,
      backgroundColor: c.outline,
      marginTop: 8,
    },
    modalSearchContainer: {
      flexDirection: 'row',
      alignItems: 'center',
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
      marginLeft: isRTL ? 0 : 8,
      marginRight: isRTL ? 8 : 0,
      paddingVertical: 8,
    },
    languageList: {
      flex: 1,
    },
    languageItem: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingHorizontal: 20,
      paddingVertical: 14,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.border,
    },
    languageItemSelected: {
      backgroundColor: c.mainTint,
    },
    languageItemText: {
      ...TYPE.body,
      fontSize: 15,
      color: c.text,
    },
    languageItemTextSelected: {
      fontFamily: FONT.semiBold,
      color: c.mainInk,
    },
    loadingContainer: {
      alignItems: 'center',
      padding: 40,
    },
    loadingText: {
      ...TYPE.body,
      fontSize: 16,
      marginTop: 16,
      color: c.textSecondary,
    },
    errorContainer: {
      alignItems: 'center',
      padding: 40,
    },
    errorTitle: {
      ...TYPE.title,
      fontSize: 18,
      color: c.error,
      marginTop: 16,
      marginBottom: 8,
    },
    errorText: {
      ...TYPE.body,
      color: c.textSecondary,
      textAlign: 'center',
      marginBottom: 16,
    },
    retryButton: {
      backgroundColor: c.primary,
      paddingHorizontal: 24,
      minHeight: 46,
      justifyContent: 'center',
      borderRadius: RADIUS.round,
    },
    retryButtonText: {
      ...TYPE.button,
      fontSize: 15,
      color: c.onPrimary,
    },
    noContentContainer: {
      alignItems: 'center',
      padding: 40,
    },
    noContentTitle: {
      ...TYPE.title,
      fontSize: 18,
      color: c.textSecondary,
      marginTop: 16,
      marginBottom: 8,
    },
    noContentText: {
      ...TYPE.body,
      color: c.textSecondary,
      textAlign: 'center',
    },
    scrollToTopButton: {
      position: 'absolute',
      bottom: 30,
      right: 20,
      backgroundColor: c.primary,
      borderRadius: 20,
      width: 40,
      height: 40,
      justifyContent: 'center',
      alignItems: 'center',
      opacity: 0.75,
      ...floatShadow,
    },
    bookmarkToast: {
      position: 'absolute',
      bottom: 90,
      alignSelf: 'center',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: c.primary,
      paddingHorizontal: 16,
      paddingVertical: 10,
      borderRadius: RADIUS.round,
      ...floatShadow,
    },
    bookmarkToastText: {
      ...TYPE.button,
      fontSize: 14,
      color: c.onPrimary,
    },
    savedBookmarkLine: {
      position: 'absolute',
      left: 4,
      right: 4,
      flexDirection: 'row',
      alignItems: 'center',
      zIndex: 10,
    },
    savedBookmarkBar: {
      flex: 1,
      height: 1.5,
      borderRadius: 1,
      opacity: 0.5,
    },
    savedBookmarkIcon: {
      width: 18,
      height: 18,
      borderRadius: 9,
      justifyContent: 'center',
      alignItems: 'center',
    },
    aimLineContainer: {
      position: 'absolute',
      top: '50%',
      left: 4,
      right: 4,
      flexDirection: 'row',
      alignItems: 'center',
      opacity: 0.35,
    },
    aimLineBar: {
      flex: 1,
      height: 0,
      borderStyle: 'dashed',
      borderTopWidth: 1.5,
    },
    aimLineIcon: {
      width: 20,
      height: 20,
      borderRadius: 10,
      borderWidth: 1.5,
      justifyContent: 'center',
      alignItems: 'center',
      backgroundColor: withAlpha(c.surface, 0.8),
    },
    // The notes sheet
    notesModalOverlay: {
      flex: 1,
      backgroundColor: c.overlay,
      justifyContent: 'flex-end',
    },
    notesModalContainer: {
      backgroundColor: c.surface,
      borderTopLeftRadius: 20,
      borderTopRightRadius: 20,
      paddingBottom: 24,
      maxHeight: '70%',
    },
    notesModalHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingHorizontal: 20,
      paddingTop: 12,
      paddingBottom: 4,
    },
    notesModalTitle: {
      ...TYPE.title,
      color: c.text,
    },
    notesModalCloseButton: {
      padding: 4,
    },
    notesInput: {
      ...TYPE.body,
      fontSize: 15,
      margin: 16,
      marginTop: 8,
      padding: 14,
      borderRadius: RADIUS.tile,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surface,
      color: c.text,
      lineHeight: 22,
      minHeight: 150,
      maxHeight: 300,
    },
    notesSaveButton: {
      marginHorizontal: 16,
      minHeight: 48,
      borderRadius: RADIUS.round,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: c.primary,
    },
    notesSaveButtonText: {
      ...TYPE.button,
      fontSize: 15,
      color: c.onPrimary,
    },
    ttsFloatingBar: {
      position: 'absolute',
      bottom: 16,
      left: 16,
      right: 16,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 16,
      paddingVertical: 10,
      borderRadius: RADIUS.card,
      backgroundColor: c.primary,
      ...floatShadow,
    },
    ttsFloatingBarText: {
      ...TYPE.button,
      fontSize: 14,
      color: c.onPrimary,
      flex: 1,
      marginLeft: isRTL ? 0 : 10,
      marginRight: isRTL ? 10 : 0,
    },
    ttsStopButton: {
      padding: 4,
    },
    ttsHighlight: {
      borderRadius: 6,
      paddingHorizontal: 4,
      paddingVertical: 2,
      marginHorizontal: -4,
    },
    overflowBackdrop: {
      flex: 1,
      justifyContent: 'flex-start',
      alignItems: 'flex-end',
    },
    overflowMenu: {
      marginTop: Platform.OS === 'ios' ? 90 : 60,
      marginRight: 12,
      borderRadius: RADIUS.tile,
      paddingVertical: 4,
      minWidth: 240,
      backgroundColor: c.surface,
      ...(c.hasShadows
        ? { elevation: 8, shadowColor: '#000000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.16, shadowRadius: 12 }
        : { borderWidth: 1, borderColor: c.border }),
    },
    overflowItem: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 16,
      paddingVertical: 14,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.border,
    },
    overflowItemText: {
      ...TYPE.body,
      fontFamily: FONT.medium,
      fontSize: 15,
      marginLeft: isRTL ? 0 : 14,
      marginRight: isRTL ? 14 : 0,
      flex: 1,
    },
    overflowItemContent: {
      flexDirection: 'row',
      alignItems: 'center',
      flex: 1,
    },
    overflowPinButton: {
      padding: 8,
      marginLeft: isRTL ? 0 : 8,
      marginRight: isRTL ? 8 : 0,
    },
    overflowDivider: {
      height: StyleSheet.hairlineWidth,
      marginVertical: 4,
    },
    overflowSectionLabel: {
      ...TYPE.small,
      fontFamily: FONT.semiBold,
      fontSize: 12,
      paddingHorizontal: 16,
      paddingVertical: 6,
    },
  };
});

// Export wrapped with ErrorBoundary to catch any rendering crashes
export default function ArticleReaderScreen(props) {
  return (
    <ErrorBoundary>
      <ArticleReaderScreenContent {...props} />
    </ErrorBoundary>
  );
}
