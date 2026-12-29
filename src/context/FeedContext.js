import React, { createContext, useContext, useReducer, useEffect, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SafeStorage } from '../utils/SafeStorage';
import { withDecodedText } from '../utils/htmlEntities';
import { filterByArticleAge } from '../utils/articleAge';
import { afterLoadingScreen } from '../utils/startOrder';

const FeedContext = createContext();

// Articles the reader removed from the list. Their links are remembered so the
// next refresh doesn't bring them back (an article without a link is kept by id).
export const REMOVED_ARTICLES_KEY = 'removedArticleUrls';
const REMOVED_ARTICLES_LIMIT = 2000;
const removedKeyOf = (article) => article.url || `id:${article.id}`;

// How many articles fit in the storage, once a save found it full
let articlesThatFit = Infinity;

const initialState = {
  feeds: [],
  articles: [],
  loading: false,
  error: null,
  readingPosition: null, // { positionId: string, afterArticleId: string, timestamp: string }
};

function feedReducer(state, action) {
  console.log('FeedReducer called with action:', action.type, 'payload:', action.payload);
  console.log('Current state feeds:', state.feeds.length);
  
  switch (action.type) {
    case 'SET_LOADING':
      return { ...state, loading: action.payload };
    case 'SET_ERROR':
      return { ...state, error: action.payload, loading: false };
    case 'ADD_FEED':
      return { ...state, feeds: [...state.feeds, action.payload] };
    case 'REMOVE_FEED':
      const newFeeds = state.feeds.filter(feed => feed.url !== action.payload);
      const newArticles = state.articles.filter(article => article.feedUrl !== action.payload);
      console.log('REMOVE_FEED: Original feeds:', state.feeds.length);
      console.log('REMOVE_FEED: New feeds after filter:', newFeeds.length);
      console.log('REMOVE_FEED: URL to remove:', action.payload);
      console.log('REMOVE_FEED: Feed URLs in state:', state.feeds.map(f => f.url));
      return { 
        ...state, 
        feeds: newFeeds,
        articles: newArticles
      };
    case 'SET_FEEDS':
      return { ...state, feeds: action.payload };
    case 'SET_ARTICLES':
      return { ...state, articles: action.payload };
    case 'ADD_ARTICLES':
      console.log('=== REDUCER ADD_ARTICLES DEBUG ===');
      console.log('State articles before:', state.articles.length);
      console.log('State unread before:', state.articles.filter(a => !a.isRead).length);
      console.log('Payload articles:', action.payload.length);
      
      const result = { 
        ...state, 
        articles: (() => {
          const existingArticles = state.articles;
          const newArticles = action.payload;
          const mergedArticles = [];
          const existingIds = new Set();

          // First, add all existing articles and track their indices
          const existingIndexMap = new Map();
          existingArticles.forEach(article => {
            mergedArticles.push(article);
            existingIds.add(article.id);
            existingIndexMap.set(article.id, mergedArticles.length - 1);
          });

          // Then, add new articles OR update existing ones with missing data
          let newCount = 0;
          let updatedCount = 0;
          newArticles.forEach(newArticle => {
            if (!existingIds.has(newArticle.id)) {
              mergedArticles.push(newArticle);
              newCount++;
            } else {
              // v1.1.7: Update existing article's imageUrl/description if new data available
              const idx = existingIndexMap.get(newArticle.id);
              if (idx !== undefined) {
                const existing = mergedArticles[idx];
                let needsUpdate = false;
                const updates = {};
                if (newArticle.imageUrl && !existing.imageUrl) {
                  updates.imageUrl = newArticle.imageUrl;
                  needsUpdate = true;
                }
                if (newArticle.description && (!existing.description || existing.description.length < 10)) {
                  updates.description = newArticle.description;
                  needsUpdate = true;
                }
                if (needsUpdate) {
                  mergedArticles[idx] = { ...existing, ...updates };
                  updatedCount++;
                }
              }
            }
          });
          if (updatedCount > 0) console.log('Reducer - updated existing articles:', updatedCount);

          console.log('Reducer - actually new articles:', newCount);
          console.log('Reducer - final count:', mergedArticles.length);
          console.log('Reducer - final unread:', mergedArticles.filter(a => !a.isRead).length);

          return mergedArticles;
        })()
      };
      
      console.log('=== REDUCER ADD_ARTICLES END ===');
      return result;
    case 'MARK_ARTICLE_READ':
      return {
        ...state,
        articles: state.articles.map(article =>
          article.id === action.payload
            ? { ...article, isRead: true, readAt: new Date().toISOString() }
            : article
        )
      };
    case 'MARK_ARTICLE_UNREAD':
      return {
        ...state,
        articles: state.articles.map(article =>
          article.id === action.payload
            ? { ...article, isRead: false, readAt: null }
            : article
        )
      };
    case 'MARK_ALL_READ':
      const readTimestamp = new Date().toISOString();
      return {
        ...state,
        articles: state.articles.map(article => ({
          ...article,
          isRead: true,
          readAt: readTimestamp
        }))
      };
    case 'MARK_ARTICLES_READ': {
      const ids = new Set(action.payload);
      const ts = new Date().toISOString();
      return {
        ...state,
        articles: state.articles.map(article =>
          ids.has(article.id) && !article.isRead
            ? { ...article, isRead: true, readAt: ts }
            : article
        )
      };
    }
    case 'MARK_ARTICLES_UNREAD': {
      const ids = new Set(action.payload);
      return {
        ...state,
        articles: state.articles.map(article =>
          ids.has(article.id) && article.isRead
            ? { ...article, isRead: false, readAt: null }
            : article
        )
      };
    }
    case 'MARK_ALL_UNREAD':
      return {
        ...state,
        articles: state.articles.map(article => ({
          ...article,
          isRead: false,
          readAt: null
        }))
      };
    case 'CLEAR_ALL_DATA':
      console.log('CLEAR_ALL_DATA: Clearing all feeds and articles');
      return { ...state, feeds: [], articles: [] };
    case 'SET_READING_POSITION':
      return { ...state, readingPosition: action.payload };
    case 'TOGGLE_FEED_PRIORITY':
      return {
        ...state,
        feeds: state.feeds.map(feed =>
          feed.id === action.payload
            ? { ...feed, isPriority: !feed.isPriority }
            : feed
        )
      };
    case 'TOGGLE_FEED_HIDDEN':
      return {
        ...state,
        feeds: state.feeds.map(feed =>
          feed.id === action.payload
            ? { ...feed, isHidden: !feed.isHidden }
            : feed
        )
      };
    case 'CLEAR_READING_POSITION':
      return { ...state, readingPosition: null };
    default:
      return state;
  }
}

