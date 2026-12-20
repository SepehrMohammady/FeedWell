import { textOf } from './BackupService';
import { feedsInOpml } from '../utils/opml';

/**
 * The dialogs of an OPML import, the same from Restore Data and from Add Feed:
 * how many of the file's feeds are new and how many are already in the list,
 * then adding the new ones (FeedContext's addFeeds, which loads their
 * articles). Nothing else on the phone changes.
 *
 * Options: the screen's feeds, addFeeds, t, formatNumber and setAlertConfig;
 * title, which heads the dialogs; errorKey, the message if adding fails; and
 * whileBusy, which may wrap reading the file.
 */
export async function offerOpmlFeeds(bytes, options) {
  const { feeds, addFeeds, t, formatNumber, setAlertConfig, title, errorKey, whileBusy = (work) => work() } = options;
  const found = await whileBusy(async () => feedsInOpml(await textOf(bytes)));
  const notice = (messageKey, icon) => setAlertConfig({
    visible: true, title, message: t(messageKey), icon, buttons: [{ text: t('common.ok') }],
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
    title,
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
            setAlertConfig({ visible: true, title: t('common.error'), message: t(errorKey), icon: 'alert-circle-outline', buttons: [{ text: t('common.ok') }] });
          }
        },
      },
    ],
  });
}
