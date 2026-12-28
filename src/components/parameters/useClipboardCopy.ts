import { useEffect, useState } from 'react';

const CONFIRMATION_MS = 1200;

export interface ClipboardCopy {
  copied: boolean;
  failed: boolean;
  copy(): Promise<void>;
}

/** Copies `text` and remembers the result until the text changes. Success is only confirmed briefly. */
export function useClipboardCopy(text: string | undefined): ClipboardCopy {
  const [result, setResult] = useState<{ text: string; ok: boolean }>();
  const current = result?.text === text ? result : undefined;

  useEffect(() => {
    if (!result?.ok) return;
    const timer = window.setTimeout(() => setResult(undefined), CONFIRMATION_MS);
    return () => window.clearTimeout(timer);
  }, [result]);

  return {
    copied: current?.ok === true,
    failed: current?.ok === false,
    copy: async () => {
      if (!text) return;
      try {
        await navigator.clipboard.writeText(text);
        setResult({ text, ok: true });
      } catch {
        setResult({ text, ok: false });
      }
    },
  };
}
