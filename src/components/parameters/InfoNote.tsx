import { Info } from 'lucide-react';
import type { ReactNode } from 'react';

interface InfoNoteProps {
  title: string;
  text: string;
  children?: ReactNode;
}

export function InfoNote({ title, text, children }: InfoNoteProps) {
  return (
    <div className="empty-parameter-note">
      <Info size={18} />
      <div>
        <strong>{title}</strong>
        <p>{text}</p>
        {children}
      </div>
    </div>
  );
}
