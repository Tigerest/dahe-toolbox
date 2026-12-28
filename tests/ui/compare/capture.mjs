import { readDocument } from './readDocument.mjs';
import { hideVolatileValues, showVolatileValues } from './volatileValues.mjs';

const MAX_ATTEMPTS = 20;

/** The app resizes its window while it runs, which garbles pictures although the page keeps its size. */
function watchForChanges() {
  const watch = { changed: false, window: [outerWidth, outerHeight].join() };
  watch.observer = new MutationObserver(() => { watch.changed = true; });
  watch.observer.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  window.uiComparisonWatch = watch;
}

function stayedUnchanged() {
  const watch = window.uiComparisonWatch;
  const isPending = watch.observer.takeRecords().length > 0;
  watch.observer.disconnect();
  return !watch.changed && !isPending && watch.window === [outerWidth, outerHeight].join();
}

/**
 * An element that was animated keeps a stale position from it, so it can be drawn one
 * pixel off, depending on timing. Hiding and showing the page builds its rendering
 * anew, and animations that end before their first frame leave no trace.
 */
function renderAfresh() {
  document.body.style.display = 'none';
  document.body.getBoundingClientRect();
  document.body.style.display = '';
  for (const animation of document.getAnimations()) {
    if (animation.effect.getComputedTiming().endTime !== Infinity) animation.finish();
  }
}

const dismissToast = () => document.querySelector('.toast button')?.click();

/** Returns undefined when something changed between reading the document and taking the picture. */
async function tryToRecord(page, volatileProgress) {
  await page.nextFrame();
  await page.evaluate(hideVolatileValues, volatileProgress);
  await page.finishAnimations();
  await page.evaluate(renderAfresh);
  await page.finishAnimations();
  await page.evaluate(watchForChanges);
  const document = await page.evaluate(readDocument);
  const picture = await page.capture();
  const isConsistent = await page.evaluate(stayedUnchanged);
  await page.evaluate(showVolatileValues);
  return isConsistent ? { document, picture } : undefined;
}

/**
 * Records one state of the app: its document, its picture, its saved workspace and,
 * with `withWindow`, the size it chose for its window.
 */
export async function captureState(app, { keepToast = false, volatileProgress = false, withWindow = false }) {
  const workspace = await app.savedWorkspace();
  const { width, height } = withWindow ? await app.settledWindow() : {};
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    if (!keepToast) await app.page.evaluate(dismissToast);
    const recorded = await tryToRecord(app.page, volatileProgress);
    if (recorded) return { ...recorded, workspace, window: { width, height } };
  }
  throw new Error(`The page kept changing during ${MAX_ATTEMPTS} attempts to record it`);
}
