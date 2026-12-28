import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { isAppPage } from './navigation';

describe('isAppPage', () => {
  it('allows only the origin of the development server while developing', () => {
    const page = { developmentUrl: 'http://127.0.0.1:5173', filePath: 'C:\\app\\dist\\index.html' };
    expect(isAppPage('http://127.0.0.1:5173/', page)).toBe(true);
    expect(isAppPage('http://127.0.0.1:5173/index.html?t=1', page)).toBe(true);
    expect(isAppPage('http://127.0.0.1:51731/', page)).toBe(false);
    expect(isAppPage('http://127.0.0.1:5173.example.com/', page)).toBe(false);
    expect(isAppPage('http://127.0.0.1:5173@example.com/', page)).toBe(false);
    expect(isAppPage('https://127.0.0.1:5173/', page)).toBe(false);
    expect(isAppPage('file:///C:/app/dist/index.html', page)).toBe(false);
  });

  it('allows only its own file in production', () => {
    const page = { filePath: 'C:\\大河 工具箱~1\\app.asar\\dist\\index.html' };
    const address = 'file:///C:/大河 工具箱~1/app.asar/dist/index.html';
    expect(isAppPage(address, page)).toBe(true);
    expect(isAppPage(new URL(address).href, page)).toBe(true);
    expect(isAppPage(pathToFileURL(page.filePath).href, page)).toBe(true);
    expect(isAppPage(`${address}#top`, page)).toBe(true);
    expect(isAppPage('file:///C:/大河 工具箱~1/app.asar/dist/other.html', page)).toBe(false);
    expect(isAppPage('file:///D:/clip.mp4', page)).toBe(false);
    expect(isAppPage('file://server/share/index.html', page)).toBe(false);
    expect(isAppPage('https://example.com/', page)).toBe(false);
    expect(isAppPage('javascript:alert(1)', page)).toBe(false);
    expect(isAppPage('', page)).toBe(false);
  });
});
