import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

interface ResourceStateNoteProps {
  icon: LucideIcon;
  tone?: 'is-loading' | 'is-error';
  title: string;
  text: string;
  children?: ReactNode;
}

/** Stands in for the editor while there is nothing to edit. */
export function ResourceStateNote({ icon: Icon, tone, title, text, children }: ResourceStateNoteProps) {
  return (
    <div className={tone ? `track-state-note ${tone}` : 'track-state-note'}>
      <Icon size={20} />
      <div>
        <strong>{title}</strong>
        <p>{text}</p>
      </div>
      {children}
    </div>
  );
}
