import { DOMParser } from 'xmldom';
import { decodeHtmlEntities } from './htmlEntities';

// OPML, the file feed readers use to move a list of feeds from one reader to
// another. Restore Data adds the feeds in one, and Export as OPML writes
// FeedWell's own list as one. FeedWell's list has no folders, so the feeds in
// a file's folders join the list and the folders themselves don't.

export const OPML_MIME = 'text/x-opml';

const pad = (n) => String(n).padStart(2, '0');

/** FeedWell_Feeds_2026-12-20_14-30.opml: local time, 24-hour clock, as a backup's name */
export const opmlFileName = (date = new Date()) =>
  `FeedWell_Feeds_${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
  `_${pad(date.getHours())}-${pad(date.getMinutes())}.opml`;

/**
 * Whether a picked file's bytes look like OPML: XML with an <opml> element
 * near the start. A FeedWell backup is a ZIP, or JSON from FeedWell 1.x.
 */
export function looksLikeOpml(bytes) {
  if (!bytes || bytes.length < 6) return false;
  const end = Math.min(bytes.length, 4096);
  let head = '';
  for (let i = 0; i < end; i++) head += String.fromCharCode(bytes[i]);
  head = head.replace(/^(\xEF\xBB\xBF)?\s*/, '');
  return head.startsWith('<') && /<opml[\s>]/i.test(head);
}

// A feed's address in an OPML file: http and https only. A "feed:" address
// becomes a web address; any other kind is passed over.
function feedAddress(value) {
  let url = String(value || '').trim();
  if (/^feed:\/\//i.test(url)) url = `https://${url.slice(7)}`;
  else if (/^feed:/i.test(url)) url = url.slice(5);
  return /^https?:\/\/\S+$/i.test(url) ? url : '';
}

// An attribute whatever its case: OPML says xmlUrl, and some readers write xmlurl
function attributeOf(element, name) {
  const wanted = name.toLowerCase();
  const { attributes } = element;
  for (let i = 0; i < attributes.length; i++) {
    if (attributes[i].name.toLowerCase() === wanted) return attributes[i].value || '';
  }
  return '';
}

/**
 * The feeds in an OPML file, in the file's order, each address once:
 * [{ url, title }]. Null when the text isn't OPML.
 */
export function feedsInOpml(text) {
  let fatal = false;
  let document = null;
  try {
    document = new DOMParser({
      errorHandler: {
        warning: () => {},
        error: () => {},
        fatalError: () => { fatal = true; },
      },
    }).parseFromString(String(text || ''), 'text/xml');
  } catch (e) {
    return null;
  }
  const root = document && document.documentElement;
  if (fatal || !root || String(root.nodeName).toLowerCase() !== 'opml') return null;

  const feeds = [];
  const seen = new Set();
  const outlines = root.getElementsByTagName('outline');
  for (let i = 0; i < outlines.length; i++) {
    const url = feedAddress(attributeOf(outlines[i], 'xmlUrl'));
    if (!url || seen.has(url)) continue;
    seen.add(url);
    // Some readers escape a title twice ("&amp;amp;"), so what's left is decoded too
    const name = attributeOf(outlines[i], 'title') || attributeOf(outlines[i], 'text');
    const title = decodeHtmlEntities(name).replace(/\s+/g, ' ').trim();
    feeds.push({ url, title: title || url });
  }
  return feeds;
}

const escapeXml = (value) => String(value)
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&apos;');

/** FeedWell's feeds as an OPML 2.0 file, one outline per feed, in the list's order */
export function opmlOf(feeds, date = new Date()) {
  const outlines = feeds.map((feed) => {
    const title = escapeXml(String(feed.title || feed.url).replace(/\s+/g, ' ').trim());
    return `    <outline type="rss" text="${title}" title="${title}" xmlUrl="${escapeXml(feed.url)}"/>`;
  });
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<opml version="2.0">',
    '  <head>',
    '    <title>FeedWell</title>',
    `    <dateCreated>${date.toUTCString()}</dateCreated>`,
    '  </head>',
    '  <body>',
    ...outlines,
    '  </body>',
    '</opml>',
    '',
  ].join('\n');
}
