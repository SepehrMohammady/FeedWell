import React, { createContext, useContext, useReducer, useEffect, useCallback, useRef } from 'react';
import { SafeStorage } from '../utils/SafeStorage';
import { withDecodedText } from '../utils/htmlEntities';
import { afterLoadingScreen } from '../utils/startOrder';

const ReadLaterContext = createContext();

// Action types
const SET_READ_LATER_ARTICLES = 'SET_READ_LATER_ARTICLES';
const ADD_TO_READ_LATER = 'ADD_TO_READ_LATER';
const UPDATE_READ_LATER = 'UPDATE_READ_LATER';
const REMOVE_FROM_READ_LATER = 'REMOVE_FROM_READ_LATER';
const CLEAR_READ_LATER = 'CLEAR_READ_LATER';
const SET_LOADING = 'SET_LOADING';

// Initial state
const initialState = {
  articles: [],
  loading: true, // Until the saved articles have been read
};

// Reducer function
function readLaterReducer(state, action) {
  console.log('ReadLaterReducer called with action:', action.type, 'payload:', action.payload);
  
  switch (action.type) {
    case SET_READ_LATER_ARTICLES:
      console.log('Setting read later articles:', action.payload.length);
      return {
        ...state,
        articles: action.payload,
      };
    
    case ADD_TO_READ_LATER:
      const newArticles = [...state.articles, action.payload];
      console.log('Adding article to read later. Total articles:', newArticles.length);
      return {
        ...state,
        articles: newArticles,
      };
    
    case UPDATE_READ_LATER: {
      const updatedArticles = state.articles.map(article =>
        article.id === action.payload.id
          ? { ...article, ...action.payload.updates }
          : article
      );
      console.log('Updating read later article:', action.payload.id);
      return {
        ...state,
        articles: updatedArticles,
      };
    }

    case REMOVE_FROM_READ_LATER:
      const filteredArticles = state.articles.filter(article => article.id !== action.payload);
      console.log('Removing article from read later. Remaining articles:', filteredArticles.length);
      return {
        ...state,
        articles: filteredArticles,
      };
    
    case CLEAR_READ_LATER:
      console.log('Clearing all read later articles');
      return {
        ...state,
        articles: [],
      };
    
    case SET_LOADING:
      return {
        ...state,
        loading: action.payload,
      };
    
    default:
      return state;
  }
}

// Storage key
const READ_LATER_STORAGE_KEY = 'feedwell_read_later_articles';

// Provider component
export function ReadLaterProvider({ children }) {
  const [state, dispatch] = useReducer(readLaterReducer, initialState);
  const isInitialLoad = useRef(true);

  // Load read later articles from storage on app start
  useEffect(() => {
    loadReadLaterArticles();
  }, []);

  // Save to storage whenever articles change (but not on initial load)
  useEffect(() => {
    if (isInitialLoad.current) {
      // Skip saving on initial load - we just loaded from storage
      return;
    }
    saveReadLaterArticles(state.articles);
  }, [state.articles]);

  const loadReadLaterArticles = async () => {
    try {
      dispatch({ type: SET_LOADING, payload: true });
      const stored = await SafeStorage.getItem(READ_LATER_STORAGE_KEY);
      await afterLoadingScreen();
      if (stored) {
        try {
          const articles = JSON.parse(stored);
          // Validate that we got an array
          if (Array.isArray(articles)) {
            console.log('Loaded read later articles from storage:', articles.length);
            // Articles saved before 1.21.1 may still carry character codes in
            // their text ("NGC &#160;4449"): decoded here, on every load, so
            // the list is right whether or not this copy gets saved again.
            dispatch({ type: SET_READ_LATER_ARTICLES, payload: withDecodedText(articles) });
          } else {
            console.warn('Stored read later data is not a valid array');
          }
        } catch (parseError) {
          console.error('Error parsing read later articles JSON:', parseError);
        }
      }
      // Mark initial load as complete after loading
      isInitialLoad.current = false;
    } catch (error) {
      console.error('Error loading read later articles:', error);
      isInitialLoad.current = false;
    } finally {
      dispatch({ type: SET_LOADING, payload: false });
    }
  };

  const saveReadLaterArticles = async (articles) => {
    try {
      // Validate articles before saving
      if (!Array.isArray(articles)) {
        console.error('Cannot save read later articles - not an array');
        return;
      }
      
      // Create backup before saving
      const existing = await SafeStorage.getItem(READ_LATER_STORAGE_KEY);
      if (existing) {
        await SafeStorage.setItem(`${READ_LATER_STORAGE_KEY}_backup`, existing);
      }
      
      const success = await SafeStorage.setItem(READ_LATER_STORAGE_KEY, JSON.stringify(articles));
      if (success) {
        console.log('Saved read later articles to storage:', articles.length);
      } else {
        console.warn('Failed to save read later articles - restoring from backup');
        // Restore from backup if save failed
        const backup = await SafeStorage.getItem(`${READ_LATER_STORAGE_KEY}_backup`);
        if (backup) {
          await SafeStorage.setItem(READ_LATER_STORAGE_KEY, backup);
          console.log('Restored read later articles from backup');
        }
      }
    } catch (error) {
      console.error('Error saving read later articles:', error);
      // Try to restore from backup on error
      try {
        const backup = await SafeStorage.getItem(`${READ_LATER_STORAGE_KEY}_backup`);
        if (backup) {
          await SafeStorage.setItem(READ_LATER_STORAGE_KEY, backup);
          console.log('Restored read later articles from backup after error');
        }
      } catch (restoreError) {
        console.error('Failed to restore read later from backup:', restoreError);
      }
    }
  };

  const addToReadLater = useCallback((article) => {
    // Check if article is already in read later
    const exists = state.articles.some(existingArticle => existingArticle.id === article.id);
    if (!exists) {
      const articleWithTimestamp = {
        ...article,
        addedToReadLater: new Date().toISOString(),
      };
      dispatch({ type: ADD_TO_READ_LATER, payload: articleWithTimestamp });
      return true; // Successfully added
    }
    return false; // Already exists
  }, [state.articles]);

  const removeFromReadLater = useCallback((articleId) => {
    dispatch({ type: REMOVE_FROM_READ_LATER, payload: articleId });
  }, []);

  // Merge `updates` into an existing saved article (e.g. cache a translation).
  // No-op if the article isn't currently saved.
  const updateReadLaterArticle = useCallback((articleId, updates) => {
    if (!articleId || !updates) return;
    dispatch({ type: UPDATE_READ_LATER, payload: { id: articleId, updates } });
  }, []);

  const clearReadLater = useCallback(async () => {
    try {
      await SafeStorage.removeItem(READ_LATER_STORAGE_KEY);
      dispatch({ type: CLEAR_READ_LATER });
    } catch (error) {
      console.error('Error clearing read later articles:', error);
    }
  }, []);

  const isInReadLater = useCallback((articleId) => {
    return state.articles.some(article => article.id === articleId);
  }, [state.articles]);

  const getReadLaterCount = useCallback(() => {
    return state.articles.length;
  }, [state.articles]);

  const value = {
    articles: state.articles,
    loading: state.loading,
    addToReadLater,
    removeFromReadLater,
    updateReadLaterArticle,
    clearReadLater,
    isInReadLater,
    getReadLaterCount,
  };

  return (
    <ReadLaterContext.Provider value={value}>
      {children}
    </ReadLaterContext.Provider>
  );
}

// Hook to use read later context
export function useReadLater() {
  const context = useContext(ReadLaterContext);
  if (!context) {
    throw new Error('useReadLater must be used within a ReadLaterProvider');
  }
  return context;
}
