import React, { useState } from 'react';
import { TouchableOpacity, StyleSheet, View, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';
import { useTranslation } from '../context/LanguageContext';
import { useReadLater } from '../context/ReadLaterContext';
import { withOfflineContent } from '../utils/saveForLater';
import CustomAlert from './CustomAlert';
import HeaderButton from './HeaderButton';

export default function SaveButton({ article, size = 24, style, variant = 'default', label }) {
  const { theme } = useTheme();
  const { t } = useTranslation();
  const { addToReadLater, removeFromReadLater, isInReadLater } = useReadLater();
  const [isLoading, setIsLoading] = useState(false);
  const [alertConfig, setAlertConfig] = useState({ visible: false, title: '', message: '', buttons: [] });
  
  const isBookmarked = isInReadLater(article.id);

  const fetchFullContentForOffline = async (article) => {
    setIsLoading(true);
    try {
      return await withOfflineContent(article);
    } finally {
      setIsLoading(false);
    }
  };

  const handlePress = async () => {
    if (isBookmarked) {
      // Remove from read later - use browser-compatible confirm dialog for web, Alert for mobile
      if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
        // Web environment - use native confirm
        const confirmed = window.confirm(t('saveButton.removeConfirmMessage'));
        if (confirmed) {
          removeFromReadLater(article.id);
        }
      } else {
        // Mobile environment - use Alert
        setAlertConfig({
          visible: true,
          title: t('saveButton.removeTitle'),
          message: t('saveButton.removeConfirmMessage'),
          icon: 'trash-outline',
          buttons: [
            { text: t('common.cancel'), style: 'cancel' },
            {
              text: t('common.remove'),
              style: 'destructive',
              onPress: () => removeFromReadLater(article.id)
            },
          ],
        });
      }
    } else {
      // Add to read later with offline content
      try {
        const enhancedArticle = await fetchFullContentForOffline(article);
        const success = addToReadLater(enhancedArticle);
        
        if (success) {
          // Use browser-compatible alert for web, Alert for mobile
          if (typeof window !== 'undefined') {
            // Web environment - use native alert (or just skip the confirmation)
            // For better UX in web, we can skip the success message
            console.log('Article saved for offline reading');
          } else {
            // Mobile environment - use Alert
            const message = enhancedArticle.offlineCached
              ? t('saveButton.savedOfflineMessage')
              : t('saveButton.savedLimitedMessage');
            setAlertConfig({ visible: true, title: t('saveButton.savedTitle'), message, icon: 'checkmark-circle-outline', buttons: [{ text: t('common.ok') }] });
          }
        } else {
          // Use browser-compatible alert for web, Alert for mobile
          if (typeof window !== 'undefined') {
            // Web environment - use native alert
            window.alert(t('saveButton.alreadySavedMessage'));
          } else {
            // Mobile environment - use Alert
            setAlertConfig({ visible: true, title: t('saveButton.alreadySavedTitle'), message: t('saveButton.alreadySavedMessage'), icon: 'information-circle-outline', buttons: [{ text: t('common.ok') }] });
          }
        }
      } catch (error) {
        console.error('Error saving article:', error);
        const errorMessage = error.message.includes('fetch')
          ? t('saveButton.saveErrorFetchMessage')
          : t('saveButton.saveErrorMessage');

        setAlertConfig({ visible: true, title: t('saveButton.saveErrorTitle'), message: errorMessage, icon: 'alert-circle-outline', buttons: [{ text: t('common.ok') }] });
      }
    }
  };

  const dialog = (
    <CustomAlert
      visible={alertConfig.visible}
      title={alertConfig.title}
      message={alertConfig.message}
      icon={alertConfig.icon}
      buttons={alertConfig.buttons}
      onDismiss={() => setAlertConfig(prev => ({ ...prev, visible: false }))}
    />
  );

  if (variant === 'header') {
    return (
      <>
        <HeaderButton
          icon={isBookmarked ? 'save' : 'save-outline'}
          label={isBookmarked ? t('saveButton.unsave') : label}
          color={isBookmarked || isLoading ? theme.colors.mainInk : theme.colors.text}
          loading={isLoading}
          onPress={handlePress}
          disabled={isLoading}
          style={style}
        />
        {dialog}
      </>
    );
  }

  return (
    <View>
      <TouchableOpacity
        style={[
          variant === 'simple' ? styles.simpleButton : styles.button,
          variant === 'simple' ? {} : [{ backgroundColor: theme.colors.surface }, theme.colors.hasShadows && styles.buttonShadow],
          style
        ]}
        onPress={handlePress}
        activeOpacity={0.7}
        disabled={isLoading}
      >
        {isLoading ? (
          <ActivityIndicator
            size={size > 20 ? "small" : size}
            color={theme.colors.mainInk}
          />
        ) : (
          <Ionicons
            name={isBookmarked ? 'save' : 'save-outline'}
            size={size}
            color={isBookmarked ? theme.colors.mainInk : theme.colors.text}
          />
        )}
      </TouchableOpacity>
      {dialog}
    </View>
  );
}

const styles = StyleSheet.create({
  simpleButton: {
    padding: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  button: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
  },
  // A soft shadow in light mode only
  buttonShadow: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
});
