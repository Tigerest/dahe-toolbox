/**
 * Both functions run inside the page. They replace what differs between two runs of
 * the same build while a state is recorded, and put the real values back afterwards.
 */

export function hideVolatileValues(includeProgress) {
  const hidden = [];
  const hide = (target, property, replacement) => {
    if (target[property] === replacement) return;
    hidden.push({ target, property, original: target[property], replacement });
    target[property] = replacement;
  };
  const forEach = (selector, action) => document.querySelectorAll(selector).forEach(action);

  if (includeProgress) {
    const unfinishedRow = '.task-row:has(.status-running, .status-cancelled, .status-failed)';
    forEach(`.current-stat b, .progress-number, ${unfinishedRow} .row-progress small`, (element) => {
      [...element.childNodes].forEach((text, index) => hide(text, 'data', index ? '' : '…'));
    });
    forEach(`.current-strip .progress-track span, ${unfinishedRow} .row-progress i`, (bar) => hide(bar.style, 'width', '50%'));
    forEach('.current-strip .progress-track', (track) => hide(track, 'ariaLabel', '…'));
  }

  // FFmpeg prints memory addresses in its messages, and its threads write the lines of a log in any order.
  const withoutAddress = (text) => text.replace(/@ [0-9a-f]{8,}/gi, '@ …');
  const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (texts.nextNode()) hide(texts.currentNode, 'data', withoutAddress(texts.currentNode.data));
  forEach('[title*="@ "]', (element) => hide(element, 'title', withoutAddress(element.title)));
  forEach('.hardware-details pre', ({ firstChild: log }) => hide(log, 'data', log.data.split(/\r?\n/).sort().join('\n')));

  window.uiComparisonHidden = hidden;
}

export function showVolatileValues() {
  for (const { target, property, original, replacement } of window.uiComparisonHidden) {
    // Anything else was written by the app in the meantime and is newer than the original.
    if (target[property] === replacement) target[property] = original;
  }
}
