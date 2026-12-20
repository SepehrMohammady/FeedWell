// The article age filter. Its setting, maxArticleAge, is a number: 0 means no
// limit, a positive number counts months (1, 3, 6, 12, 24) and a negative one
// counts days (-1 is a day, -7 a week).
//
// Days are negative because FeedWell before 1.23.0 filters only when the number
// is above 0. A day or a week restored into such a version from a backup then
// means no limit there, rather than a cutoff in the future that hides every
// article.

/** The oldest publication time the filter keeps, or null when there's no limit */
export function articleAgeCutoff(maxArticleAge, now = new Date()) {
  const value = Number(maxArticleAge);
  if (!Number.isFinite(value) || value === 0) return null;
  const cutoff = new Date(now.getTime());
  if (value > 0) cutoff.setMonth(cutoff.getMonth() - value);
  else cutoff.setDate(cutoff.getDate() + value);
  return cutoff;
}

/** The articles published since the cutoff. Undated articles, and dates that don't read, stay. */
export function filterByArticleAge(articles, maxArticleAge, now = new Date()) {
  const cutoff = articleAgeCutoff(maxArticleAge, now);
  if (!cutoff) return articles;
  return articles.filter((article) => {
    if (!article.publishedDate) return true;
    const published = new Date(article.publishedDate);
    return isNaN(published.getTime()) || published >= cutoff;
  });
}