export function FeedProvider({ children }) {
  const [state, dispatch] = useReducer(feedReducer, initialState);
  const [isInitialized, setIsInitialized] = React.useState(false);
  const hasAutoRefreshed = React.useRef(false);
  // Use a ref to always have access to the latest state (avoids stale closure issues)
  const stateRef = React.useRef(state);
  
  // Keep stateRef in sync with state
  React.useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    loadData();
  }, []);

  // The home screen widget follows the articles through WidgetSync (App.js)

  // Auto refresh on app start - only once after initial load is complete AND articles are loaded
  useEffect(() => {
    // Only auto-refresh when:
    // 1. Initialization is complete
    // 2. We have feeds
    // 3. We haven't already refreshed
    // 4. Articles state has been loaded (could be 0 for new users, but that's ok)
    if (isInitialized && state.feeds.length > 0 && !hasAutoRefreshed.current) {
      console.log('=== AUTO-REFRESH TRIGGERED ===');
      console.log('State articles at auto-refresh time:', state.articles.length);
      console.log('State unread at auto-refresh time:', state.articles.filter(a => !a.isRead).length);
      console.log('State read at auto-refresh time:', state.articles.filter(a => a.isRead).length);
      
      // CRITICAL: Explicitly update stateRef NOW before scheduling auto-refresh
      // This ensures the setTimeout callback will see the correct state
      stateRef.current = state;
      console.log('StateRef explicitly synced with articles:', stateRef.current.articles.length);
      
      hasAutoRefreshed.current = true;
      // Gate auto-refresh on the user's autoRefresh setting
      AsyncStorage.getItem('autoRefresh').then(value => {
        const shouldAutoRefresh = value === null ? true : JSON.parse(value);
        if (shouldAutoRefresh) {
          setTimeout(() => autoRefreshFeeds(), 500);
        } else {
          console.log('Auto-refresh skipped: disabled in settings');
        }
      }).catch(() => {
        // Default to auto-refresh if setting can't be read
        setTimeout(() => autoRefreshFeeds(), 500);
      });
    }
  }, [isInitialized, state.feeds.length, state.articles.length]);

  const loadData = async () => {
    try {
      console.log('Loading data from SafeStorage...');
      
      const [feeds, articles, readingPosition] = await Promise.all(
        ['feeds', 'articles', 'readingPosition'].map((key) => SafeStorage.getItem(key))
      );
      await afterLoadingScreen();
      
      console.log('Raw feeds data:', feeds);
      console.log('Raw articles data:', articles ? 'Found' : 'None');
      console.log('Raw reading position data:', readingPosition ? 'Found' : 'None');
      
      if (feeds) {
        try {
          const parsedFeeds = JSON.parse(feeds);
          console.log('Parsed feeds:', parsedFeeds);
          // Validate that we got an array
          if (Array.isArray(parsedFeeds) && parsedFeeds.length > 0) {
            // Feed names stored before 1.21.1 may still carry character
            // codes ("Science &#038; Tech"): decoded here, and saved if any were
            const feedsToShow = withDecodedText(parsedFeeds);
            dispatch({ type: 'SET_FEEDS', payload: feedsToShow });
            if (feedsToShow !== parsedFeeds) await saveFeeds(feedsToShow);
          } else {
            console.warn('Parsed feeds is not a valid array, skipping load');
          }
        } catch (parseError) {
          console.error('Error parsing feeds JSON:', parseError);
          // Don't reset feeds if parse fails - keep current state
        }
      } else {
        console.log('No feeds found in storage');
      }
      
      if (articles) {
        try {
          const parsedArticles = JSON.parse(articles);
          console.log('========== LOAD DATA DEBUG ==========');
          console.log('Parsed articles count:', parsedArticles.length);
          const readCount = parsedArticles.filter(a => a.isRead === true).length;
          const unreadCount = parsedArticles.filter(a => !a.isRead).length;
          console.log('Articles with isRead=true:', readCount);
          console.log('Articles with isRead=false/undefined:', unreadCount);
          // Sample of read status for first 5 articles
          console.log('Sample article read status:', parsedArticles.slice(0, 5).map(a => ({
            id: a.id?.substring(0, 30),
            isRead: a.isRead,
            readAt: a.readAt
          })));
          console.log('======================================');
          // Validate that we got an array
          if (Array.isArray(parsedArticles)) {
            // Articles stored before 1.21.1 may still carry character codes
            // in their text ("NGC &#160;4449"), and a refresh keeps a stored
            // article as it is: decoded here, and saved before the first
            // refresh reads the storage again
            const articlesToShow = withDecodedText(parsedArticles);
            dispatch({ type: 'SET_ARTICLES', payload: articlesToShow });
            if (articlesToShow !== parsedArticles) await saveArticles(articlesToShow);
          } else {
            console.warn('Parsed articles is not a valid array, skipping load');
          }
        } catch (parseError) {
          console.error('Error parsing articles JSON:', parseError);
          // Don't reset articles if parse fails - keep current state
        }
      }

      if (readingPosition) {
        try {
          const parsedPosition = JSON.parse(readingPosition);
          console.log('Parsed reading position:', parsedPosition);
          dispatch({ type: 'SET_READING_POSITION', payload: parsedPosition });
        } catch (parseError) {
          console.error('Error parsing reading position JSON:', parseError);
        }
      }
      
      // Mark as initialized after loading data
      setIsInitialized(true);
    } catch (error) {
      console.error('Error loading data:', error);
      // Don't dispatch any state changes if load fails completely
      setIsInitialized(true); // Still mark as initialized even on error
    }
  };

  const saveFeeds = async (feeds) => {
    try {
      // Validate feeds before saving
      if (!Array.isArray(feeds)) {
        console.error('Cannot save feeds - not an array');
        return;
      }
      
      // NOTE: Removed automatic backup creation - backup is now only created
      // during manual backup operation in Settings.
      
      const success = await SafeStorage.setItem('feeds', JSON.stringify(feeds));
      if (!success) {
        console.error('Failed to save feeds - storage write failed');
      }
    } catch (error) {
      console.error('Error saving feeds:', error);
    }
  };

  const saveArticles = async (articles) => {
    try {
      // Validate articles before saving
      if (!Array.isArray(articles)) {
        console.error('Cannot save articles - not an array');
        return;
      }
      
      // NOTE: Removed automatic backup creation - backup is now only created
      // during manual backup operation in Settings. This prevents stale backup
      // data from overwriting current read status.
      
      // Limit articles to prevent storage overflow
      // Keep only the 100 most recent articles per feed
      const MAX_ARTICLES_PER_FEED = 100;
      const articlesByFeed = {};
      
      articles.forEach(article => {
        if (!articlesByFeed[article.feedUrl]) {
          articlesByFeed[article.feedUrl] = [];
        }
        articlesByFeed[article.feedUrl].push(article);
      });
      
      // Sort each feed's articles by date and keep only the most recent
      // CRITICAL FIX v1.0.22: Use publishedDate (the actual field name in article objects)
      // Previously used published/pubDate which don't exist, causing random article retention
      const limitedArticles = [];
      Object.values(articlesByFeed).forEach(feedArticles => {
        const sorted = feedArticles.sort((a, b) => 
          new Date(b.publishedDate || 0) - new Date(a.publishedDate || 0)
        );
        limitedArticles.push(...sorted.slice(0, MAX_ARTICLES_PER_FEED));
      });
      
      console.log('========== SAVE ARTICLES DEBUG ==========');
      console.log('Saving articles count:', limitedArticles.length);
      console.log('Read count being saved:', limitedArticles.filter(a => a.isRead === true).length);
      console.log('Unread count being saved:', limitedArticles.filter(a => !a.isRead).length);
      console.log('=========================================');
      
      // When the storage is full, a failed save leaves no articles stored at
      // all: the oldest go instead, a sixth at a time, until the rest fit.
      // Later saves this session start from the number that fit.
      const newestFirst = (a, b) => new Date(b.publishedDate || 0) - new Date(a.publishedDate || 0);
      let toSave = limitedArticles.length > articlesThatFit
        ? [...limitedArticles].sort(newestFirst).slice(0, articlesThatFit)
        : limitedArticles;
      let success = await SafeStorage.setItem('articles', JSON.stringify(toSave));
      for (let tries = 0; !success && tries < 6 && toSave.length > 1; tries++) {
        toSave = [...toSave].sort(newestFirst).slice(0, Math.ceil((toSave.length * 5) / 6));
        success = await SafeStorage.setItem('articles', JSON.stringify(toSave));
        if (success) articlesThatFit = toSave.length;
      }
      if (!success) {
        console.error('Failed to save articles - storage write failed');
      }
      
      // CRITICAL FIX v1.0.28: Also update read article URLs when saving
      // This ensures pruned articles' read status is remembered
      const readUrls = new Set();
      try {
        const storedReadUrls = await SafeStorage.getItem('readArticleUrls');
        if (storedReadUrls) {
          const parsed = JSON.parse(storedReadUrls);
          if (Array.isArray(parsed)) {
            parsed.forEach(url => readUrls.add(url));
          }
        }
      } catch (e) { /* ignore */ }
      
      // Add read URLs from current articles
      articles.forEach(article => {
        if (article.isRead && article.url) {
          readUrls.add(article.url);
        }
      });
      await saveReadArticleUrls(readUrls);
    } catch (error) {
      console.error('Error saving articles:', error);
      // Don't try to restore from backup - it may have old read status
    }
  };

  // CRITICAL FIX v1.0.28: Persist set of read article URLs
  // This allows restoring read status for articles that were pruned from the 
  // 100-per-feed limit or re-appear with different IDs
  const saveReadArticleUrls = async (readUrlsSet) => {
    try {
      const urls = Array.from(readUrlsSet);
      // Limit to 1000 most recent to prevent storage overflow
      const limited = urls.slice(-1000);
      await SafeStorage.setItem('readArticleUrls', JSON.stringify(limited));
    } catch (error) {
      console.error('Error saving read article URLs:', error);
    }
  };

  const loadRemovedArticleKeys = async () => {
    try {
      const stored = await SafeStorage.getItem(REMOVED_ARTICLES_KEY);
      const parsed = stored ? JSON.parse(stored) : [];
      return new Set(Array.isArray(parsed) ? parsed : []);
    } catch (error) {
      console.error('Error reading removed articles:', error);
      return new Set();
    }
  };

  // Removes articles from the list for good. They leave the stored list, and
  // their links are remembered (newest last, capped) so a refresh skips them.
  const removeArticles = useCallback(async (articleIds) => {
    const ids = new Set(articleIds);
    if (ids.size === 0) return;
    const current = stateRef.current.articles;
    const remaining = current.filter((article) => !ids.has(article.id));
    dispatch({ type: 'SET_ARTICLES', payload: remaining });
    await saveArticles(remaining);
    const removedKeys = await loadRemovedArticleKeys();
    current.forEach((article) => {
      if (ids.has(article.id)) {
        removedKeys.delete(removedKeyOf(article));
        removedKeys.add(removedKeyOf(article));
      }
    });
    try {
      await SafeStorage.setItem(
        REMOVED_ARTICLES_KEY,
        JSON.stringify(Array.from(removedKeys).slice(-REMOVED_ARTICLES_LIMIT))
      );
    } catch (error) {
      console.error('Error saving removed articles:', error);
    }
  }, []);

  const addFeed = async (feedUrl, title) => {
    const newFeed = {
      url: feedUrl,
      title: title || feedUrl,
      id: Date.now().toString(),
      addedAt: new Date().toISOString(),
    };
    
    dispatch({ type: 'ADD_FEED', payload: newFeed });
    const updatedFeeds = [...state.feeds, newFeed];
    await saveFeeds(updatedFeeds);
  };

  // Many feeds at once, as an OPML file brings them ([{ url, title }]). The
  // list changes once and is written once, each feed with its own id, and an
  // address already in the list is passed over (addFeed in a loop would keep
  // only the last feed: each call starts from the same state.feeds). Their
  // articles then load in the background. Returns the feeds it added.
  const addFeeds = async (list) => {
    const current = stateRef.current.feeds;
    const known = new Set(current.map((feed) => feed.url));
    const ids = new Set(current.map((feed) => String(feed.id)));
    let next = Date.now();
    const addedAt = new Date(next).toISOString();
    const added = [];
    for (const item of list) {
      const url = item && typeof item.url === 'string' ? item.url.trim() : '';
      if (!url || known.has(url)) continue;
      known.add(url);
      while (ids.has(String(next))) next += 1;
      const id = String(next);
      ids.add(id);
      added.push({ url, title: item.title || url, id, addedAt });
    }
    if (added.length === 0) return added;

    const updatedFeeds = [...current, ...added];
    stateRef.current = { ...stateRef.current, feeds: updatedFeeds };
    // With no feeds before, the first ones would set off the start-up refresh
    // as well, loading the same feeds twice at once
    hasAutoRefreshed.current = true;
    dispatch({ type: 'SET_FEEDS', payload: updatedFeeds });
    await saveFeeds(updatedFeeds);
    loadArticlesOf(added);
    return added;
  };

  // The articles of feeds just added, a few feeds at a time, so the first ones
  // show while the rest still load. A feed that doesn't load stays in the
  // list; the next refresh tries it again.
  const loadArticlesOf = async (newFeeds) => {
    const { parseRSSFeed } = require('../utils/rssParser');
    let maxArticleAge = 6;
    try {
      const stored = await AsyncStorage.getItem('maxArticleAge');
      if (stored !== null) maxArticleAge = parseInt(stored, 10);
    } catch (e) {
      console.warn('Failed to read maxArticleAge:', e);
    }
    const AT_ONCE = 4;
    for (let i = 0; i < newFeeds.length; i += AT_ONCE) {
      const batches = await Promise.all(newFeeds.slice(i, i + AT_ONCE).map((feed) =>
        parseRSSFeed(feed.url, maxArticleAge).then(
          (parsed) => parsed.articles || [],
          (error) => {
            console.warn(`Couldn't load the new feed ${feed.url}:`, error?.message || error);
            return [];
          },
        )));
      const articles = batches.flat();
      if (articles.length > 0) {
        try {
          await addArticles(articles);
        } catch (error) {
          console.error('Error adding the new feeds\' articles:', error);
        }
      }
    }
  };

  const removeFeed = async (feedUrl) => {
    console.log('FeedContext: removeFeed called with URL:', feedUrl);
    console.log('Current feeds:', state.feeds.map(f => ({ title: f.title, url: f.url })));
    
    dispatch({ type: 'REMOVE_FEED', payload: feedUrl });
    const updatedFeeds = state.feeds.filter(feed => feed.url !== feedUrl);
    const updatedArticles = state.articles.filter(article => article.feedUrl !== feedUrl);
    
    console.log('Updated feeds after filter:', updatedFeeds.map(f => ({ title: f.title, url: f.url })));
    
    await saveFeeds(updatedFeeds);
    await saveArticles(updatedArticles);
    
    console.log('Feed removal completed');
  };

  const addArticles = async (articles) => {
    console.log('=== ADD_ARTICLES DEBUG START ===');
    console.log('Incoming articles count:', articles.length);
    
    // CRITICAL FIX v1.0.21: ALWAYS read from storage to get authoritative read status
    // State may be stale due to React batching/timing issues
    let existingArticles = [];
    
    try {
      const storedArticles = await SafeStorage.getItem('articles');
      if (storedArticles) {
        const parsed = JSON.parse(storedArticles);
        if (Array.isArray(parsed) && parsed.length > 0) {
          // Decoded again here in case the save at load didn't go through:
          // the merge below keeps stored articles as they are
          existingArticles = withDecodedText(parsed);
          console.log('Loaded articles from STORAGE:', existingArticles.length);
          console.log('Storage read count:', existingArticles.filter(a => a.isRead).length);
          console.log('Storage unread count:', existingArticles.filter(a => !a.isRead).length);
        }
      }
    } catch (err) {
      console.error('Error reading from storage:', err);
      // Fallback to stateRef if storage read fails
      existingArticles = stateRef.current.articles;
      console.log('Fallback to stateRef - articles:', existingArticles.length);
    }
    
    // If storage was empty, check stateRef as backup
    if (existingArticles.length === 0) {
      existingArticles = stateRef.current.articles;
      console.log('Storage empty, using stateRef - articles:', existingArticles.length);
    }
    
    // CRITICAL FIX v1.0.28: Load read article URLs to restore read status for 
    // articles that were pruned and re-appeared, or have unstable IDs
    let readArticleUrls = new Set();
    try {
      const storedReadUrls = await SafeStorage.getItem('readArticleUrls');
      if (storedReadUrls) {
        const parsed = JSON.parse(storedReadUrls);
        if (Array.isArray(parsed)) {
          readArticleUrls = new Set(parsed);
          console.log('Loaded read article URLs:', readArticleUrls.size);
        }
      }
    } catch (err) {
      console.error('Error reading readArticleUrls:', err);
    }
    
    // Also build readArticleUrls from existing articles (in case the set is missing/incomplete)
    existingArticles.forEach(article => {
      if (article.isRead && article.url) {
        readArticleUrls.add(article.url);
      }
    });
    
    const newArticles = articles;
    const removedKeys = await loadRemovedArticleKeys();
    const mergedArticles = [];
    const existingIds = new Set();
    const existingUrls = new Map(); // url -> existing article (for URL-based duplicate detection)

    console.log('Before merge - existing articles:', existingArticles.length);
    console.log('Before merge - existing read:', existingArticles.filter(a => a.isRead).length);
    console.log('Before merge - existing unread:', existingArticles.filter(a => !a.isRead).length);

    // First, add all existing articles (preserving read status from storage)
    // v1.8.1: Track indices so duplicate articles from a fresh parse can
    // BACKFILL missing data (imageUrl found via og:image fallback) instead of
    // being skipped entirely — previously an article stored without an image
    // could never gain one on later refreshes.
    const existingIndexById = new Map();
    const existingIndexByUrl = new Map();
    existingArticles.forEach(article => {
      mergedArticles.push(article);
      existingIds.add(article.id);
      existingIndexById.set(article.id, mergedArticles.length - 1);
      if (article.url) {
        existingUrls.set(article.url, article);
        existingIndexByUrl.set(article.url, mergedArticles.length - 1);
      }
    });

    // v1.8.1: Merge helper — keeps the EXISTING article (read status, readAt,
    // existing imageUrl) and only fills in fields the stored copy is missing.
    // An existing imageUrl is never overwritten by an empty one from a fresh parse.
    let backfilledImageCount = 0;
    const backfillExistingArticle = (newArticle, idx) => {
      if (idx === undefined) return;
      const existing = mergedArticles[idx];
      const updates = {};
      if (newArticle.imageUrl && !existing.imageUrl) {
        updates.imageUrl = newArticle.imageUrl;
        backfilledImageCount++;
      }
      if (newArticle.description && (!existing.description || existing.description.length < 10)) {
        updates.description = newArticle.description;
      }
      if (Object.keys(updates).length > 0) {
        mergedArticles[idx] = { ...existing, ...updates };
      }
    };

    // Then, add only new articles that don't exist yet
    // CRITICAL FIX v1.0.28: Check by BOTH id AND url for duplicates
    let actuallyNewCount = 0;
    let restoredReadCount = 0;
    newArticles.forEach(newArticle => {
      // The reader removed this article: keep it out of the list.
      if (removedKeys.has(removedKeyOf(newArticle))) return;

      // Already have this article by ID — backfill missing image/description
      if (existingIds.has(newArticle.id)) {
        backfillExistingArticle(newArticle, existingIndexById.get(newArticle.id));
        return;
      }

      // CRITICAL FIX v1.0.28: Also check by URL - if an existing article has the
      // same URL, this is the same article with a different ID (unstable GUID)
      if (newArticle.url && existingUrls.has(newArticle.url)) {
        console.log('Duplicate detected by URL (different ID):', newArticle.url,
          'old ID:', existingUrls.get(newArticle.url).id,
          'new ID:', newArticle.id);
        backfillExistingArticle(newArticle, existingIndexByUrl.get(newArticle.url));
        return; // Keep existing article (read status preserved), data backfilled
      }
      
      // This is a genuinely new article - check if its URL was previously read
      if (newArticle.url && readArticleUrls.has(newArticle.url)) {
        console.log('Restoring read status for re-appeared article:', newArticle.title?.substring(0, 50));
        newArticle.isRead = true;
        newArticle.readAt = new Date().toISOString();
        restoredReadCount++;
      }
      
      mergedArticles.push(newArticle);
      existingIds.add(newArticle.id);
      if (newArticle.url) {
        existingUrls.set(newArticle.url, newArticle);
      }
      actuallyNewCount++;
    });

    console.log('Actually new articles added:', actuallyNewCount);
    console.log('Backfilled images on existing articles:', backfilledImageCount);
    console.log('Restored read status count:', restoredReadCount);
    console.log('Final merged articles count:', mergedArticles.length);
    console.log('Final read count:', mergedArticles.filter(a => a.isRead).length);
    console.log('Final unread count:', mergedArticles.filter(a => !a.isRead).length);
    console.log('=== ADD_ARTICLES DEBUG END ===');

    // v1.1.5: Clean old articles from storage based on maxArticleAge setting
    let cleanedArticles = mergedArticles;
    try {
      const storedAge = await AsyncStorage.getItem('maxArticleAge');
      const maxAge = storedAge !== null ? JSON.parse(storedAge) : 6;
      cleanedArticles = filterByArticleAge(mergedArticles, maxAge);
      if (cleanedArticles.length < mergedArticles.length) {
        console.log(`[article-cleanup] Removed ${mergedArticles.length - cleanedArticles.length} old articles from storage`);
      }
    } catch (e) {
      console.warn('Failed to apply article age cleanup:', e);
    }

    // Dispatch to update state - use SET_ARTICLES to replace with merged result
    // This ensures state and storage are in sync
    dispatch({ type: 'SET_ARTICLES', payload: cleanedArticles });
    
    // Save merged articles to storage
    await saveArticles(cleanedArticles);
    
    // Update read article URLs set
    cleanedArticles.forEach(article => {
      if (article.isRead && article.url) {
        readArticleUrls.add(article.url);
      }
    });
    await saveReadArticleUrls(readArticleUrls);
  };

  // Auto refresh function for app start
  // CRITICAL: Use stateRef to get latest state - this function runs in a setTimeout
  // and would otherwise capture a stale closure
  const autoRefreshFeeds = async () => {
    // Use stateRef to get the CURRENT state, not the stale closure value
    const currentFeeds = stateRef.current.feeds;
    const currentArticles = stateRef.current.articles;
    
    console.log('=== AUTO-REFRESH FUNCTION START ===');
    console.log('Using stateRef - current feeds:', currentFeeds.length);
    console.log('Using stateRef - current articles:', currentArticles.length);
    console.log('Using stateRef - current read count:', currentArticles.filter(a => a.isRead).length);
    console.log('Using stateRef - current unread count:', currentArticles.filter(a => !a.isRead).length);
    
    if (currentFeeds.length === 0) {
      console.log('No feeds to refresh, returning');
      return;
    }
    
    try {
      console.log('Auto-refreshing feeds...');
      const { parseRSSFeed } = require('../utils/rssParser');
      
      // Read maxArticleAge setting from AsyncStorage
      let maxArticleAge = 6;
      try {
        const stored = await AsyncStorage.getItem('maxArticleAge');
        if (stored !== null) maxArticleAge = parseInt(stored, 10);
      } catch (e) {
        console.warn('Failed to read maxArticleAge:', e);
      }
      
      const allArticles = [];
      
      for (const feed of currentFeeds) {
        try {
          const parsedFeed = await parseRSSFeed(feed.url, maxArticleAge);
          allArticles.push(...parsedFeed.articles);
        } catch (error) {
          console.error(`Error parsing feed ${feed.url} during auto-refresh:`, error);
        }
      }
      
      if (allArticles.length > 0) {
        await addArticles(allArticles);
        console.log(`Auto-refresh completed: ${allArticles.length} articles processed`);
      }
    } catch (error) {
      console.error('Error during auto-refresh:', error);
    }
    console.log('=== AUTO-REFRESH FUNCTION END ===');
  };

  const toggleFeedPriority = async (feedId) => {
    dispatch({ type: 'TOGGLE_FEED_PRIORITY', payload: feedId });
    const updatedFeeds = state.feeds.map(feed =>
      feed.id === feedId ? { ...feed, isPriority: !feed.isPriority } : feed
    );
    await saveFeeds(updatedFeeds);
  };

  // Hidden feeds keep their subscription and cached articles but are filtered
  // out of the Feeds list, so a source can be muted without unsubscribing.
  const toggleFeedHidden = async (feedId) => {
    dispatch({ type: 'TOGGLE_FEED_HIDDEN', payload: feedId });
    const updatedFeeds = state.feeds.map(feed =>
      feed.id === feedId ? { ...feed, isHidden: !feed.isHidden } : feed
    );
    await saveFeeds(updatedFeeds);
  };

  const clearAllData = async () => {
    console.log('FeedContext: clearAllData called');
    console.log('Current state before clearing:', { feeds: state.feeds.length, articles: state.articles.length });
    
    dispatch({ type: 'CLEAR_ALL_DATA' });
    await saveFeeds([]);
    await saveArticles([]);
    // Also clear read article URLs tracker, and the list of removed articles
    try {
      await SafeStorage.setItem('readArticleUrls', JSON.stringify([]));
      await SafeStorage.setItem(REMOVED_ARTICLES_KEY, JSON.stringify([]));
    } catch (e) { /* ignore */ }
    
    console.log('FeedContext: clearAllData completed');
  };

  const markArticleRead = useCallback(async (articleId, currentFilter = 'all', sortOrder = 'newest') => {
    // Use stateRef to get the LATEST state (avoids stale closure)
    const currentArticles = stateRef.current.articles;
    console.log('FeedContext: markArticleRead called for:', articleId, 'filter:', currentFilter, 'sort:', sortOrder);
    dispatch({ type: 'MARK_ARTICLE_READ', payload: articleId });
    // Use current state instead of reading from storage
    try {
      const readingPositionData = await AsyncStorage.getItem('readingPosition');
      
      // Use stateRef.current for latest articles
      const updatedArticles = currentArticles.map(article =>
        article.id === articleId
          ? { ...article, isRead: true, readAt: new Date().toISOString() }
          : article
      );
      await saveArticles(updatedArticles);

        // If there's a reading position, check if we need to adjust it
        if (readingPositionData) {
          const currentPosition = JSON.parse(readingPositionData);
          
          // Only adjust if the article at the bookmark position was just marked read
          if (currentPosition.afterArticleId === articleId) {
            
            // For 'all' filter: Bookmark stays (no adjustment needed)
            if (currentFilter === 'all') {
              console.log('All filter: Bookmark stays at current position');
              return; // Don't move the bookmark
            }
            
            // For 'unread' filter: Move bookmark back to previous unread article
            if (currentFilter === 'unread') {
              // Get unread articles after the update
              const unreadArticles = updatedArticles.filter(a => !a.isRead);
              
              // Apply sorting
              const sortedArticles = [...unreadArticles].sort((a, b) => 
                sortOrder === 'newest' 
                  ? new Date(b.publishedDate) - new Date(a.publishedDate)
                  : new Date(a.publishedDate) - new Date(b.publishedDate)
              );
              
              // Since the article at bookmark was just read, it's no longer in the unread list
              // Find where it would have been and move to the previous one
              const allSortedForReference = [...updatedArticles].sort((a, b) => 
                sortOrder === 'newest' 
                  ? new Date(b.publishedDate) - new Date(a.publishedDate)
                  : new Date(a.publishedDate) - new Date(b.publishedDate)
              );
              
              const readArticleIndex = allSortedForReference.findIndex(a => a.id === articleId);
              
              // Find the previous unread article before this position
              let newPositionArticle = null;
              for (let i = readArticleIndex - 1; i >= 0; i--) {
                if (!allSortedForReference[i].isRead) {
                  newPositionArticle = allSortedForReference[i];
                  break;
                }
              }
              
              if (newPositionArticle) {
                const newReadingPosition = {
                  positionId: `after_article_${newPositionArticle.id}`,
                  afterArticleId: newPositionArticle.id,
                  timestamp: new Date().toISOString()
                };
                dispatch({ type: 'SET_READING_POSITION', payload: newReadingPosition });
                await AsyncStorage.setItem('readingPosition', JSON.stringify(newReadingPosition));
                console.log('Unread filter: Reading position moved back to:', newPositionArticle.id);
              } else {
                console.log('Unread filter: No previous unread article, clearing bookmark');
                dispatch({ type: 'CLEAR_READING_POSITION' });
                await AsyncStorage.removeItem('readingPosition');
              }
            }
            
            // For 'read' filter: Bookmark stays (article is still in the read list)
            if (currentFilter === 'read') {
              console.log('Read filter: Bookmark stays (article still in read list)');
              return; // Don't move the bookmark
            }
          }
        }
    } catch (error) {
      console.error('Error updating article read status in storage:', error);
    }
  }, []); // Empty deps - uses stateRef.current for latest state

  const markArticleUnread = useCallback(async (articleId, currentFilter = 'all', sortOrder = 'newest') => {
    // Use stateRef to get the LATEST state (avoids stale closure)
    const currentArticles = stateRef.current.articles;
    console.log('FeedContext: markArticleUnread called for:', articleId, 'filter:', currentFilter, 'sort:', sortOrder);
    dispatch({ type: 'MARK_ARTICLE_UNREAD', payload: articleId });
    try {
      const readingPositionData = await AsyncStorage.getItem('readingPosition');
      
      // Use stateRef.current for latest articles
      const updatedArticles = currentArticles.map(article =>
        article.id === articleId
          ? { ...article, isRead: false, readAt: null }
          : article
      );
      await saveArticles(updatedArticles);
        
        // If there's a reading position, check if we need to adjust it
        if (readingPositionData) {
          const currentPosition = JSON.parse(readingPositionData);
          
          // Only adjust if the article at the bookmark position was just marked unread
          if (currentPosition.afterArticleId === articleId) {
            
            // For 'all' filter: Bookmark stays (article still in the list)
            if (currentFilter === 'all') {
              console.log('All filter: Bookmark stays at current position');
              return; // Don't move the bookmark
            }
            
            // For 'unread' filter: Bookmark stays (article still in unread list)
            if (currentFilter === 'unread') {
              console.log('Unread filter: Bookmark stays (article still in unread list)');
              return; // Don't move the bookmark
            }
            
            // For 'read' filter: Move bookmark back to previous read article
            if (currentFilter === 'read') {
              // Get read articles after the update
              const readArticles = updatedArticles.filter(a => a.isRead);
              
              // Apply sorting
              const allSortedForReference = [...updatedArticles].sort((a, b) => 
                sortOrder === 'newest' 
                  ? new Date(b.publishedDate) - new Date(a.publishedDate)
                  : new Date(a.publishedDate) - new Date(b.publishedDate)
              );
              
              const unreadArticleIndex = allSortedForReference.findIndex(a => a.id === articleId);
              
              // Find the previous read article before this position
              let newPositionArticle = null;
              for (let i = unreadArticleIndex - 1; i >= 0; i--) {
                if (allSortedForReference[i].isRead) {
                  newPositionArticle = allSortedForReference[i];
                  break;
                }
              }
              
              if (newPositionArticle) {
                const newReadingPosition = {
                  positionId: `after_article_${newPositionArticle.id}`,
                  afterArticleId: newPositionArticle.id,
                  timestamp: new Date().toISOString()
                };
                dispatch({ type: 'SET_READING_POSITION', payload: newReadingPosition });
                await AsyncStorage.setItem('readingPosition', JSON.stringify(newReadingPosition));
                console.log('Read filter: Reading position moved back to:', newPositionArticle.id);
              } else {
                console.log('Read filter: No previous read article, clearing bookmark');
                dispatch({ type: 'CLEAR_READING_POSITION' });
                await AsyncStorage.removeItem('readingPosition');
              }
            }
          }
        }
    } catch (error) {
      console.error('Error updating article unread status in storage:', error);
    }
  }, []); // Empty deps - uses stateRef.current for latest state

  // Mark a specific set of articles as read in one pass — used by
  // "mark everything above this point as read" in the feed list.
  const markArticlesRead = useCallback(async (ids) => {
    const idSet = new Set(ids || []);
    if (idSet.size === 0) return 0;
    const currentArticles = stateRef.current.articles;
    const affected = currentArticles.filter(a => idSet.has(a.id) && !a.isRead).length;
    if (affected === 0) return 0;
    dispatch({ type: 'MARK_ARTICLES_READ', payload: Array.from(idSet) });
    const ts = new Date().toISOString();
    const updatedArticles = currentArticles.map(article =>
      idSet.has(article.id) && !article.isRead
        ? { ...article, isRead: true, readAt: ts }
        : article
    );
    try {
      await saveArticles(updatedArticles);
    } catch (e) {
      console.warn('Failed to persist bulk read state:', e);
    }
    return affected;
  }, []);

  // The bulk counterpart of markArticleUnread, for one source's "mark all unread".
  const markArticlesUnread = useCallback(async (ids) => {
    const idSet = new Set(ids || []);
    if (idSet.size === 0) return 0;
    const currentArticles = stateRef.current.articles;
    const affected = currentArticles.filter(a => idSet.has(a.id) && a.isRead).length;
    if (affected === 0) return 0;
    dispatch({ type: 'MARK_ARTICLES_UNREAD', payload: Array.from(idSet) });
    const updatedArticles = currentArticles.map(article =>
      idSet.has(article.id) && article.isRead
        ? { ...article, isRead: false, readAt: null }
        : article
    );
    try {
      await saveArticles(updatedArticles);
    } catch (e) {
      console.warn('Failed to persist bulk unread state:', e);
    }
    return affected;
  }, []);

  const markAllRead = useCallback(async () => {
    // Use stateRef to get the LATEST state (avoids stale closure)
    const currentArticles = stateRef.current.articles;
    const readTimestamp = new Date().toISOString();
    
    console.log('========== MARK ALL READ DEBUG ==========');
    console.log('Timestamp:', readTimestamp);
    console.log('Current state articles:', currentArticles.length);
    console.log('Current unread count:', currentArticles.filter(a => !a.isRead).length);
    
    // Update state first
    dispatch({ type: 'MARK_ALL_READ' });
    
    try {
      // Use stateRef.current for latest articles
      const updatedArticles = currentArticles.map(article => ({
        ...article,
        isRead: true,
        readAt: readTimestamp
      }));
      
      console.log('Updated articles count:', updatedArticles.length);
      console.log('All marked as read:', updatedArticles.every(a => a.isRead === true));
      console.log('Sample after update:', updatedArticles.slice(0, 3).map(a => ({
        id: a.id?.substring(0, 30),
        isRead: a.isRead,
        readAt: a.readAt
      })));
      
      // Save updated articles
      await saveArticles(updatedArticles);
      
      // VERIFY: Read back from storage to confirm save
      setTimeout(async () => {
        try {
          const verifyData = await SafeStorage.getItem('articles');
          if (verifyData) {
            const verifyArticles = JSON.parse(verifyData);
            const verifyReadCount = verifyArticles.filter(a => a.isRead === true).length;
            console.log('========== VERIFY SAVE ==========');
            console.log('Verified articles in storage:', verifyArticles.length);
            console.log('Verified read count:', verifyReadCount);
            console.log('Verified unread count:', verifyArticles.filter(a => !a.isRead).length);
            console.log('==================================');
          }
        } catch (e) {
          console.error('Verify read failed:', e);
        }
      }, 1000);

      // Clear reading position since all articles are now read
      console.log('All articles marked as read, clearing reading position');
      dispatch({ type: 'CLEAR_READING_POSITION' });
      await AsyncStorage.removeItem('readingPosition');
    } catch (error) {
      console.error('Error marking all articles as read in storage:', error);
    }
  }, []); // Empty deps - uses stateRef.current for latest state

  const markAllUnread = useCallback(async () => {
    const currentArticles = stateRef.current.articles;
    dispatch({ type: 'MARK_ALL_UNREAD' });
    try {
      const updatedArticles = currentArticles.map(article => ({
        ...article,
        isRead: false,
        readAt: null
      }));
      await saveArticles(updatedArticles);
      dispatch({ type: 'CLEAR_READING_POSITION' });
      await AsyncStorage.removeItem('readingPosition');
    } catch (error) {
      console.error('Error marking all articles as unread:', error);
    }
  }, []);

  const getUnreadArticles = useCallback(() => {
    return state.articles.filter(article => !article.isRead);
  }, [state.articles]);

  const getUnreadCount = useCallback(() => {
    return state.articles.filter(article => !article.isRead).length;
  }, [state.articles]);

  const getReadArticles = useCallback(() => {
    return state.articles.filter(article => article.isRead);
  }, [state.articles]);

  const getReadCount = useCallback(() => {
    return state.articles.filter(article => article.isRead).length;
  }, [state.articles]);

  const setReadingPosition = useCallback(async (positionId, afterArticleId = null) => {
    try {
      const readingPosition = {
        positionId,
        afterArticleId,
        timestamp: new Date().toISOString()
      };
      dispatch({ type: 'SET_READING_POSITION', payload: readingPosition });
      await AsyncStorage.setItem('readingPosition', JSON.stringify(readingPosition));
      console.log('Reading position set:', readingPosition);
    } catch (error) {
      console.error('Error setting reading position:', error);
    }
  }, []);

  // Diagnostic function to verify storage vs state
  const runDiagnostics = useCallback(async () => {
    console.log('\n========== FEEDWELL DIAGNOSTICS ==========');
    console.log('Timestamp:', new Date().toISOString());
    
    // State info
    console.log('\n--- CURRENT STATE ---');
    console.log('State articles:', state.articles.length);
    console.log('State read:', state.articles.filter(a => a.isRead === true).length);
    console.log('State unread:', state.articles.filter(a => !a.isRead).length);
    
    // Storage info
    console.log('\n--- STORAGE ---');
    try {
      const storedArticles = await SafeStorage.getItem('articles');
      if (storedArticles) {
        const parsed = JSON.parse(storedArticles);
        console.log('Storage articles:', parsed.length);
        console.log('Storage read:', parsed.filter(a => a.isRead === true).length);
        console.log('Storage unread:', parsed.filter(a => !a.isRead).length);
        
        // Check for mismatches
        const stateMismatch = state.articles.length !== parsed.length;
        const readMismatch = state.articles.filter(a => a.isRead).length !== parsed.filter(a => a.isRead).length;
        
        if (stateMismatch || readMismatch) {
          console.log('\n⚠️ MISMATCH DETECTED!');
          console.log('Article count mismatch:', stateMismatch);
          console.log('Read count mismatch:', readMismatch);
        } else {
          console.log('\n✅ State and storage are in sync');
        }
      } else {
        console.log('No articles in storage!');
      }
      
      // Check backup
      const backup = await SafeStorage.getItem('articles_backup');
      if (backup) {
        const backupParsed = JSON.parse(backup);
        console.log('\n--- BACKUP ---');
        console.log('Backup articles:', backupParsed.length);
        console.log('Backup read:', backupParsed.filter(a => a.isRead === true).length);
        console.log('Backup unread:', backupParsed.filter(a => !a.isRead).length);
      }
    } catch (e) {
      console.error('Diagnostics error:', e);
    }
    
    console.log('==========================================\n');
  }, []); // Empty deps - diagnostics function

  const clearReadingPosition = useCallback(async () => {
    try {
      dispatch({ type: 'CLEAR_READING_POSITION' });
      await AsyncStorage.removeItem('readingPosition');
      console.log('Reading position cleared');
    } catch (error) {
      console.error('Error clearing reading position:', error);
    }
  }, []);

  const loadReadingPosition = useCallback(async () => {
    try {
      const readingPosition = await AsyncStorage.getItem('readingPosition');
      if (readingPosition) {
        const parsedPosition = JSON.parse(readingPosition);
        dispatch({ type: 'SET_READING_POSITION', payload: parsedPosition });
        console.log('Reading position loaded:', parsedPosition);
      }
    } catch (error) {
      console.error('Error loading reading position:', error);
    }
  }, []);

  const value = {
    ...state,
    isInitialized,
    addFeed,
    addFeeds,
    removeFeed,
    addArticles,
    clearAllData,
    markArticleRead,
    markArticleUnread,
    markAllRead,
    markAllUnread,
    getUnreadArticles,
    getUnreadCount,
    getReadArticles,
    getReadCount,
    autoRefreshFeeds,
    toggleFeedPriority,
    toggleFeedHidden,
    markArticlesRead,
    markArticlesUnread,
    removeArticles,
    setReadingPosition,
    clearReadingPosition,
    loadReadingPosition,
    runDiagnostics,
    setLoading: (loading) => dispatch({ type: 'SET_LOADING', payload: loading }),
    setError: (error) => dispatch({ type: 'SET_ERROR', payload: error }),
  };

  return (
    <FeedContext.Provider value={value}>
      {children}
    </FeedContext.Provider>
  );
}

export function useFeed() {
  const context = useContext(FeedContext);
  if (!context) {
    throw new Error('useFeed must be used within a FeedProvider');
  }
  return context;
}
