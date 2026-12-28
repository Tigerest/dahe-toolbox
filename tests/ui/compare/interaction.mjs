import { waitUntil } from '../lib/wait.mjs';

/** Mouse and keyboard states that style sheets react to. */
export const INTERACTIONS = {
  hovered: ['hover'],
  pressed: ['hover', 'active'],
  focused: ['focus', 'focus-visible', 'focus-within'],
};

async function listElements(page) {
  const { root } = await page.send('DOM.getDocument', { depth: 0 });
  const { nodeIds } = await page.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: 'body *' });
  return nodeIds;
}

/**
 * Makes every element look as if it were hovered, pressed or focused, so one picture
 * shows all of these styles. The returned function ends the pretence.
 */
export async function forceInteraction(page, pseudoClasses) {
  await page.send('DOM.enable');
  await page.send('CSS.enable');
  const force = (nodeIds, forcedPseudoClasses) => nodeIds.map(
    (nodeId) => page.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses }),
  );
  // Fails when the page replaces one of the elements in the meantime.
  const elements = await waitUntil('all elements to accept the interaction', async () => {
    const nodeIds = await listElements(page);
    await Promise.all(force(nodeIds, pseudoClasses));
    return nodeIds;
  });
  return () => Promise.allSettled(force(elements, []));
}
