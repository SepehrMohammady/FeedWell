// The "What's New" popup covers the last two releases, newest first, so someone
// who skipped an update still hears about it. On each release: add the new
// release at the top, drop the oldest one, and remove its strings from every
// locale (titles may reuse existing keys, such as the Settings row names).
export const WHATS_NEW_RELEASES = [
  {
    // With the news of 1.24.0 and 1.24.1, which never went out to users
    version: '1.24.2',
    items: [
      { icon: 'language', title: 'whatsNew.deviceLanguageTitle', body: 'whatsNew.deviceLanguageBody' },
      { icon: 'phone-portrait', title: 'whatsNew.startTitle', body: 'whatsNew.startBody' },
      { icon: 'home', title: 'whatsNew.homeLogoTitle', body: 'whatsNew.homeLogoBody' },
      { icon: 'apps', title: 'whatsNew.widgetTapTitle', body: 'whatsNew.widgetTapBody' },
      { icon: 'add-circle', title: 'whatsNew.barTitle', body: 'whatsNew.barBody' },
      { icon: 'notifications', title: 'whatsNew.askOnceTitle', body: 'whatsNew.askOnceBody' },
      { icon: 'globe', title: 'whatsNew.directTitle', body: 'whatsNew.directBody' },
    ],
  },
  {
    version: '1.23.0',
    items: [
      { icon: 'swap-horizontal', title: 'whatsNew.opmlTitle', body: 'whatsNew.opmlBody' },
      { icon: 'time', title: 'settings.articleAgeFilter', body: 'whatsNew.articleAgeBody' },
      { icon: 'shield-checkmark', title: 'whatsNew.mlKitTitle', body: 'whatsNew.mlKitBody' },
    ],
  },
];
