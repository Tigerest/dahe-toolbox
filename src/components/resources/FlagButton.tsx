interface FlagButtonProps {
  label: string;
  title: string;
  active: boolean;
  onToggle: (active: boolean) => void;
}

export function FlagButton({ label, title, active, onToggle }: FlagButtonProps) {
  return <button type="button" className={active ? 'is-active' : ''} title={title} onClick={() => onToggle(!active)}>{label}</button>;
}
