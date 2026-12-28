/**
 * Runs inside the page. Lists every element and text of the document in reading
 * order, with form state that HTML does not show and the computed style of each
 * element and its generated content. A style is one text with a value per line, in
 * the order of `styleNames`; equal styles are stored once.
 */
export function readDocument() {
  // Custom properties only matter through the properties that use them.
  const styleNames = [...getComputedStyle(document.documentElement)].filter((name) => !name.startsWith('--'));
  const styles = [];
  const styleIndexes = new Map();
  const nodes = [];

  const styleIndex = (element, pseudoElement) => {
    const style = getComputedStyle(element, pseudoElement);
    if (pseudoElement && style.content === 'none') return undefined;
    const values = styleNames.map((name) => style.getPropertyValue(name)).join('\n');
    if (!styleIndexes.has(values)) {
      styleIndexes.set(values, styles.length);
      styles.push(values);
    }
    return styleIndexes.get(values);
  };

  const readState = (element) => {
    const state = {};
    if ('value' in element && element.tagName !== 'LI') state.value = String(element.value);
    if (element.checked !== undefined) state.checked = element.checked;
    if (element.indeterminate) state.indeterminate = true;
    if (element.matches(':disabled')) state.disabled = true;
    if (element === document.activeElement && element !== document.body) state.focused = true;
    if (element.scrollTop) state.scrollTop = Math.round(element.scrollTop);
    if (element.scrollLeft) state.scrollLeft = Math.round(element.scrollLeft);
    return state;
  };

  const readElement = (element, depth) => {
    const visible = document.body.contains(element);
    nodes.push({
      depth,
      tag: element.tagName.toLowerCase(),
      attributes: Object.fromEntries([...element.attributes].map(({ name, value }) => [name, value])),
      state: readState(element),
      styles: visible && {
        '': styleIndex(element),
        '::before': styleIndex(element, '::before'),
        '::after': styleIndex(element, '::after'),
        ...('placeholder' in element && { '::placeholder': styleIndex(element, '::placeholder') }),
      },
    });
    for (const child of element.childNodes) {
      if (child.nodeType === Node.ELEMENT_NODE) readElement(child, depth + 1);
      if (child.nodeType !== Node.TEXT_NODE) continue;
      const previous = nodes.at(-1);
      // React may split one text into several nodes, which nobody can see.
      if (child.previousSibling?.nodeType === Node.TEXT_NODE && previous.text !== undefined) previous.text += child.data;
      else nodes.push({ depth: depth + 1, text: child.data });
    }
  };

  readElement(document.documentElement, 0);
  return { nodes, styles, styleNames };
}
