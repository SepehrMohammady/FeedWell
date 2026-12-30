// A name or title on two lines, broken at the space nearest its middle. The break
// has to come from us: as long as there is a line left, Android cuts a long word
// in two rather than make the text smaller. Without a space (Chinese, Japanese,
// Thai) Android finds the place itself.
export function inTwoLines(text) {
  const middle = (text.length - 1) / 2;
  let at = -1;
  for (let i = text.indexOf(' '); i >= 0; i = text.indexOf(' ', i + 1)) {
    if (at < 0 || Math.abs(i - middle) < Math.abs(at - middle)) at = i;
  }
  return at < 0 ? text : `${text.slice(0, at)}\n${text.slice(at + 1)}`;
}
