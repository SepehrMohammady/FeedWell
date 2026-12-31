// Settings search: finds rows by the words on them. Case, accents and a few
// letters written two ways (Arabic and Farsi yeh and kaf, Greek final sigma,
// Turkish dotless i, German sharp s) don't matter, so a word typed one way
// finds it written the other way.

const WRITTEN_TWO_WAYS = {
  'ي': 'ی', // Arabic yeh, Farsi yeh
  'ى': 'ی', // alef maksura
  'ك': 'ک', // Arabic kaf, Farsi keheh
  'ة': 'ه', // teh marbuta, often typed as heh
  'أ': 'ا', // alef with hamza above or below, or madda, where normalize() is missing
  'إ': 'ا',
  'آ': 'ا',
  'ς': 'σ', // Greek final sigma
  'ı': 'i', // Turkish dotless i
  'ß': 'ss',
};
const TWO_WAYS = new RegExp(`[${Object.keys(WRITTEN_TWO_WAYS).join('')}]`, 'g');

/** A text as search compares it: lower case, without accents and marks */
export function foldForSearch(text) {
  let folded = String(text ?? '').toLowerCase();
  try {
    folded = folded.normalize('NFD');
  } catch (e) {
    // Without normalize(), accents stay and only exact spellings match
  }
  return folded
    .replace(/\{\w+\}/g, ' ') // a {placeholder} in a description
    .replace(/[̀-ͯ]/g, '') // Latin and Greek accents
    .replace(/[ً-ٰٟ]/g, '') // Arabic vowel marks
    .replace(/[֑-ׇ]/g, '') // Hebrew points
    .replace(/‌/g, '') // the Farsi half space
    .replace(TWO_WAYS, (letter) => WRITTEN_TWO_WAYS[letter])
    .replace(/['’ʼ\u05F3\-‐]/g, '') // Auto-Scroll, What's New: autoscroll, whats; the Hebrew geresh too
    .replace(/[\s.,:;!?()[\]"\u05F4«»·•/]+/g, ' ')
    .trim();
}

/**
 * The entries a query finds. Each entry has `title` and `texts` (the words on
 * its row in the app's language), and in other languages `englishTitle` and
 * `englishTexts`. Every word of the query has to be found. Entries whose title
 * starts with the query come first, then those whose title holds every word,
 * then the rest, each in the order given. English is searched only when
 * nothing matches in the app's language, so a word typed in English still
 * finds its row in any language.
 */
export function searchEntries(entries, query) {
  const phrase = foldForSearch(query);
  const words = phrase.split(' ').filter(Boolean);
  if (words.length === 0) return [];
  const findIn = (textsField, titleField) => {
    const found = [];
    entries.forEach((entry, order) => {
      const haystack = foldForSearch((entry[textsField] || []).join(' '));
      if (!words.every((word) => haystack.includes(word))) return;
      const title = foldForSearch(entry[titleField]);
      const rank = title.startsWith(phrase) ? 0 : words.every((word) => title.includes(word)) ? 1 : 2;
      found.push({ entry, rank, order });
    });
    return found.sort((a, b) => a.rank - b.rank || a.order - b.order).map((hit) => hit.entry);
  };
  const own = findIn('texts', 'title');
  if (own.length > 0) return own;
  return entries.some((entry) => entry.englishTexts) ? findIn('englishTexts', 'englishTitle') : [];
}
