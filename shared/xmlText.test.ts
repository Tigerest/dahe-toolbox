import { describe, expect, it } from 'vitest';
import { escapeXml, unescapeXml } from './xmlText';

describe('escapeXml', () => {
  it('escapes markup and drops characters XML cannot hold', () => {
    expect(escapeXml('a\u0000b\u001f <"&\'>\t\n')).toBe('ab &lt;&quot;&amp;&apos;&gt;\t\n');
  });
});

describe('unescapeXml', () => {
  it('resolves the predefined entities and character references', () => {
    expect(unescapeXml('Tom &amp; Jerry &lt;1&gt; &quot;x&quot; &apos;y&apos;')).toBe('Tom & Jerry <1> "x" \'y\'');
    expect(unescapeXml('&#20013;&#x6587; &#x1F600; a&#10;b')).toBe('中文 😀 a\nb');
  });

  it('resolves every reference once', () => {
    expect(unescapeXml('&amp;lt;')).toBe('&lt;');
    expect(unescapeXml('&#38;amp;')).toBe('&amp;');
  });

  it('leaves unknown entities and impossible characters untouched', () => {
    const text = '&nbsp; &AMP; &custom; &#0; &#xD800; &#x110000; &#99999999999999999999; & &; &#; &amp';
    expect(unescapeXml(text)).toBe(text);
  });

  it('is the inverse of escapeXml', () => {
    const title = '&amp; <b>"开场"</b> &#65; it\'s';
    expect(unescapeXml(escapeXml(title))).toBe(title);
  });
});
